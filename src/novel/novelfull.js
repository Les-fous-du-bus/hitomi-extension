/**
 * NovelFull -- Extension Hitomi Reader
 * Source : https://novelfull.com
 * Type : Scraping HTML
 * Langue : EN
 * Cloudflare : NON
 * Mature : OUI (genres Adult, Mature, Smut)
 * ContentType : LIGHT_NOVEL / WEB NOVEL
 *
 * Note : NovelFull is one of the largest English novel aggregators.
 * Same Bootstrap-based layout as AllNovel (truyen-title class).
 * Novel URLs: /{slug}.html, Chapter URLs: /{slug}/chapter-N.html
 * Cover images at /uploads/thumbs/{filename}.
 * Chapter content in div#chapter-content.chapter-c.
 * Handles multi-page chapter lists via ?page=N&per-page=50 on detail page.
 *
 * Architecture :
 *   - Populaire  : /most-popular?page=N
 *   - Latest     : /latest-release-novel?page=N
 *   - Recherche  : /search?keyword=query&page=N
 *   - Detail     : /{slug}.html (or /{slug}.html?page=N for more chapters)
 *   - Chapitres  : inclus dans la page detail (ul.list-chapter > li > a)
 *   - Contenu    : /{slug}/chapter-N.html (div#chapter-content.chapter-c)
 *
 * @author @khun -- Extension Strategist
 * @version 1.0.0
 */

var BASE_URL = "https://novelfull.com";

var GENRE_OPTIONS = [
  {
    "displayName": "Tous",
    "value": ""
  },
  {
    "displayName": "Horror",
    "value": "Horror"
  },
  {
    "displayName": "Action",
    "value": "Action"
  },
  {
    "displayName": "Adventure",
    "value": "Adventure"
  },
  {
    "displayName": "Fantasy",
    "value": "Fantasy"
  },
  {
    "displayName": "Romance",
    "value": "Romance"
  },
  {
    "displayName": "Drama",
    "value": "Drama"
  },
  {
    "displayName": "Comedy",
    "value": "Comedy"
  },
  {
    "displayName": "Mystery",
    "value": "Mystery"
  },
  {
    "displayName": "Psychological",
    "value": "Psychological"
  },
  {
    "displayName": "Sci-fi",
    "value": "Sci-fi"
  },
  {
    "displayName": "Supernatural",
    "value": "Supernatural"
  },
  {
    "displayName": "Slice of Life",
    "value": "Slice of Life"
  },
  {
    "displayName": "Historical",
    "value": "Historical"
  },
  {
    "displayName": "Martial Arts",
    "value": "Martial Arts"
  }
];

var HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64; rv:124.0) Gecko/20100101 Firefox/124.0",
  Referer: BASE_URL + "/",
  "Accept-Language": "en-US,en;q=0.9",
};

function absoluteUrl(href) {
  if (!href) return "";
  if (href.startsWith("http")) return href;
  if (href.startsWith("//")) return "https:" + href;
  if (href.startsWith("/")) return BASE_URL + href;
  return BASE_URL + "/" + href;
}

function extractImgSrc(html) {
  if (!html) return "";
  var dataSrc = html.match(/data-src=["']([^"']+)["']/i);
  if (dataSrc && !dataSrc[1].includes("data:image")) {
    var s = dataSrc[1];
    return s.startsWith("//") ? "https:" + s : s;
  }
  var src = html.match(/\bsrc=["']([^"']+)["']/i);
  if (src && !src[1].includes("data:image")) {
    var s = src[1];
    return s.startsWith("//") ? "https:" + s : s;
  }
  return "";
}

function stripHtml(html) {
  if (!html) return "";
  return html.replace(/<[^>]+>/g, "").trim();
}

function decodeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&hellip;/g, "...");
}

/**
 * Parse novel list from NovelFull pages.
 * Structure: div.row > div.col-xs-3 img.cover + div.col-xs-7 h3.truyen-title > a
 */
