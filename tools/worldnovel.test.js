// Contrat de lecture des pages publiques de The Novel Keepers.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const { chargerExtension } = require('./ext-harness.js');

const EXTENSION = path.join(__dirname, '..', 'src', 'novel', 'worldnovel.js');
const ADRESSE = 'https://world-novel.fr/lecture/une-oeuvre/chapitres/Chapitre%201';

// Une phrase quelconque, repetee : seule sa LONGUEUR compte pour ces tests.
const phrase = 'La lampe eclairait le seuil et rien ne bougeait encore. ';
const paragraphe = (n) => `<p>${phrase.repeat(n)}</p>`;

// Page servie sans le texte : c'est l'etat mesure sans session.
const PAGE_SANS_TEXTE =
  '<html><body><script>self.__next_f.push([1,"{\\"titre\\":\\"Chapitre 1\\"}"])' +
  '</script><div id="app"></div></body></html>';

// DOM obtenu apres execution du JavaScript avec une session : le site a rendu
// ses paragraphes.
const DOM_AVEC_TEXTE =
  `<html><body><article>${paragraphe(6)}${paragraphe(6)}${paragraphe(6)}` +
  `${paragraphe(6)}</article></body></html>`;

test('la page servie est essayee avant le navigateur', async (t) => {
  const { ext, appels } = chargerExtension(EXTENSION, {
    'fetchv2:/lecture/': DOM_AVEC_TEXTE,
  });
  assert.equal(appels.length, 0);
  const html = await ext.parseChapter(ADRESSE);

  await t.test('le texte revient', () => {
    assert.ok(html.includes('La lampe eclairait'));
  });

  await t.test('aucun navigateur n a ete demande', () => {
    assert.ok(!appels.some((a) => a.canal === 'fetchRendered'),
      'la page servie suffisait, le navigateur ne devait pas etre ouvert');
  });
});

test('le navigateur prend le relais quand la page servie est muette', async (t) => {
  const { ext, appels } = chargerExtension(EXTENSION, {
    'fetchv2:/lecture/': PAGE_SANS_TEXTE,
    'fetchRendered:/lecture/': DOM_AVEC_TEXTE,
  });

  const html = await ext.parseChapter(ADRESSE);

  await t.test('la page servie a bien ete essayee en premier', () => {
    assert.strictEqual(appels[0].canal, 'fetchv2');
  });

  await t.test('le navigateur a ete sollicite ensuite', () => {
    assert.ok(appels.some((a) => a.canal === 'fetchRendered'));
  });

  await t.test('le texte du chapitre revient', () => {
    assert.ok(html.includes('La lampe eclairait'));
    assert.ok(html.length > 600);
  });
});

test('un DOM sans chapitre ne devient pas un faux chapitre', async (t) => {
  // POURQUOI ce test : la lecon des extensions reparees le 2026-09-04. Prendre
  // « le plus long texte de la page » attrape le SYNOPSIS de l'oeuvre et le
  // presente comme un chapitre. Un texte faux affiche comme vrai est pire qu'un
  // message d'attente. Un chapitre compte des dizaines de paragraphes ; un
  // synopsis en compte un ou deux, meme s'il est long.
  const domSynopsisSeul =
    `<html><body><section class="resume">${paragraphe(30)}</section></body></html>`;

  const { ext } = chargerExtension(EXTENSION, {
    'fetchv2:/lecture/': PAGE_SANS_TEXTE,
    'fetchRendered:/lecture/': domSynopsisSeul,
  });

  await assert.rejects(ext.parseChapter(ADRESSE), /indisponible/);
});

test('la demande de connexion est distinguée du contenu de lecture', async () => {
  const page = '<main><p>Connectez-vous pour lire la suite.</p></main>';
  const {ext, appels} = chargerExtension(EXTENSION, {'fetchv2:/lecture/':page});
  await assert.rejects(ext.parseChapter(ADRESSE), /connexion/);
  assert.equal(appels[0].url, ADRESSE.replace('world-novel.fr','novel-keepers.com'));
  assert.equal(appels.length, 1);
});

test('seuls les paragraphes du lecteur sont présentés dans un extrait', async () => {
  const page = '<aside>Extrait en accès libre</aside><div id="article-body"><div>'+paragraphe(6)+'</div>'+paragraphe(6)+paragraphe(6)+'</div><footer>footer</footer>';
  const {ext}=chargerExtension(EXTENSION,{'fetchv2:/lecture/':page});
  const result=await ext.parseChapter(ADRESSE);
  assert.match(result,/Extrait en accès libre/);
  assert.match(result,/La lampe/);
  assert.doesNotMatch(result,/footer/);
});

test('les chapitres publics séparés par des sauts de ligne gardent leur texte', async () => {
  const page='<main id="lecture-page-content"><div id="article-body" class="chapter-content"><h2>Chapitre 1</h2>'+phrase.repeat(3)+'<br><br><em>'+phrase.repeat(2)+'</em></div><footer>Menu</footer></main>';
  const {ext,appels}=chargerExtension(EXTENSION,{'fetchv2:/lecture/':page});
  const body=await ext.parseChapter(ADRESSE);
  assert.match(body, /<p>La lampe/);
  assert.doesNotMatch(body, /Menu|Chapitre 1/);
  assert.equal(appels.length,1);
});
