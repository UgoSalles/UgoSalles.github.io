// Mise au propre du texte entendu, avant toute compréhension :
// 1. les nombres et les heures toujours en chiffres (« sept heures trente » devient « 7h30 ») ;
// 2. les prénoms enregistrés, même si la dictée les écrit comme un mot courant (« tome » devient « Tom »).

const UNITES = {
  zéro: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
  onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
};
const DIZAINES = { vingt: 20, trente: 30, quarante: 40, cinquante: 50 };
const petit = Object.keys(UNITES).filter((m) => m !== 'zéro').join('|');
const L = '\\p{L}\\p{N}'; // \b ne connaît pas les lettres accentuées
const mot = (source) => new RegExp(`(?<![${L}])(?:${source})(?![${L}])`, 'giu');

const NOMBRES = mot(
  `(vingt|trente|quarante|cinquante)(?:(?:[ -]et[ -]|[ -])(${petit}))?|(dix)[ -](sept|huit|neuf)|(${Object.keys(UNITES).join('|')})`,
);

function nombresEnChiffres(texte) {
  return texte.replace(NOMBRES, (tout, dizaine, unite, dix, apresDix, seul, position, phrase) => {
    if (dizaine) {
      const u = unite ? UNITES[unite.toLowerCase()] : 0;
      // « vingt douze » n'est pas un nombre : on garde les deux séparés.
      return u > 9 ? `${DIZAINES[dizaine.toLowerCase()]} ${u}` : String(DIZAINES[dizaine.toLowerCase()] + u);
    }
    if (dix) return String(10 + UNITES[apresDix.toLowerCase()]);
    // « un enfant », « une garde » : ce n'est un nombre que devant « heure ».
    if (/^une?$/i.test(seul) && !/^\s*(h|heures?)(?![\p{L}])/iu.test(phrase.slice(position + tout.length))) return tout;
    return String(UNITES[seul.toLowerCase()]);
  });
}

const heure = (h, m = 0) => {
  const total = (((h * 60 + m) % 1440) + 1440) % 1440;
  const minutes = total % 60;
  return `${Math.floor(total / 60)}h${minutes ? String(minutes).padStart(2, '0') : ''}`;
};

function heuresEnChiffres(texte) {
  return texte
    // « cet heures », « cette heures » : la dictée a mal entendu « sept heures ».
    .replace(mot('(?:cet|cette|set) heures'), '7 heures')
    // « 17 heures mois le quart », « dix-huit, heures trente »
    .replace(/(heures?|h) (?:au moins|mois|moi) le quart/giu, '$1 moins le quart')
    .replace(/(\d), (?=heures?(?!\p{L}))/giu, '$1 ')
    .replace(mot('midi'), '12 heures')
    .replace(mot('minuit'), '0 heures')
    .replace(/(?<![\p{N}:])([01]?\d|2[0-4])\s*:\s*([0-5]\d)(?![\p{N}:])/gu, (_, h, m) => heure(+h, +m))
    .replace(
      /(?<!\p{N})([01]?\d|2[0-4])\s*(?:heures?|h)(?!\p{L})(?:\s*(?:(et demie?)|(et quart|un quart)|moins (le quart|\d{1,2})|([0-5]?\d)(?!\p{N}|\s*(?:heures?|h)(?!\p{L}))(?:\s*(?:minutes?|min)(?!\p{L}))?))?/giu,
      (tout, h, demie, quart, moins, minutes) => {
        if (demie) return heure(+h, 30);
        if (quart) return heure(+h, 15);
        if (moins) return heure(+h, /quart/i.test(moins) ? -15 : -Number(moins));
        return heure(+h, Number(minutes ?? 0));
      },
    );
}

const sansAccent = (s) => s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/\p{M}/gu, '');

