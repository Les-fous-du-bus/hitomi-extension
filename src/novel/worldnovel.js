/**
 * World Novel — The Novel Keepers (FR).
 * The catalogue and work metadata come from the public site. Chapter text
 * comes from its reader, using the visible article or its rendered version.
 */
var BASE_URL = "https://novel-keepers.com";
// Existing libraries and offline chapters use this URL as their identifier.
var LIBRARY_URL = "https://world-novel.fr";
function networkUrl(url) {
  if (url.indexOf(LIBRARY_URL + "/") === 0) return BASE_URL + url.slice(LIBRARY_URL.length);
  if (url.indexOf(BASE_URL + "/") === 0) return url;
  if (url.charAt(0) === "/" && url.charAt(1) !== "/") return BASE_URL + url;
  throw new Error("World Novel : adresse de lecture inconnue.");
}

// Nombre de paragraphes en dessous duquel un DOM ne porte pas un chapitre.
// Trois suffit a ecarter un synopsis sans recaler un chapitre tres court.
var MIN_PARAGRAPHES_CHAPITRE = 3;

// Meme plancher de texte que le reste du fichier : un chapitre court depasse
// mille caracteres, le rebut qu'on ecarte tient sous deux cents.
var MIN_TEXTE_CHAPITRE = 600;

var HEADERS = {
  Referer: BASE_URL + "/",
  "Accept-Language": "fr-FR,fr;q=0.9",
};

/**
 * Reassemble le flux de donnees Next.js App Router.
 *
 * POURQUOI ce format : l'App Router diffuse son etat en une suite de fragments
 * `self.__next_f.push([1,"<chaine echappee>"])`. Chaque fragment est une chaine
 * JSON echappee ; concatenes dans l'ordre, ils reforment la charge utile. Le
 * corps HTML, lui, est assemble par le navigateur et ne contient ni les titres
 * ni les listes.
 */
function nextPayload(html) {
  if (!html) return "";
  var out = "";
  var re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    try {
      out += JSON.parse('"' + m[1] + '"');
    } catch (e) {
      // Un fragment illisible ne doit pas emporter les autres.
    }
  }
  return out;
}

/**
 * Extrait l'objet JSON equilibre qui entoure la position donnee.
 *
 * POURQUOI pas une expression reguliere : la charge utile n'est pas un document
 * JSON unique mais un flux ou les objets sont imbriques et voisinent avec du
 * texte. Compter les accolades est la seule facon fiable de decouper un objet
 * complet sans avaler le suivant.
 */
function objectAround(s, index) {
  var depth = 0;
  var start = -1;
  for (var i = index; i >= 0; i--) {
    var c = s.charAt(i);
    if (c === "}") depth++;
    else if (c === "{") {
      if (depth === 0) { start = i; break; }
      depth--;
    }
  }
  if (start < 0) return null;

  depth = 0;
  var inString = false;
  var escaped = false;
  for (var j = start; j < s.length; j++) {
    var ch = s.charAt(j);
    if (escaped) { escaped = false; continue; }
    if (ch === "\\") { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return s.substring(start, j + 1);
    }
  }
  return null;
}

/** Tous les objets de la charge utile qui portent la cle donnee. */
function objectsWithKey(payload, key) {
  var found = [];
  var seen = {};
  var re = new RegExp('"' + key + '"\\s*:', "g");
  var m;
  while ((m = re.exec(payload)) !== null) {
    var raw = objectAround(payload, m.index);
    if (!raw || seen[raw]) continue;
    seen[raw] = true;
    try {
      found.push(JSON.parse(raw));
    } catch (e) {
      // Objet tronque par un decoupage de fragment : on l'ignore.
    }
  }
  return found;
}

function splitGenres(genre) {
  if (!genre || typeof genre !== "string") return [];
  var out = [];
  var parts = genre.split(",");
  for (var i = 0; i < parts.length; i++) {
    var g = parts[i].trim();
    if (g) out.push(g);
  }
  return out;
}

function novelUrl(id) {
  return LIBRARY_URL + "/oeuvres/" + id;
}

function toNovel(work) {
  var genres = splitGenres(work.genre);
  if (work.tags && work.tags.length) {
    for (var i = 0; i < work.tags.length; i++) {
      var t = work.tags[i];
      if (typeof t === "string" && t && genres.indexOf(t) === -1) genres.push(t);
    }
  }
  return {
    title: work.title || work.id || "",
    url: novelUrl(work.id),
    cover: work.image || "",
    isMature: false,
    genres: genres,
  };
}

/**
 * Les œuvres du catalogue, lues depuis l’accueil officiel.
 *
 * Une oeuvre se reconnait a la cle `auteur` : c'est la seule presente sur les
 * fiches et absente du décor de la page.
 */
async function fetchCatalogue() {
  var html = await fetchv2(BASE_URL + "/", { headers: HEADERS });
  var payload = nextPayload(html);
  var works = objectsWithKey(payload, "auteur");
  var out = [];
  var seen = {};
  for (var i = 0; i < works.length; i++) {
    var w = works[i];
    if (!w || !w.id || !w.title) continue;
    if (seen[w.id]) continue;
    seen[w.id] = true;
    out.push(w);
  }
  if (!out.length) throw new Error("World Novel : le catalogue de The Novel Keepers n’a pas pu être lu.");
  return out;
}

