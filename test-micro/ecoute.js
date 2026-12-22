// Écoute : voix vers texte, sans affichage. N'utilise pas la reconnaissance vocale de Safari
// (sourde après la première phrase, bug WebKit 321436) : le micro est lu directement et le texte
// est reconnu sur le téléphone par /planning-voix/moteur/.

const MOTEUR = '/planning-voix/moteur/';
const SANS_SON = 900; // ms sans aucun son réel avant de rouvrir le micro
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

export function creerEcoute({ prenoms, surMoteur }) {
  const ouvrier = new Worker(`${MOTEUR}ouvrier.js`);
  let etatMoteur = 'chargement';
  let micro = null; // { flux, contexte, piste }
  let ecoute = null;
  let compteur = 0;

  ouvrier.onmessage = ({ data }) => {
    if (data.type === 'progression') surMoteur({ etat: 'chargement', part: data.part });
    else if (data.type === 'pret') { etatMoteur = 'pret'; surMoteur({ etat: 'pret' }); }
    else if (data.type === 'panne') {
      etatMoteur = 'panne';
      surMoteur({ etat: 'panne', message: data.message });
      ecoute?.finir({ texte: '', cause: 'panne', message: `La reconnaissance vocale n’a pas démarré : ${data.message}` });
    } else if (ecoute && data.id === ecoute.id) {
      if (data.type === 'texte') ecoute.texte(data.texte);
      if (data.type === 'termine') ecoute.finir(data);
    }
  };
  ouvrier.onerror = (e) => ouvrier.onmessage({ data: { type: 'panne', message: e.message || 'fichier introuvable' } });
  ouvrier.postMessage({ type: 'charger', prenoms });

  function fermerMicro() {
    if (!micro) return;
    micro.piste.stop();
    micro.contexte.close().catch(() => {});
    micro = null;
  }

  const utilisable = () => micro && micro.piste.readyState === 'live' && micro.contexte.state !== 'closed';

  async function ouvrirMicro(noter) {
    // Le contexte doit être créé pendant l'appui, avant toute attente.
    const contexte = new (window.AudioContext || window.webkitAudioContext)();
    const reprise = contexte.resume();
    try {
      const flux = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      noter('micro-ouvert');
      await Promise.race([reprise, pause(800)]);
      await contexte.audioWorklet.addModule(`${MOTEUR}capteur.js`);
      const source = contexte.createMediaStreamSource(flux);
      const capteur = new AudioWorkletNode(contexte, 'capteur');
      const muet = contexte.createGain(); // relié à la sortie pour que Safari fasse tourner le capteur
      muet.gain.value = 0;
      source.connect(capteur).connect(muet).connect(contexte.destination);
      const piste = flux.getAudioTracks()[0];
      capteur.port.onmessage = ({ data }) => ecoute?.son(data, contexte.sampleRate);
      micro = { flux, contexte, piste };
    } catch (e) {
      contexte.close().catch(() => {});
      throw e;
    }
  }

  /** Lance une écoute. surFin est toujours appelé une fois. Renvoie la fonction d'arrêt. */
  function ecouter({ surChange, surFin }) {
    const debut = performance.now();
    const trace = [];
    const noter = (nom) => trace.push(`${nom}@${Math.round(performance.now() - debut)}`);
    const id = ++compteur;
    let texte = '';
    let sonRecu = false;
    let fini = false;
    let essais = 0;
    let garde;

    const surveiller = () => {
      clearTimeout(garde);
      garde = setTimeout(async () => {
        if (fini || sonRecu) return;
        essais += 1;
        noter(`muet(${micro?.contexte.state},${micro?.piste.readyState},${micro?.piste.muted ? 'coupe' : 'actif'})`);
        fermerMicro();
        if (essais > 2) {
          ecoute.finir({ texte: '', cause: 'muet', message: 'Le micro ne répond pas. Ferme l’appli, rouvre-la et réessaie.' });
          return;
        }
        await demarrer();
      }, SANS_SON);
    };

    const demarrer = async () => {
      try {
        if (utilisable()) {
          micro.piste.enabled = true;
          noter(`micro-garde(${micro.contexte.state})`);
          await Promise.race([micro.contexte.resume(), pause(500)]);
        } else {
          fermerMicro();
          await ouvrirMicro(noter);
        }
        if (fini) { reposer(); return; }
        surveiller();
      } catch (e) {
        noter(`refus:${e.name}`);
        const refuse = e.name === 'NotAllowedError';
        ecoute?.finir({ texte: '', cause: e.name, message: refuse ? 'Le micro est refusé. Autorise-le pour ce site.' : `Le micro ne répond pas (${e.name}).` });
      }
    };

    const reposer = () => {
      // La piste est coupée mais gardée : la rouvrir ferait réapparaître la demande d'autorisation.
      if (!micro || ecoute) return;
      micro.piste.enabled = false;
      micro.contexte.suspend().catch(() => {});
    };

    ecoute?.finir({ texte: '', cause: 'remplacee', message: '' });
    ecoute = {
      id,
      son(echantillons, frequence) {
        let max = 0;
        for (const x of echantillons) { const a = Math.abs(x); if (a > max) max = a; }
        if (!sonRecu) {
          if (max === 0) return; // iOS envoie parfois du silence parfait : ce n'est pas encore le micro
          sonRecu = true;
          noter('son');
          surChange({ etat: 'ecoute', texte });
        }
        surChange({ niveau: max });
        ouvrier.postMessage({ type: 'son', id, echantillons, frequence }, [echantillons.buffer]);
      },
      texte(t) {
        if (!texte) noter('texte');
        texte = t;
        surChange({ etat: 'ecoute', texte });
      },
      finir({ texte: final, cause, message }) {
        if (fini) return;
        fini = true;
        clearTimeout(garde);
        noter(cause);
        ecoute = null;
        reposer();
        const issue = final ? 'ok' : message ? 'erreur' : 'rien';
        surFin({ issue, texte: final, message: message || (final ? '' : 'Je n’ai rien entendu.'), trace });
      },
    };
    const courante = ecoute;
    surChange({ etat: 'prepare', texte });
    ouvrier.postMessage({ type: 'debut', id });
    demarrer();

    return () => {
      if (fini) return;
      noter('appui');
      surChange({ etat: 'analyse', texte });
      if (etatMoteur !== 'pret' || !sonRecu) courante.finir({ texte: '', cause: 'arret' });
      else {
        ouvrier.postMessage({ type: 'fin', id });
        setTimeout(() => courante.finir({ texte, cause: 'fin-forcee' }), 5000);
      }
    };
  }

  return { ecouter, get etatMoteur() { return etatMoteur; } };
}
