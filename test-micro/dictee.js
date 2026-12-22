// Écoute par la dictée du clavier de l'iPhone. Même contrat que ecouter() dans ecoute.js.
// L'appli n'ouvre jamais le micro elle-même : iOS n'affiche donc aucune demande d'autorisation.

const DELAIS = {
  rienEntendu: 20000, // le temps de toucher le micro du clavier et de parler
  silence: 2500, // plus de nouveau texte : on considère la phrase finie
};

/** À appeler directement dans l'appui : iOS refuse sinon d'ouvrir le clavier. */
export function dicter({ champ, surChange, surFin }) {
  const debut = performance.now();
  const trace = [];
  const abonnements = new AbortController();
  let minuteur;
  let premierTexte = null;
  let fini = false;

  const ms = () => Math.round(performance.now() - debut);
  const lire = () => champ.value.replace(/\s+/g, ' ').trim();
  const terminer = (cause) => {
    if (fini) return;
    fini = true;
    clearTimeout(minuteur);
    abonnements.abort();
    trace.push(`${cause}@${ms()}`);
    const texte = lire();
    champ.blur(); // ferme le clavier et arrête la dictée
    surFin({
      issue: texte ? 'ok' : 'rien', texte, message: texte ? '' : 'Je n’ai rien entendu.', duree: ms(), premierTexte, trace,
    });
  };
  const ecouteur = (nom, action) => champ.addEventListener(nom, action, { signal: abonnements.signal });

  champ.value = '';
  surChange({ etat: 'clavier', texte: '' });
  ecouteur('input', (e) => {
    if (premierTexte === null) {
      premierTexte = ms();
      trace.push(`${e.inputType || 'input'}@${premierTexte}`);
    }
    clearTimeout(minuteur);
    minuteur = setTimeout(() => terminer(lire() ? 'silence' : 'vide'), lire() ? DELAIS.silence : DELAIS.rienEntendu);
  });
  ecouteur('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    terminer('entree');
  });
  ecouteur('blur', () => terminer('clavier-ferme'));
  champ.focus();
  minuteur = setTimeout(() => terminer('sourd'), DELAIS.rienEntendu);
  return () => terminer('appui');
}