/** Compare sans accents ni casse — le catalogue est en francais. */
function normalize(s) {
  if (!s) return "";
  var out = s.toLowerCase();
  var from = "àâäáãåçéèêëíìîïñóòôöõúùûüýÿ";
  var to = "aaaaaaceeeeiiiinooooouuuuyy";
  var res = "";
  for (var i = 0; i < out.length; i++) {
    var idx = from.indexOf(out.charAt(i));
    res += idx === -1 ? out.charAt(i) : to.charAt(idx);
  }
  return res;
}

// Texte nu d'un fragment : sert a MESURER, pas a afficher. On garde le HTML
// d'origine pour la lecture, et on ne compte que ce qui se lit vraiment.
function texteNu(fragment) {
  if (!fragment) return "";
  return fragment
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extrait les paragraphes d'un DOM rendu, ou rend une chaine vide.
 *
 * POURQUOI exiger PLUSIEURS paragraphes et pas seulement de la longueur : c'est
 * la lecon des extensions reparees le 2026-09-04. Prendre « le plus long texte
 * de la page » attrape le SYNOPSIS de l'oeuvre et le presente comme un
 * chapitre. Un texte faux affiche comme vrai est pire qu'un message d'attente.
 *
 * Un chapitre compte des dizaines de paragraphes ; un synopsis en compte un ou
 * deux, meme long. Le nombre de paragraphes discrimine la ou la longueur seule
 * echoue.
 */
function paragraphesDuDom(dom) {
  if (typeof dom !== "string" || !dom) return "";

  var blocs = dom.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) || [];
  var gardes = [];
  var longueur = 0;
  for (var i = 0; i < blocs.length; i++) {
    var texte = texteNu(blocs[i]);
    if (!texte) continue;
    gardes.push(blocs[i]);
    longueur += texte.length;
  }

  if (gardes.length < MIN_PARAGRAPHES_CHAPITRE) return "";
  if (longueur < MIN_TEXTE_CHAPITRE) return "";
  return gardes.join("\n");
}

function publicChapter(html) {
  var visible = String(html || "").replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, "");
  var text = texteNu(visible);
  if (/<title>\s*Just a moment|Performing security verification|Vérifiez que vous êtes humain/i.test(visible))
    throw new Error("World Novel : vérification demandée par The Novel Keepers.");

  var notice = /extrait en accès libre|connectez[ -]vous pour (?:lire|continuer|accéder)|se connecter pour lire/i;
  var marker = /<div\b[^>]*\bid=["']article-body["'][^>]*>/i.exec(visible);
  var content = "";
  if (marker) {
    var start = marker.index + marker[0].length;
    var tags = /<div\b[^>]*>|<\/div\s*>/gi;
    tags.lastIndex = start;
    var depth = 1, match;
    while ((match = tags.exec(visible)) !== null) {
      depth += match[0].charAt(1) === "/" ? -1 : 1;
      if (!depth) { content = visible.slice(start, match.index); break; }
    }
  } else {
    var legacy = visible.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
    if (legacy) content = legacy[1];
  }
  // The official reader also uses bare text separated by <br> pairs.
  var paragraphs = paragraphesDuDom(content);
  if (!paragraphs && marker && /<br\s*\/?\s*>/i.test(content)) {
    var lines = content.replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/gi, "").split(/<br\s*\/?\s*>/i);
    var body = lines.map(function(line){return line.replace(/<[^>]*>/g,"").trim();}).filter(Boolean);
    if (body.length >= 2 && body.join(" ").length >= 100) {
      paragraphs = body.map(function(line){return "<p>" + line + "</p>";}).join("\n");
    }
  }
  if (paragraphs && !notice.test(texteNu(content))) {
    return (notice.test(text) ? "<p><strong>Extrait en accès libre</strong></p>" : "") + paragraphs;
  }
  if (notice.test(text))
    throw new Error("World Novel : le site propose un extrait ou demande une connexion pour ce chapitre.");
  return "";
}

class DefaultExtension extends LNProvider {
  get id() { return "worldnovel"; }
  get name() { return "World Novel"; }
  get lang() { return "fr"; }
  get baseUrl() { return BASE_URL; }
  get iconUrl() { return BASE_URL + "/favicon.ico"; }
  get supportsLatest() { return true; }
  get isMature() { return false; }
  get hasCloudflare() { return true; }

  async popularNovels(page) {
    if (page > 1) return { list: [], hasNextPage: false };
    var works = await fetchCatalogue();
    // POURQUOI trier ici et ne pas lire /classement : la page de classement
    // est remplie depuis Firestore cote navigateur et arrive VIDE dans le
    // HTML servi (mesure du 2026-09-05 : 9 507 caracteres de donnees, zero
    // oeuvre). La note portee par chaque fiche donne le meme ordre sans
    // dependre d'un appel que l'extension ne peut pas faire.
    works.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
    var list = [];
    for (var i = 0; i < works.length; i++) list.push(toNovel(works[i]));
    return { list: list, hasNextPage: false };
  }

