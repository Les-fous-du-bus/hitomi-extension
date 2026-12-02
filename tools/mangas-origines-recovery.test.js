const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chargerExtension } = require('./ext-harness.js');
const source = path.join(__dirname, '../src/manga/mangas_origines.js');
const work = 'https://mangas-origines.fr/oeuvre/essai/';
const endpoint = work + 'ajax/chapters';
const chapter = n => work + 'chapitre-' + n + '/';
const row = n => "<div data-nom='Chapitre " + n + "' class='en-trop ori-chl-row'><a class='ori-chl-num' href='" +
  chapter(n) + "'>" + n + "</a><span class='ori-chl-nom'>Chapitre " + n + '</span></div>';
const detail = '<h1 class="ori-sr-title">Essai</h1>';
const list = row(2) + row(1);

test('catalogue, fiche, sommaire réutilisé après retour, deux chapitres puis actualisation', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 2) });
  const catalog = '<a class="ori-card" href="/oeuvre/essai/"><span class="ori-card-title">Essai</span></a>';
  const page = n => '<div class="page-break"><img class="wp-manga-chapter-img" src="https://images.example/' + n + '.jpg"></div>';
  const {ext, appels} = chargerExtension(source, {
    '/admin-ajax.php': JSON.stringify({ success: true, data: { html: catalog, more: false } }),
    [work]: detail, [endpoint]: [list, row(3)+list],
    [chapter(1)]: page(1), [chapter(2)]: page(2),
  });
  const item = (await ext.getPopular(1)).list[0];
  assert.equal(item.url, work);
  assert.equal((await ext.getMangaDetail(item.url)).title, 'Essai');
  const chapters = await ext.getChapterList(item.url);
  assert.deepEqual(Array.from(chapters, ch => ch.url), [chapter(1), chapter(2)]);
  for (const ch of chapters) {
    const pages = await ext.getPageList(ch.url);
    assert.equal(pages[0].imageUrl, 'https://images.example/' + ch.number + '.jpg');
  }
  assert.equal((await ext.getChapterList('/catalogues/essai/')).length, 2);
  assert.equal(appels.filter(a => a.url===endpoint).length, 1);
  t.mock.timers.tick(10*60*1000);
  assert.equal((await ext.getChapterList(work)).length, 3);
});

test('réponse non reconnue ou erreur réseau sans sommaire ne devient jamais zéro chapitre', async () => {
  for (const bad of ['', '<html>chargement</html>', {error:'Connection timed out'}]) {
    const {ext} = chargerExtension(source, { [endpoint]: [bad, list], [work]: detail });
    await assert.rejects(ext.getChapterList(work), /sommaire|timed out/);
    assert.equal((await ext.getChapterList(work)).length, 2);
  }
});

test('un sommaire rendu dans la fiche reste utilisable et appartient à cette œuvre', async () => {
  const {ext} = chargerExtension(source, { [endpoint]: '', [work]:detail+list+row(99).replace('/essai/', '/autre/') });
  assert.deepEqual(Array.from(await ext.getChapterList(work), ch => ch.number), [1,2]);
});

test('une liste explicitement vide reste vide et se recharge au prochain appel', async () => {
  const {ext} = chargerExtension(source, { [endpoint]: ['<p>Aucun chapitre disponible.</p>', list] });
  assert.equal((await ext.getChapterList(work)).length, 0);
  assert.equal((await ext.getChapterList(work)).length, 2);
});

test('le cache ne mélange pas deux œuvres', async () => {
  const {ext} = chargerExtension(source, { [endpoint]: list, '/oeuvre/autre/': '<p></p>' });
  assert.equal((await ext.getChapterList(work)).length, 2);
  await assert.rejects(ext.getChapterList('/oeuvre/autre/'), /sommaire/);
});

test('fiche, sommaire et lecteur signalent le refus de la source', async () => {
  for (const html of ['<title>Just a moment...</title>', '<h1>403 Forbidden</h1>']) {
    const {ext, appels} = chargerExtension(source, { [work]:html });
    for (const fn of [()=>ext.getMangaDetail(work),()=>ext.getChapterList(work),()=>ext.getPageList(chapter(1))]) {
      await assert.rejects(fn(), /vérification|403/);
    }
    assert.equal(appels.length, 3);
  }
});

test('un lecteur sans image et une fiche introuvable gardent un diagnostic', async () => {
  const {ext} = chargerExtension(source, { [work]:'<html></html>' });
  await assert.rejects(ext.getPageList(chapter(1)), /Aucune image/);
  await assert.rejects(ext.getMangaDetail(work), /Titre introuvable/);
});