/** Clé sonore approximative du français : deux mots qui se prononcent pareil ont la même clé. */
export function son(brut, { enTete = false } = {}) {
  const cle = sansAccent(brut)
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/ch|sh/g, '1')
    .replace(/h/g, '')
    .replace(/(e?au|o)(?=[^aeiouy]|$)/g, 'o')
    .replace(/ou/g, '2')
    .replace(/(ai|ei|ay|ey)(?![nm])/g, 'e')
    .replace(/(er|ez|et|es)$/g, 'e')
    .replace(/y/g, 'i')
    .replace(/qu?/g, 'k')
    .replace(/c(?=[ei])/g, 's')
    .replace(/c/g, 'k')
    .replace(/g(?=[ei])/g, 'j')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1');
  // Première moitié d'un prénom coupé (« les os » pour « Léo ») : sa fin se prononce.
  if (enTete) return cle;
  return cle
    .replace(/([^aeiou])e$/, '$1')
    .replace(/(?<=.)[tdxsp]$/, '');
}

// Mots utiles aux phrases de planning : jamais pris pour un prénom, même s'ils sonnent pareil.
const PROTEGES = new Set(
  ('lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre '
  + 'novembre decembre demain apres avant hier matin midi soir minuit heure heures semaine mois jour jours tous toutes les le la '
  + 'l un une des du de d a au aux en et ou mais pas ne n non oui je tu il elle on ce c est cet cette qui que qu chez pour par sur '
  + 'dans vient viens venir arrive arriver part pars partir garde garder reste absent absente malade vacances ajoute ajouter enfant '
  + 'supprime supprimer annule annuler derniere modification place lieu moins quart demi demie prochain prochaine desormais jusqu '
  + 'plus sera ma mon sa son ses mes s y').split(' '),
);
const ARTICLE = /^(?:un|une|le|la|les|des|du)$/i;

function prenomsReconnus(texte, prenoms) {
  const parSon = new Map();
  for (const p of prenoms) if (!parSon.has(son(p))) parSon.set(son(p), p);
  const connus = new Set(prenoms.map(sansAccent));
  // Prénom collé au mot voisin : « cet homme » pour « c'est Tom », « Léopard » pour « Léo part ».
  const colles = new Map();
  for (const p of prenoms) {
    colles.set(son(`cé${p}`), `c’est ${p}`);
    colles.set(son(`${p}part`), `${p} part`);
  }

  const morceaux = texte.split(/([\p{L}]+)/u); // les mots sont aux indices impairs
  const sortie = [];
  for (let i = 0; i < morceaux.length; i++) {
    const m = morceaux[i];
    if (i % 2 === 0) { sortie.push(m); continue; }
    if (connus.has(sansAccent(m))) {
      sortie.push(prenoms.find((p) => sansAccent(p) === sansAccent(m)));
      continue;
    }
    // Prénom coupé en deux par la dictée : « et ma » pour « Emma ».
    const suivant = morceaux[i + 2];
    if (suivant && /^[ '’-]$/.test(morceaux[i + 1]) && !connus.has(sansAccent(suivant))) {
      const p = parSon.get(son(m, { enTete: true }) + son(suivant));
      if (p) { sortie.push(p); i += 2; continue; }
      const colle = colles.get(son(m + suivant));
      if (colle) { sortie.push(colle); i += 2; continue; }
    }
    if (!PROTEGES.has(sansAccent(m)) && colles.has(son(m))) { sortie.push(colles.get(son(m))); continue; }
    const p = PROTEGES.has(sansAccent(m)) ? undefined : parSon.get(son(m));
    if (!p) { sortie.push(m); continue; }
    // « une tome » : l'article vient de la dictée, pas de la phrase.
    if (sortie.length >= 2 && ARTICLE.test(sortie.at(-2)) && sortie.at(-1) === ' ') sortie.splice(-2, 2);
    sortie.push(p);
  }
  return sortie.join('');
}

export function mettreAuPropre(texte, prenoms = []) {
  const net = texte.normalize('NFC').replace(/[\u00a0\u202f\s]+/g, ' ').trim();
  return prenomsReconnus(heuresEnChiffres(nombresEnChiffres(net)), prenoms);
}
