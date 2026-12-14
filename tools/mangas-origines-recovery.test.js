const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chargerExtension, normaliser } = require('./ext-harness.js');

const source = path.join(__dirname, '../src/manga/mangas_origines.js');
const legacy = 'https://mangas-origines.fr/oeuvre/essai/';
const site = 'https://mangaskai.com';
const chapter = n => legacy + 'chapitre-' + n + '/';
const catalogue = {
  base: site + '/i/w/', types: ['manhwa', 'webnovel'], genres: [['Mystère', 'mystere', 1]],
  s: [
    [1, 'Essai', 'essai', 'cover.webp', '', 0, [0], 10, 15, 4, 0, 2, 20, 'Autre nom'],
    [2, 'Roman', 'roman', '', '', 1, [], 20, 20, 5, 0, 1, 21, ''],
  ],
};
const chapters = [2, 1].map(n => ({ slug: 'chapitre-' + n, nom: 'Chapitre ' + n, date: n }));
const detail = {
  t: 'Essai', couv: '/i/c.webp', statut: 'on-going',
  genres: [{ nom: 'Mystère' }], auteurs: ['A. Auteur'], chapitres: chapters,
};
const image = n => ({ pages: [{ u: '/i/pages/' + n + '.jpg' }] });
const fixtures = {
  '/wp/oeuvres': JSON.stringify(catalogue),
  '/wp/serie/essai': JSON.stringify(detail),
  '/wp/chapitre/essai/chapitre-1': JSON.stringify(image(1)),
  '/wp/chapitre/essai/chapitre-2': JSON.stringify(image(2)),
};

test('uses Kai for the catalogue and both readers without changing saved work or chapter URLs', async () => {
  const { ext, appels } = chargerExtension(source, fixtures);
  const items = (await ext.getPopular(1)).list;
  assert.equal(items.length, 1);
  assert.equal(items[0].url, legacy);
  assert.equal(items[0].imageUrl, site + '/i/w/cover.webp');
  const work = await ext.getMangaDetail('https://mangaskai.com/manga/essai/');
  assert.equal(work.url, legacy);
  assert.deepEqual(normaliser(work.authors), ['A. Auteur']);
  const list = await ext.getChapterList('/catalogues/essai/');
  assert.deepEqual(normaliser(list.map(c => c.url)), [chapter(1), chapter(2)]);
  for (const c of list) {
    const pages = await ext.getPageList(c.url);
    assert.equal(pages[0].imageUrl, site + '/i/pages/' + c.number + '.jpg');
    assert.equal(pages[0].headers.Referer, site + '/manga/essai/chapitre-' + c.number + '/');
  }
  assert.equal(appels.filter(call => call.url.includes('/wp/serie/essai')).length, 1);
  assert.ok(appels.every(call => call.url.startsWith(site + '/wp/')));
});

test('applies genre filtering and finds alternate titles in the new catalogue', async () => {
  const { ext } = chargerExtension(source, fixtures);
  assert.equal((await ext.search('autre nom', 1, [{ name: 'Genre', value: 'mystere' }])).list.length, 1);
  assert.equal((await ext.search('introuvable', 1, [])).list.length, 0);
});

test('malformed sheets and incomplete pages fail explicitly and are retryable', async () => {
  const { ext } = chargerExtension(source, {
    ...fixtures,
    '/wp/serie/essai': ['<html>chargement</html>', JSON.stringify(detail)],
    '/wp/chapitre/essai/chapitre-1': JSON.stringify({ pages: [{ u: '/i/a.jpg' }, {}] }),
  });
  await assert.rejects(ext.getChapterList(legacy), /réponse non reconnue/);
  assert.equal((await ext.getChapterList(legacy)).length, 2);
  await assert.rejects(ext.getPageList(chapter(1)), /liste complète/);
});

test('an empty chapter list is explicit and a subsequent call refreshes it', async () => {
  const { ext } = chargerExtension(source, {
    '/wp/serie/essai': [JSON.stringify({ ...detail, chapitres: [] }), JSON.stringify(detail)],
  });
  assert.equal((await ext.getChapterList(legacy)).length, 0);
  assert.equal((await ext.getChapterList(legacy)).length, 2);
});

test('a verification page is reported rather than interpreted as an empty catalogue', async () => {
  const { ext } = chargerExtension(source, { '/wp/oeuvres': '<title>Just a moment...</title>' });
  await assert.rejects(ext.getPopular(1), /403/);
});
