const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chargerExtension} = require('./ext-harness');
const load = (id, replies) => chargerExtension(path.join(__dirname, '../src/manga', id + '.js'), replies);
test('MangaScantrad lit les cartes et les chapitres intégrés dans la fiche', async () => {
  const card = name => '<div class="page-item-detail manga  "><div class="thumb"><img src="/cover"></div>' +
    '<div class="post-title font-title"><h3><a href="/manga/'+name+'/">'+name+'</a></h3></div></div>';
  const {ext,appels} = load('manga_scantrad', {'m_orderby=trending':card('A')+card('B'),
    '/manga/A/':'<li class="row wp-manga-chapter"><a href="/first">Vol.1 Chapitre 92,5</a></li>'});
  assert.deepEqual(Array.from((await ext.getPopular(1)).list,c=>c.title), ['A','B']);
  assert.equal((await ext.getChapterList('/manga/A/'))[0].number,92.5);
  assert.equal(appels.length,2);
});
test('MangaScantrad conserve les images du chapitre dans l’ordre et exclut le bandeau', async () => {
  const {ext} = load('manga_scantrad', {'/chapitre/':
    '<img src="https://cdn.test/banner"><img class="wp-manga-chapter-img" src="data:image/gif" data-src="//cdn.test/1.jpg">' +
    '<img src="https://cdn.test/2.jpg" class="wp-manga-chapter-img">'});
  const pages = await ext.getPageList('/chapitre/');
  assert.deepEqual(Array.from(pages,p=>p.imageUrl), ['https://cdn.test/1.jpg','https://cdn.test/2.jpg']);
});
test('MangaScantrad charge le sommaire différé par POST', async () => {
  const {ext,appels} = load('manga_scantrad', {'/manga/a/':'<div id="manga-chapters-holder"></div>',
    'ajax/chapters/':'<li class="wp-manga-chapter"><a href="/ch-1/">Ch.1 - Départ</a></li>'});
  assert.equal((await ext.getChapterList('/manga/a/'))[0].number,1);
  assert.equal(appels[1].options.method,'POST');
});
test('MangaScantrad limite les pages non marquées au corps du lecteur', async () => {
  const {ext} = load('manga_scantrad', {'/chapitre/':'<div class="reading-content"><div><img src="/1.jpg"></div>' +
    '<p><img src="/2.jpg"></p></div><img src="/logo">'});
  const pages = await ext.getPageList('/chapitre/');
  assert.deepEqual(Array.from(pages,p=>p.imageUrl), ['https://manga-scantrad.io/1.jpg','https://manga-scantrad.io/2.jpg']);
});