  async latestNovels(page) {
    if (page > 1) return { list: [], hasNextPage: false };
    var works = await fetchCatalogue();
    works.sort(function (a, b) { return (b.dateMaj || 0) - (a.dateMaj || 0); });
    var list = [];
    for (var i = 0; i < works.length; i++) list.push(toNovel(works[i]));
    return { list: list, hasNextPage: false };
  }

  async searchNovels(searchTerm, page) {
    if (page > 1) return { list: [], hasNextPage: false };
    // La recherche porte sur les œuvres du catalogue chargé.
    var works = await fetchCatalogue();
    var q = normalize(searchTerm || "");
    if (!q) {
      var all = [];
      for (var k = 0; k < works.length; k++) all.push(toNovel(works[k]));
      return { list: all, hasNextPage: false };
    }
    var list = [];
    for (var i = 0; i < works.length; i++) {
      var w = works[i];
      var haystack = normalize(
        [w.title, w.auteur, w.genre, (w.tags || []).join(" ")].join(" ")
      );
      if (haystack.indexOf(q) !== -1) list.push(toNovel(w));
    }
    return { list: list, hasNextPage: false };
  }

  async parseNovelAndChapters(url) {
    var fullUrl = networkUrl(url);
    var slug = fullUrl.replace(/^.*\/oeuvres\//, "").replace(/[/?#].*$/, "");

    var html = await fetchv2(fullUrl, { headers: HEADERS });
    var payload = nextPayload(html);

    var works = objectsWithKey(payload, "totalChapters");
    var meta = null;
    for (var i = 0; i < works.length; i++) {
      if (works[i] && works[i].id === slug) { meta = works[i]; break; }
    }
    if (!meta && works.length) meta = works[0];

    // Les chapitres vivent dans des volumes : chaque volume porte volumeId,
    // volumeDisplayName et sa liste. Un volume unique nomme "Chapitres" est le
    // cas courant, mais plusieurs tomes existent sur d'autres oeuvres — d'ou le
    // parcours de tous les volumes plutot que du premier.
    var volumes = objectsWithKey(payload, "volumeDisplayName");
    var chapters = [];
    var seen = {};
    for (var v = 0; v < volumes.length; v++) {
      var vol = volumes[v];
      if (!vol || !vol.chapters || !vol.chapters.length) continue;
      for (var c = 0; c < vol.chapters.length; c++) {
        var ch = vol.chapters[c];
        if (!ch || !ch.id) continue;
        var volId = ch.volumeId || vol.volumeId || "Chapitres";
        var chapUrl =
          LIBRARY_URL +
          "/lecture/" + slug +
          "/volumes/" + encodeURIComponent(volId) +
          "/chapitres/" + encodeURIComponent(ch.id);
        if (seen[chapUrl]) continue;
        seen[chapUrl] = true;
        var num = 0;
        var nm = String(ch.title || ch.id).match(/(\d+(?:\.\d+)?)/);
        if (nm) num = parseFloat(nm[1]);
        chapters.push({
          name: ch.title || ch.id,
          url: chapUrl,
          chapterNumber: num,
          releaseTime: ch.date || "",
        });
      }
    }
    // Le site liste du plus recent au plus ancien ; l'app attend l'ordre de
    // lecture.
    chapters.sort(function (a, b) { return a.chapterNumber - b.chapterNumber; });

    var genres = meta ? splitGenres(meta.genre) : [];
    if (meta && meta.tags) {
      for (var t = 0; t < meta.tags.length; t++) {
        var tag = meta.tags[t];
        if (typeof tag === "string" && tag && genres.indexOf(tag) === -1) {
          genres.push(tag);
        }
      }
    }

    return {
      title: meta ? meta.title || slug : slug,
      url: novelUrl(slug),
      cover: meta ? meta.image || "" : "",
      author: meta ? meta.auteur || "" : "",
      // POURQUOI accepter deux noms : l'accueil sert le synopsis sous `desc`,
      // la fiche sous `description`. Mesure du 2026-09-05 sur les deux pages.
      // N'en lire qu'un rendait une fiche sans synopsis sans que rien ne le
      // signale.
      description: meta ? meta.description || meta.desc || "" : "",
      // Le statut ne vit pas a la racine de la fiche mais dans son bloc `seo`.
      status: meta ? (meta.status || (meta.seo && meta.seo.status) || "") : "",
      genres: genres,
      isMature: false,
      chapters: chapters,
    };
  }

  async parseChapter(url) {
    var fullUrl = networkUrl(url);
    var html = await fetchv2(fullUrl, {headers: HEADERS});
    var article = publicChapter(html);
    if (article) return article;
    var rendered = await fetchRendered(fullUrl, {minVisibleText:600});
    article = publicChapter(rendered);
    if (!article) throw new Error("World Novel : texte du chapitre indisponible sur The Novel Keepers.");
    return article;
  }

  getFilterList() {
    return [];
  }
}
