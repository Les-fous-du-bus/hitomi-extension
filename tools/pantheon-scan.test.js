const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chargerExtension } = require('./ext-harness.js');

const source = path.join(__dirname, '../src/manga/pantheon_scan.js');
const work = 'https://pantheon-scan.com/manga/fixture/';
const chapter = (number, date) =>
  `<li class="wp-manga-chapter "><a href="${work}chapitre-${number}/">Chapitre ${number}</a><span class="chapter-release-date"><i>${date}</i></span></li>`;

test('le sommaire POST fonctionne quand la fiche GET est indisponible', async () => {
  const { ext } = chargerExtension(source, {
    '/ajax/chapters/': chapter(2, '28 février 2026') + chapter(1, '19 janvier 2025'),
    '/manga/fixture/': { status: 503, error: 'Service indisponible' },
  });
  const chapters = await ext.getChapterList(work + '?ref=catalogue');
  assert.equal(chapters.length, 2);
  assert.equal(chapters[0].number, 1);
  assert.equal(chapters[0].dateUpload, new Date(2025, 0, 19).getTime());
  assert.equal(chapters[1].dateUpload, new Date(2026, 1, 28).getTime());
});

test('la fiche HTML prend le relais quand le sommaire POST est vide', async () => {
  const { ext } = chargerExtension(source, {
    '/ajax/chapters/': '',
    '/manga/fixture/': chapter(2, 'date inconnue') + chapter(1, 'il y a 2 jours'),
  });
  const chapters = await ext.getChapterList(work);
  assert.equal(chapters.length, 2);
  assert.ok(Math.abs(chapters[0].dateUpload - (Date.now() - 172800000)) < 5000);
  assert.equal(chapters[1].dateUpload, 0);
});
