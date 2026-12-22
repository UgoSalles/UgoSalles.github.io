// Écoute : voix vers texte, sans aucun affichage. Une seule écoute à la fois.
// Mode « simple » : écoute directe, arrêtée après un silence ou un second appui.
// Mode « bip » : contournement du bug WebKit 321436 (commentaires 8 et 9). Le téléphone dit
// un mot court, l'écoute démarre juste après, et on ne l'interrompt jamais nous-mêmes.

const Reco = window.SpeechRecognition || window.webkitSpeechRecognition;

const DELAIS = {
  autorisation: 30000, // temps de répondre à la demande d'accès au micro
  rienEntendu: 12000, // aucune parole reconnue depuis le début de l'écoute
  silence: 1800, // plus de nouveau texte : on considère la phrase finie
  finForcee: 6000, // iOS n'a pas signalé la fin après le silence
  motCourt: 3000, // la voix du téléphone n'a pas signalé sa fin
};

export const disponible = Boolean(Reco);

const ERREURS = {
  'not-allowed': 'Le micro est refusé. Autorise-le dans les réglages du site.',
  'service-not-allowed': 'iOS refuse la reconnaissance vocale ici. Vérifie que Siri ou la Dictée est activé.',
  'audio-capture': 'Le micro ne répond pas.',
  network: 'La reconnaissance vocale a besoin d’internet.',
  'language-not-supported': 'Le français n’est pas disponible pour la reconnaissance vocale.',
};

/**
 * Lance une écoute. `surChange({etat, texte})` suit la progression ;
 * `surFin({issue, texte, message, duree, premierTexte, trace})` est appelé une fois, toujours.
 * Renvoie une fonction d'arrêt (second appui).
 */
export function ecouter({ mode, surChange, surFin }) {
  const debut = performance.now();
  const trace = [];
  const minuteurs = {};
  let reco = null;
  let texte = '';
  let premierTexte = null;
  let erreur = null;
  let fini = false;

  const ms = () => Math.round(performance.now() - debut);
  const noter = (nom) => trace.push(`${nom}@${ms()}`);
  const armer = (nom, delai, action) => {
    clearTimeout(minuteurs[nom]);
    minuteurs[nom] = setTimeout(action, delai);
  };

  const terminer = (cause) => {
    if (fini) return;
    fini = true;
    noter(cause);
    Object.values(minuteurs).forEach(clearTimeout);
    // iOS n'a pas rendu la main : on coupe pour ne pas garder le micro ouvert.
    if (cause !== 'end' && reco) {
      try { reco.abort(); } catch { /* déjà arrêtée */ }
    }
    let issue = 'ok';
    let message = '';
    if (!texte) {
      const muet = erreur === null || erreur === 'no-speech' || erreur === 'aborted';
      issue = muet ? 'rien' : 'erreur';
      message = muet ? 'Je n’ai rien entendu.' : ERREURS[erreur] ?? `Erreur : ${erreur}`;
    }
    surFin({ issue, texte, message, duree: ms(), premierTexte, trace });
  };

  const demarrer = () => {
    if (fini) return;
    reco = new Reco();
    reco.lang = 'fr-FR';
    reco.interimResults = true;
    reco.continuous = false;
    reco.maxAlternatives = 1;

    for (const nom of ['start', 'audiostart', 'speechstart', 'speechend', 'audioend']) {
      reco.addEventListener(nom, () => {
        if (fini) return;
        noter(nom);
        if (nom === 'start') {
          surChange({ etat: 'ecoute', texte });
          armer('rien', DELAIS.rienEntendu, () => terminer('sourd'));
        }
      });
    }
    reco.addEventListener('result', (e) => {
      if (fini) return;
      const nouveau = Array.from(e.results, (r) => r[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      if (!nouveau || nouveau === texte) return;
      if (premierTexte === null) {
        premierTexte = ms();
        noter('result');
      }
      texte = nouveau;
      clearTimeout(minuteurs.rien);
      surChange({ etat: 'ecoute', texte });
      armer('silence', DELAIS.silence, () => {
        surChange({ etat: 'analyse', texte });
        if (mode === 'simple') reco.stop();
        armer('fin', DELAIS.finForcee, () => terminer('fin-forcee'));
      });
    });
    reco.addEventListener('error', (e) => {
      if (fini) return;
      erreur = e.error;
      noter(`error:${e.error}`);
      // Certaines erreurs ne sont jamais suivies de « end ».
      armer('fin', 500, () => terminer('fin-apres-erreur'));
    });
    reco.addEventListener('end', () => terminer('end'));

    armer('rien', DELAIS.autorisation, () => terminer('sans-depart'));
    try {
      reco.start();
      noter('demande');
    } catch (e) {
      erreur = e.name;
      terminer('refus');
    }
  };

  surChange({ etat: 'prepare', texte });
  if (mode === 'bip' && 'speechSynthesis' in window) {
    let lance = false;
    const suite = (cause) => {
      if (lance) return;
      lance = true;
      clearTimeout(minuteurs.mot);
      noter(cause);
      demarrer();
    };
    const mot = new SpeechSynthesisUtterance('Oui');
    mot.lang = 'fr-FR';
    mot.rate = 1.3;
    mot.onend = () => suite('mot-fini');
    mot.onerror = () => suite('mot-erreur');
    armer('mot', DELAIS.motCourt, () => suite('mot-bloque'));
    speechSynthesis.speak(mot);
  } else {
    demarrer();
  }

  return () => {
    if (fini || !reco) return;
    noter('appui');
    if (mode === 'simple') {
      reco.stop();
      armer('fin', 2000, () => terminer('fin-forcee'));
    }
    // En mode « bip », interrompre rendrait les écoutes suivantes sourdes : on laisse finir.
  };
}
