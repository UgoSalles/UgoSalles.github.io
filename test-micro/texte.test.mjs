// node --test test-micro/
import test from 'node:test';
import assert from 'node:assert/strict';
import { mettreAuPropre } from './texte.js';

const PRENOMS = ['Léo', 'Emma', 'Tom'];
const CAS = [
  // heures
  ['jeudi Tom de sept heures trente à huit heures trente', 'jeudi Tom de 7h30 à 8h30'],
  ['jeudi Tom de 7 heures 30 à 8h30', 'jeudi Tom de 7h30 à 8h30'],
  ['de 07:30 à 18 h 30', 'de 7h30 à 18h30'],
  ['de seize heures trente à dix-huit heures trente', 'de 16h30 à 18h30'],
  ['de dix sept heures à vingt et une heures', 'de 17h à 21h'],
  ['Léo part à vingt-deux heures quinze', 'Léo part à 22h15'],
  ['à huit heures et demie', 'à 8h30'],
  ['à 8 heures et demi', 'à 8h30'],
  ['à neuf heures et quart', 'à 9h15'],
  ['à dix-sept heures moins le quart', 'à 16h45'],
  ['à 17h moins le quart', 'à 16h45'],
  ['à neuf heures moins dix', 'à 8h50'],
  ['à midi', 'à 12h'],
  ['à midi et demi', 'à 12h30'],
  ['à minuit', 'à 0h'],
  ['à une heure', 'à 1h'],
  ['de cet heures à 9 heures', 'de 7h à 9h'],
  ['de huit à dix-sept heures', 'de 8 à 17h'],
  ['de 8 heures 17 heures', 'de 8h 17h'],
  ['de 8 heures 5 à 9 heures', 'de 8h05 à 9h'],
  ['à 14 heures 30 minutes', 'à 14h30'],
  ['à 8\u00a0h\u00a030', 'à 8h30'],
  ['à cette heure', 'à cette heure'],
  // dates et articles
  ['mercredi treize janvier', 'mercredi 13 janvier'],
  ['du huit au dix-neuf février', 'du 8 au 19 février'],
  ['le vingt et un mars', 'le 21 mars'],
  ['ajoute un enfant', 'ajoute un enfant'],
  ['le 13 Léo arrive à 9 heures', 'le 13 Léo arrive à 9h'],
  // prénoms
  ['jeudi tome de 7h30 à 8h30', 'jeudi Tom de 7h30 à 8h30'],
  ['vendredi c’est une tome à la place d’Emma', 'vendredi c’est Tom à la place d’Emma'],
  ['lundi prochain la tomme part à 17h', 'lundi prochain Tom part à 17h'],
  ['TOM arrive à 9h', 'Tom arrive à 9h'],
  ['leo arrive à 9h', 'Léo arrive à 9h'],
  ['les os arrive à 9h', 'Léo arrive à 9h'],
  ['demain Léo part à 16h et ma ne vient pas', 'demain Léo part à 16h Emma ne vient pas'],
  ['Emma ne vient pas vendredi', 'Emma ne vient pas vendredi'],
  ['c’est Tom à la place d’Emma', 'c’est Tom à la place d’Emma'],
  ['Vendredi, cet homme à la place d’Emma', 'Vendredi, c’est Tom à la place d’Emma'],
  ['Demain Léopard à seize heures', 'Demain Léo part à 16h'],
  ['Tom part à dix-sept heures mois le quart', 'Tom part à 16h45'],
  ['Tom part à dix-sept heures au moins le quart', 'Tom part à 16h45'],
  ['de seize heures trente à dix-huit, heures trente', 'de 16h30 à 18h30'],
  ['cette semaine Emma ne vient pas', 'cette semaine Emma ne vient pas'],
  // un prénom seulement proche n'est pas remplacé : l'appli devra poser la question
  ['Théo arrive à 9h', 'Théo arrive à 9h'],
];
for (const [entendu, attendu] of CAS) test(entendu, () => assert.equal(mettreAuPropre(entendu, PRENOMS), attendu));

test('un mois ou un mot courant ne devient jamais un prénom', () => {
  assert.equal(mettreAuPropre('le 8 mai mais pas le matin', ['Maé', 'Mathis']), 'le 8 mai mais pas le matin');
});
test('sans prénom enregistré, les mots restent tels quels', () => {
  assert.equal(mettreAuPropre('une tome à sept heures'), 'une tome à 7h');
});