function parseList(html) {
    if (/\/cdn-cgi\/challenge-platform\/|cf-chl-|<title>\s*(?:just a moment|attention required)|^\s*error code:\s*(?:1015|1020)/i.test(html || "")) {
      throw new Error("NovelFull : acces bloque par Cloudflare ; ouvre la source pour verifier.");
    }

  var list = [];
  var seen = {};

  var titleRegex = /<h3\b[^>]*class=["'][^"']*\btruyen-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/gi;
  var m;
  while ((m = titleRegex.exec(html)) !== null) {
    var anchor = m[1].match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;
    var href = anchor[1].match(/\bhref=["']([^"']+)["']/i);
    if (!href) continue;
    var titleAttr = anchor[1].match(/\btitle=["']([^"']+)["']/i);
    var url = absoluteUrl(href[1]);
    var title = decodeHtml(titleAttr ? titleAttr[1] : stripHtml(anchor[2]));
    if (!title || !url || seen[url]) continue;
    seen[url] = true;

    // Find cover image before this title
    var cover = "";
    var preceding = html.substring(Math.max(0, m.index - 500), m.index);
    var imgMatch = preceding.match(/<img[^>]*src=["']([^"']+)["'][^>]*class="[^"]*cover[^"]*"/i);
    if (!imgMatch) {
      imgMatch = preceding.match(/<img[^>]*class="[^"]*cover[^"]*"[^>]*src=["']([^"']+)["']/i);
    }
    if (!imgMatch) {
      imgMatch = preceding.match(/<img[^>]*src=["']([^"']+)["'][^>]*/i);
    }
    if (imgMatch) {
      cover = absoluteUrl(imgMatch[1]);
    }

    list.push({ title: title, url: url, cover: cover });
  }

  var hasNextPage = /<a\b[^>]*\brel=["']next["']/i.test(html);
  var pagination = html.match(/<ul\b[^>]*class=["'][^"']*\bpagination\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
  if (pagination) {
    var nextItem = /<li\b([^>]*)>([\s\S]*?)<\/li>/gi;
    var nextMatch;
    while ((nextMatch = nextItem.exec(pagination[1])) !== null) {
      if (/\bnext\b/i.test(nextMatch[1]) && !/\bdisabled\b/i.test(nextMatch[1]) && /<a\b[^>]*href=["'][^"'#]+/i.test(nextMatch[2])) hasNextPage = true;
    }
  }

  return { list: list, hasNextPage: hasNextPage };
}

/**
 * Extract chapters from a page's HTML.
 * Returns array of chapter objects.
 */
function extractChapters(html) {
  var chapters = [];
  var chRegex =
    /<ul[^>]*class="[^"]*list-chapter[^"]*"[^>]*>([\s\S]*?)<\/ul>/gi;
  var ulMatch;
  while ((ulMatch = chRegex.exec(html)) !== null) {
    var liRegex =
      /<a\s+href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/gi;
    var lm;
    while ((lm = liRegex.exec(ulMatch[1])) !== null) {
      var chUrl = absoluteUrl(lm[1]);
      var chName = decodeHtml(lm[2]);

      var numMatch =
        chName.match(/chapter\s*([\d.]+)/i) || chName.match(/([\d.]+)/);
      var chapterNumber = numMatch
        ? parseFloat(numMatch[1])
        : chapters.length + 1;

      var isDupe = false;
      for (var d = 0; d < chapters.length; d++) {
        if (chapters[d].url === chUrl) {
          isDupe = true;
          break;
        }
      }
      if (!isDupe) {
        chapters.push({
          name: chName || "Chapter " + chapterNumber,
          url: chUrl,
          chapterNumber: chapterNumber,
        });
      }
    }
  }
  return chapters;
}

// The public reader's chapter selector includes the real slugs and interludes.
function parseChapterSelector(html, novelUrl) {
  var select = html.match(/<select\b[^>]*\bclass=["'][^"']*\bchapter_jump\b[^"']*["'][^>]*>([\s\S]*?)<\/select>/i);
  if (!select) return [];
  var workPath = novelUrl.replace(/^https:\/\/novelfull\.com/, "").split("?")[0].replace(/\.html$/, "") + "/";
  var option = /<option\b[^>]*\bvalue=["']([^"']+)["'][^>]*>([\s\S]*?)<\/option>/gi;
  var chapters = [], seen = new Set(), match;
  while ((match = option.exec(select[1])) !== null) {
    var path = decodeHtml(match[1]);
    if (path.indexOf(workPath) !== 0 || !/^\/[\w.-]+\/[\w.%~-]+\.html$/.test(path) || seen.has(path)) continue;
    var name = decodeHtml(stripHtml(match[2]));
    if (!name) continue;
    var number = name.match(/chapter\s*([\d.]+)/i) || name.match(/([\d.]+)/);
    chapters.push({name: name, url: BASE_URL + path, chapterNumber: number ? parseFloat(number[1]) : chapters.length + 1});
    seen.add(path);
  }
  // Bonus chapters can restart at 1. Hitomi sorts by chapterNumber, so in
  // this case use the selector order and keep the original numbers in name.
  if (chapters.some(function (ch, i) { return i > 0 && ch.chapterNumber <= chapters[i - 1].chapterNumber; })) {
    chapters.forEach(function (ch, i) { ch.chapterNumber = i + 1; });
  }
  return chapters;
}

class DefaultExtension extends LNProvider {
  get id() {
    return "novelfull";
  }
  get name() {
    return "NovelFull";
  }
  get lang() {
    return "en";
  }
  get baseUrl() {
    return BASE_URL;
  }
  get iconUrl() {
    return "https://novelfull.com/favicon.ico";
  }

  // -----------------------------------------------
  // CATALOGUE
  // -----------------------------------------------

  async popularNovels(page) {
    var url = BASE_URL + "/most-popular?page=" + page;
    var html = await fetchv2(url, { headers: HEADERS });
    return parseList(html);
  }

  getFilterList() {
    return [{ type: "SelectFilter", name: "Genre", default: 0, values: GENRE_OPTIONS }];
  }

  async searchNovels(searchTerm, page, filters) {
    var genreFilter = (filters || []).find(function (f) { return f.type === "SelectFilter" && f.name === "Genre"; });
    var selected = genreFilter && genreFilter.values && genreFilter.values[genreFilter.state || 0];
    var genre = genreFilter && (genreFilter.value || (selected && selected.value));
    if (genre) {
      if (!GENRE_OPTIONS.some(function (v) { return v.value === genre; })) throw new Error("NovelFull : genre invalide.");
      if ((searchTerm || "").trim()) throw new Error("NovelFull : recherche par titre et genre simultanés non disponible.");
      var genreUrl = BASE_URL + "/genre/" + encodeURIComponent(genre).replace(/%20/g, "+");
      if (page > 1) genreUrl += "?page=" + page;
      var genreHtml = await fetchv2(genreUrl, { headers: HEADERS });
      var result = parseList(genreHtml);
      // Le chemin officiel confirme ce genre uniquement ; les autres tags,
      // dont la nature sexuelle, ne sont pas fournis dans ces cartes.
      result.list.forEach(function (item) { item.genres = [genre]; item.matureType = "unknown"; });
      return result;
    }
    var url =
      BASE_URL +
      "/search?keyword=" +
      encodeURIComponent(searchTerm || "");
    if (page > 1) url += "&page=" + page;
    var html = await fetchv2(url, { headers: HEADERS });
    return parseList(html);
  }

  // -----------------------------------------------
  // DETAIL + CHAPTERS
  // -----------------------------------------------

  async parseNovelAndChapters(novelUrl) {
    var html = await fetchv2(novelUrl, { headers: HEADERS });

    // Title from h3.title
    var titleMatch = html.match(
      /<h3[^>]*class="title"[^>]*>([\s\S]*?)<\/h3>/i
    );
    var title = titleMatch ? decodeHtml(stripHtml(titleMatch[1])) : "Untitled";

    // Cover from .book > img
    var coverMatch = html.match(
      /<div[^>]*class="[^"]*book[^"]*"[^>]*>\s*<img[^>]+>/i
    );
    var cover = extractImgSrc(coverMatch ? coverMatch[0] : "");
    if (cover && cover.startsWith("/")) cover = BASE_URL + cover;

    // Author
    var authorMatch = html.match(
      /Author[\s\S]*?<\/h3>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i
    );
    var author = authorMatch ? stripHtml(authorMatch[1]) : "";

    // Status
    var status = "ongoing";
    var statusMatch = html.match(
      /Status[\s\S]*?<\/h3>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i
    );
    if (statusMatch) {
      var st = stripHtml(statusMatch[1]).toLowerCase();
      if (st.indexOf("complet") !== -1) status = "completed";
      else if (st.indexOf("hiatus") !== -1) status = "hiatus";
    }

    // Genres
    var genres = [];
    var genreSection = html.match(
      /Genre[\s\S]*?<\/h3>([\s\S]*?)<\/div>/i
    );
    if (genreSection) {
      var genreRegex = /<a[^>]*>([\s\S]*?)<\/a>/gi;
      var gm;
      while ((gm = genreRegex.exec(genreSection[1])) !== null) {
        var g = stripHtml(gm[1]);
        if (g && genres.indexOf(g) === -1) genres.push(g);
      }
    }

    // Description
    var descMatch = html.match(
      /<div[^>]*class="[^"]*desc-text[^"]*"[^>]*>([\s\S]*?)<\/div>/i
    );
    var description = descMatch ? stripHtml(descMatch[1]) : "";

    // Chapters from first page
    var chapters = extractChapters(html);

    // Load additional chapter pages if pagination exists
    // NovelFull paginates chapters on the detail page
    var lastPageMatch = html.match(
      /class="[^"]*last[^"]*"[^>]*>\s*<a[^>]*href=["']([^"']*\?page=(\d+)[^"']*)["']/i
    );
    if (lastPageMatch) {
      var totalPages = parseInt(lastPageMatch[2]);
      var novelId = html.match(/\bdata-novel-id=["'](\d+)["']/i);
      var hasSelector = /\bajaxChapterOptionUrl\s*=\s*["']\/ajax-chapter-option["']/.test(html);
      if (chapters.length && novelId && hasSelector && totalPages > 50) {
        var selector = await fetchv2(BASE_URL + "/ajax-chapter-option?novelId=" + novelId[1], { headers: HEADERS });
        var options = parseChapterSelector(selector, novelUrl);
        if (options.length) {
          var lastHtml = await fetchv2(novelUrl.split("?")[0] + "?page=" + totalPages + "&per-page=50", { headers: HEADERS });
          var last = extractChapters(lastHtml);
          var urls = new Set(options.map(function (ch) { return ch.url; }));
          var expected = (totalPages - 1) * chapters.length + last.length;
          if (last.length && options.length === expected && chapters.concat(last).every(function (ch) { return urls.has(ch.url); })) {
            chapters = options;
            totalPages = 1;
          }
        }
      }
      // A limit must never be mistaken for the complete chapter list.
      if (totalPages > 50) throw new Error("NovelFull : sommaire de plus de 50 pages indisponible en entier.");
      var maxPages = totalPages;
      for (var p = 2; p <= maxPages; p++) {
        try {
          // Build paginated URL
          var baseDetailUrl = novelUrl.split("?")[0];
          var pageUrl = baseDetailUrl + "?page=" + p + "&per-page=50";
          var pageHtml = await fetchv2(pageUrl, { headers: HEADERS });
          var pageChapters = extractChapters(pageHtml);
          if (!pageChapters.length) throw new Error("NovelFull : page du sommaire vide ou indisponible.");
          for (var c = 0; c < pageChapters.length; c++) {
            var isDupe = false;
            for (var d = 0; d < chapters.length; d++) {
              if (chapters[d].url === pageChapters[c].url) {
                isDupe = true;
                break;
              }
            }
            if (!isDupe) chapters.push(pageChapters[c]);
          }
        } catch (e) {
          throw e;
        }
      }
    }

    // Sort by chapter number
    chapters.sort(function (a, b) {
      return a.chapterNumber - b.chapterNumber;
    });

    return {
      title: title,
      url: novelUrl,
      cover: cover,
      author: author,
      description: description,
      status: status,
      genres: genres,
      chapters: chapters,
    };
  }

  // -----------------------------------------------
  // CHAPTER CONTENT
  // -----------------------------------------------

  async parseChapter(chapterUrl) {
    var html = await fetchv2(chapterUrl, { headers: HEADERS });

    // Content from div#chapter-content.chapter-c
    var startMarker = 'id="chapter-content"';
    var startIdx = html.indexOf(startMarker);
    if (startIdx === -1) {
      throw new Error("Contenu du chapitre indisponible sur la source.");
    }

    var gtIdx = html.indexOf(">", startIdx);
    if (gtIdx === -1) throw new Error("Contenu du chapitre indisponible sur la source.");

    var depth = 1;
    var pos = gtIdx + 1;
    var contentStart = pos;
    while (depth > 0 && pos < html.length) {
      var nextOpen = html.indexOf("<div", pos);
      var nextClose = html.indexOf("</div>", pos);
      if (nextClose === -1) break;
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth++;
        pos = nextOpen + 4;
      } else {
        depth--;
        if (depth === 0) {
          var content = html.substring(contentStart, nextClose);

          content = content.replace(/<script[\s\S]*?<\/script>/gi, "");
          content = content.replace(/<style[\s\S]*?<\/style>/gi, "");
          content = content.replace(/<iframe[\s\S]*?<\/iframe>/gi, "");
          content = content.replace(
            /<div[^>]*style="[^"]*overflow:\s*hidden[^"]*"[^>]*>[\s\S]*?<\/div>/gi,
            ""
          );
          content = content.replace(
            /<div[^>]*align="left"[^>]*>[\s\S]*?report chapter[\s\S]*?<\/div>/gi,
            ""
          );

          return content.trim();
        }
        pos = nextClose + 6;
      }
    }

    throw new Error("Contenu du chapitre indisponible sur la source.");
  }
}
