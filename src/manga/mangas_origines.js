/** Mangas Origines / Mangas Kaï — extension manga française, version 7. */
const KAI_ORIGIN = 'https://mangaskai.com';
const HITOMI_ORIGIN = 'https://mangas-origines.fr';
const HEADERS = { Referer: KAI_ORIGIN + '/', Accept: 'application/json' };
const PAGE_SIZE = 36;
const CACHE_MS = 10 * 60 * 1000;

async function kaiJson(path) {
  const response = await fetchv2(KAI_ORIGIN + path, { headers: HEADERS });
  if (/cf-chl|just a moment|403 forbidden/i.test(response.slice(0, 2048))) {
    throw new Error('Mangas Kaï : vérification ou accès refusé (403).');
  }
  try {
    return JSON.parse(response);
  } catch (_) {
    throw new Error('Mangas Kaï : réponse non reconnue pour ' + path);
  }
}

// The old /oeuvre/ URLs are keys for library items, reading state and downloads.
function workUrl(slug) {
  return HITOMI_ORIGIN + '/oeuvre/' + slug + '/';
}

function urlParts(value) {
  const match = String(value || '').match(/^(?:https?:\/\/(?:www\.)?(?:mangas-origines\.fr|mangaskai\.com))?\/(?:oeuvre|catalogues|manga)\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?\/?(?:[?#].*)?$/i);
  if (!match) throw new Error('Mangas Kaï : adresse d’œuvre ou de chapitre invalide.');
  return { work: match[1], chapter: match[2] };
}

function imageUrl(value, base = KAI_ORIGIN + '/') {
  if (typeof value !== 'string' || value.length === 0) return '';
  if (value.startsWith('//')) return 'https:' + value;
  if (value.startsWith('/')) return KAI_ORIGIN + value;
  if (/^https?:\/\//i.test(value)) return value.replace(/^http:/i, 'https:');
  if (/^[a-z0-9][a-z0-9_/%.-]*$/i.test(value) && /^https:\/\//.test(base)) return base + value;
  return '';
}

function searchKey(value) {
  return String(value || '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ');
}

function selectFilter(name, values) {
  return { type: 'SelectFilter', name, default: 0,
    values: values.map(([displayName, value]) => ({ displayName, value })) };
}

function chapterNumber(chapter) {
  const match = chapter.slug.match(/^chapitre-(\d+(?:[.-]\d+)?)/i);
  return match ? Number(match[1].replace('-', '.')) : 0;
}

class DefaultExtension extends MProvider {
  constructor() {
    super();
    this._catalogue = null;
    this._works = new Map();
  }

  get name() { return 'Mangas Origines'; }
  get lang() { return 'fr'; }
  get baseUrl() { return KAI_ORIGIN; }
  get supportsLatest() { return true; }
  get isMature() { return false; }
  get hasCloudflare() { return false; }

  async _loadCatalogue() {
    if (this._catalogue && Date.now() - this._catalogue.at < CACHE_MS) {
      return this._catalogue.data;
    }
    const data = await kaiJson('/wp/oeuvres');
    if (!data || !Array.isArray(data.s) || !Array.isArray(data.genres) || !Array.isArray(data.types)) {
      throw new Error('Mangas Kaï : catalogue incomplet.');
    }
    this._catalogue = { at: Date.now(), data };
    return data;
  }

  async _list(page, query, filters, defaultSort) {
    const data = await this._loadCatalogue();
    const options = Object.fromEntries((filters || []).map(filter => [filter.name, filter.value]));
    const words = searchKey(query).split(/\s+/).filter(Boolean);
    const genre = data.genres.findIndex(row => row[1] === options.Genre);
    const matches = data.s.filter(row => {
      const type = data.types[row[5]];
      return row[2] && row[1] && type !== 'webnovel' &&
        (!options.Origine || options.Origine === type) &&
        (options.Statut !== 'termine' || row[10] === 1) &&
        (options.Statut !== 'en-cours' || row[10] !== 1) &&
        (genre < 0 || (row[6] || []).includes(genre)) &&
        words.every(word => (searchKey(row[1]) + ' ' + searchKey(row[13])).includes(word));
    });
    const sorters = {
      recents: (a, b) => b[12] - a[12],
      populaire: (a, b) => b[7] - a[7] || b[8] - a[8],
      notes: (a, b) => b[9] - a[9] || b[8] - a[8],
      az: (a, b) => a[1].localeCompare(b[1], 'fr'),
    };
    matches.sort(sorters[options.Tri] || sorters[defaultSort]);
    const start = (Math.max(1, Number(page) || 1) - 1) * PAGE_SIZE;
    return {
      list: matches.slice(start, start + PAGE_SIZE).map(row => ({
        title: row[1],
        url: workUrl(row[2]),
        imageUrl: imageUrl(row[3], data.base),
        genres: (row[6] || []).map(index => data.genres[index]?.[0]).filter(Boolean),
        headers: { Referer: HEADERS.Referer },
      })),
      hasNextPage: start + PAGE_SIZE < matches.length,
    };
  }

  getPopular(page) { return this._list(page, '', [], 'populaire'); }
  getLatestUpdates(page) { return this._list(page, '', [], 'recents'); }
  search(query, page, filters) { return this._list(page, query, filters, 'recents'); }

  async getFilterList() {
    const data = await this._loadCatalogue();
    return [
      selectFilter('Tri', [['Récents', 'recents'], ['Populaire', 'populaire'], ['Mieux notés', 'notes'], ['A à Z', 'az']]),
      selectFilter('Statut', [['Tous', 'tous'], ['En cours', 'en-cours'], ['Terminé', 'termine']]),
      selectFilter('Origine', [['Toutes', ''], ['Manhwa', 'manhwa'], ['Manhua', 'manhua'], ['Manga', 'manga']]),
      selectFilter('Genre', [['Tous', ''], ...data.genres.map(([name, slug]) => [name, slug])]),
    ];
  }

  async _loadWork(slug) {
    const cached = this._works.get(slug);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;
    const data = await kaiJson('/wp/serie/' + encodeURIComponent(slug));
    if (!data || !data.t || !Array.isArray(data.chapitres)) {
      throw new Error('Mangas Kaï : fiche ou sommaire incomplet.');
    }
    if (data.chapitres.length > 0) {
      if (this._works.size >= 4) this._works.delete(this._works.keys().next().value);
      this._works.set(slug, { at: Date.now(), data });
    }
    return data;
  }

  async getMangaDetail(url) {
    const { work } = urlParts(url);
    const data = await this._loadWork(work);
    const statuses = { 'on-going': 'Ongoing', completed: 'Completed', termine: 'Completed', hiatus: 'Hiatus' };
    return {
      title: data.t,
      url: workUrl(work),
      imageUrl: imageUrl(data.couv),
      description: data.synopsis || '',
      status: statuses[data.statut] || 'Unknown',
      genres: (data.genres || []).map(genre => genre.nom).filter(Boolean),
      authors: (data.auteurs || []).filter(author => typeof author === 'string'),
      headers: { Referer: HEADERS.Referer },
    };
  }

  async getChapterList(url) {
    const { work } = urlParts(url);
    const data = await this._loadWork(work);
    const seen = new Set();
    return data.chapitres.slice().reverse().flatMap(chapter => {
      if (!/^[a-z0-9-]+$/i.test(chapter.slug || '') || seen.has(chapter.slug)) return [];
      seen.add(chapter.slug);
      const number = chapterNumber(chapter);
      return [{
        title: chapter.nom || 'Chapitre ' + number,
        url: workUrl(work) + chapter.slug + '/',
        number,
        dateUpload: (Number(chapter.date) || 0) * 1000,
      }];
    });
  }

  async getPageList(url) {
    const { work, chapter } = urlParts(url);
    if (!chapter) throw new Error('Mangas Kaï : adresse de chapitre manquante.');
    const data = await kaiJson('/wp/chapitre/' + encodeURIComponent(work) + '/' + encodeURIComponent(chapter));
    const referer = KAI_ORIGIN + '/manga/' + work + '/' + chapter + '/';
    const pages = Array.isArray(data?.pages)
      ? data.pages.map(page => imageUrl(page?.u)).filter(Boolean)
      : [];
    if (!pages.length || pages.length !== data.pages.length) {
      throw new Error('Mangas Kaï : aucune liste complète de planches pour ce chapitre.');
    }
    return pages.map((url, index) => ({ index, imageUrl: url, headers: { Referer: referer } }));
  }
}
