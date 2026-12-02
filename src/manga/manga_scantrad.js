/**
 * Manga-Scantrad — Extension Hitomi Reader
 * Source : https://manga-scantrad.io
 * Methode : HTML scraping (regex) — Madara WordPress theme
 * Langue : fr
 * Cloudflare : OUI (JS challenge)
 * Mature : false
 *
 * @author @khun — Extension Strategist
 * @version 1.0.0
 */

var BASE_URL = "https://manga-scantrad.io";

function stripTags(str) {
  if (!str) return "";
  return str.replace(/<[^>]*>/g, "");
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

class DefaultExtension extends MProvider {
  get name() { return "MangaScantrad"; }
  get lang() { return "fr"; }
  get baseUrl() { return BASE_URL; }
  get supportsLatest() { return true; }
  get isMature() { return false; }

  async getPopular(page) {
    try {
      var url = BASE_URL + "/manga/" + (page > 1 ? "page/" + page + "/" : "") + "?m_orderby=trending";
      var res = await fetchv2(url, {});
      return this._parseMadaraList(res);
    } catch (e) {
      throw e;
    }
  }

  async getLatestUpdates(page) {
    try {
      var url = BASE_URL + "/manga/" + (page > 1 ? "page/" + page + "/" : "") + "?m_orderby=latest";
      var res = await fetchv2(url, {});
      return this._parseMadaraList(res);
    } catch (e) {
      throw e;
    }
  }

  async search(query, page, filters) {
    try {
      var url = BASE_URL + "/page/" + page + "/?s=" + encodeURIComponent(query) + "&post_type=wp-manga";
      var res = await fetchv2(url, {});
      return this._parseMadaraList(res);
    } catch (e) {
      throw e;
    }
  }

  async getMangaDetail(url) {
    try {
      var fullUrl = url.startsWith("http") ? url : BASE_URL + url;
      var res = await fetchv2(fullUrl, {});

      var titleMatch = res.match(/<h1[^>]*class="[^"]*post-title[^"]*"[^>]*>(.*?)<\/h1>/s) ||
                        res.match(/<div class="post-title"[^>]*>[^]*?<h1[^>]*>(.*?)<\/h1>/s) ||
                        res.match(/<h1[^>]*>(.*?)<\/h1>/s);
      var title = titleMatch ? stripTags(titleMatch[1]).trim() : "Unknown";

      var coverMatch = res.match(/<div class="summary_image"[^>]*>[^]*?<img[^>]*(?:data-src|src)="([^"]+)"/s);
      var imageUrl = coverMatch ? coverMatch[1] : "";
      if (!imageUrl) {
        var coverAlt = res.match(/<div class="summary_image"[^>]*>[^]*?<img[^>]*data-lazy-src="([^"]+)"/s);
        if (coverAlt) imageUrl = coverAlt[1];
      }

      var descMatch = res.match(/<div class="summary__content"[^>]*>(.*?)<\/div>/s);
      var description = descMatch ? stripTags(descMatch[1]).trim() : "";

      var genres = [];
      var genreMatch = res.match(/<div class="genres-content"[^>]*>(.*?)<\/div>/s) ||
                       res.match(/Genre[^<]*<\/h5>[^]*?<div class="summary-content"[^>]*>(.*?)<\/div>/s);
      if (genreMatch) {
        var genreLinks = genreMatch[1].match(/<a[^>]*>(.*?)<\/a>/gs);
        if (genreLinks) {
          for (var i = 0; i < genreLinks.length; i++) {
            var g = stripTags(genreLinks[i]).trim();
            if (g) genres.push(g);
          }
        }
      }

      var authors = [];
      var authorMatch = res.match(/Author[^<]*<\/h5>[^]*?<div class="summary-content"[^>]*>(.*?)<\/div>/s) ||
                        res.match(/Auteur[^<]*<\/h5>[^]*?<div class="summary-content"[^>]*>(.*?)<\/div>/s);
      if (authorMatch) {
        var authorText = stripTags(authorMatch[1]).trim();
        if (authorText && authorText !== "Updating") authors.push(authorText);
      }

      var status = "unknown";
      var statusMatch = res.match(/Status[^<]*<\/h5>[^]*?<div class="summary-content"[^>]*>(.*?)<\/div>/s) ||
                        res.match(/Statut[^<]*<\/h5>[^]*?<div class="summary-content"[^>]*>(.*?)<\/div>/s);
      if (statusMatch) {
        var st = stripTags(statusMatch[1]).trim().toLowerCase();
        if (st.indexOf("ongoing") !== -1 || st.indexOf("en cours") !== -1) status = "ongoing";
        else if (st.indexOf("completed") !== -1 || st.indexOf("termin") !== -1) status = "completed";
        else if (st.indexOf("hiatus") !== -1 || st.indexOf("pause") !== -1) status = "hiatus";
        else if (st.indexOf("cancel") !== -1 || st.indexOf("abandon") !== -1) status = "abandoned";
      }

      return {
        title: decodeHtml(title),
        url: url,
        imageUrl: imageUrl,
        description: decodeHtml(description),
        status: status,
        genres: genres,
        authors: authors,
        isMature: false,
      };
    } catch (e) {
      return { title: "Error", url: url, imageUrl: "", description: "", status: "unknown", genres: [], authors: [], isMature: false };
    }
  }

  async getChapterList(url) {
    try {
      var fullUrl = url.startsWith("http") ? url : BASE_URL + url;
      var res = await fetchv2(fullUrl, {});

      var chapterHtml = res;
      var rowPattern = /<li\b[^>]*\sclass="[^"]*\bwp-manga-chapter\b[^"]*"[^>]*>[\s\S]*?<\/li>/gi;
      var chapterMatches = chapterHtml.match(rowPattern);
      if (!chapterMatches) {
        var trailingUrl = fullUrl.endsWith("/") ? fullUrl : fullUrl + "/";
        chapterHtml = await fetchv2(trailingUrl + "ajax/chapters/", {
          method: "POST",
          headers: {Referer: fullUrl, "X-Requested-With": "XMLHttpRequest"}
        });
        chapterMatches = chapterHtml.match(rowPattern);
      }

      var chapters = [];
      if (!chapterMatches) return [];

      var total = chapterMatches.length;
      for (var i = 0; i < chapterMatches.length; i++) {
        var ch = chapterMatches[i];

        var linkMatch = ch.match(/<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/s);
        if (!linkMatch) continue;

        var chapUrl = linkMatch[1];
        var chapTitle = stripTags(linkMatch[2]).trim();

        var dateMatch = ch.match(/class="chapter-release-date"[^>]*>[^]*?<i[^>]*>(.*?)<\/i>/s) ||
                        ch.match(/class="chapter-release-date"[^>]*>(.*?)<\/span>/s);
        var dateUpload = Date.now();
        if (dateMatch) {
          var dateText = stripTags(dateMatch[1]).trim();
          var parsed = this._parseMadaraDate(dateText);
          if (parsed) dateUpload = parsed;
        }

        var chapNum = total - i;
        var numMatch = chapTitle.match(/(?:chapitre|chapter|ch\.)\s*(\d+(?:[.,]\d+)?)/i) || chapTitle.match(/(\d+(?:[.,]\d+)?)/);
        if (numMatch) chapNum = parseFloat(numMatch[1].replace(",", "."));

        chapters.push({
          title: chapTitle || "Chapitre " + chapNum,
          url: chapUrl,
          number: chapNum,
          dateUpload: dateUpload,
        });
      }

      chapters.reverse();
      return chapters;
    } catch (e) {
      throw e;
    }
  }

  async getPageList(url) {
    try {
      var fullUrl = url.startsWith("http") ? url : BASE_URL + url;
      var res = await fetchv2(fullUrl, {});

      var pages = [], seen = new Set();
      var tags = res.match(/<img\b[^>]*>/gi) || [];
      var marked = tags.filter(function(tag) { return /\sclass=["'][^"']*\bwp-manga-chapter-img\b/i.test(tag); });
      if (!marked.length) {
        var breaks = res.match(/<div\b[^>]*class=["'][^"']*\bpage-break\b[^"']*["'][^>]*>\s*(?:<p[^>]*>\s*)?<img\b[^>]*>/gi) || [];
        marked = breaks.map(function(block) { return block.slice(block.toLowerCase().indexOf("<img")); });
      }
      if (!marked.length) {
        var reading = res.match(/<div\b[^>]*class=["'][^"']*\breading-content\b[^"']*["'][^>]*>/i);
        if (reading) {
          var depth = 1;
          var elements = /<div\b[^>]*>|<\/div\s*>|<img\b[^>]*>/gi;
          elements.lastIndex = reading.index + reading[0].length;
          var element;
          while (depth && (element = elements.exec(res))) {
            if (/^<img/i.test(element[0])) marked.push(element[0]);
            else depth += /^<\//.test(element[0]) ? -1 : 1;
          }
        }
      }
      for (var tag of marked) {
        var urlMatch = tag.match(/\sdata-(?:lazy-)?src\s*=\s*["']\s*((?:https?:\/\/|\/)[^"']+)["']/i) ||
                       tag.match(/\ssrc\s*=\s*["']\s*((?:https?:\/\/|\/)[^"']+)["']/i);
        if (!urlMatch) continue;
        var image = decodeHtml(urlMatch[1].trim());
        if (image.startsWith("//")) image = "https:" + image;
        else if (image.startsWith("/")) image = BASE_URL + image;
        if (seen.has(image)) continue;
        seen.add(image);
        pages.push({index: pages.length, imageUrl: image, headers: {Referer: BASE_URL}});
      }
      return pages;
    } catch (e) {
      throw e;
    }
  }

  getFilterList() {
    return [
      {
        type: "SelectFilter",
        name: "Tri",
        values: [
          { displayName: "Tendance", value: "trending" },
          { displayName: "Derniere MAJ", value: "latest" },
          { displayName: "A-Z", value: "alphabet" },
          { displayName: "Note", value: "rating" },
          { displayName: "Nouveau", value: "new-manga" },
        ],
        default: 0,
      },
    ];
  }

  _parseMadaraList(html) {
    var list = [];

    var itemMatches = html.split(/<div\b[^>]*\sclass=["'][^"']*\b(?:page-item-detail|c-tabs-item__content)\b[^"']*["'][^>]*>/gi).slice(1);

    if (itemMatches) {
      for (var i = 0; i < itemMatches.length; i++) {
        var item = itemMatches[i];

        var nameMatch = item.match(/<(?:h3|h4|h5)[^>]*class="[^"]*post-title[^"]*"[^>]*>[^]*?<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/s) ||
                        item.match(/class="[^"]*\bpost-title\b[^"]*"[^>]*>[^]*?<a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/s);
        if (!nameMatch) continue;

        var mangaUrl = nameMatch[1];
        var title = stripTags(nameMatch[2]).trim();

        var imgMatch = item.match(/<img[^>]*(?:data-src|data-lazy-src|src)\s*=\s*"([^"]+)"/);
        var imageUrl = imgMatch ? imgMatch[1] : "";

        if (title) {
          list.push({
            title: decodeHtml(title),
            url: mangaUrl,
            imageUrl: imageUrl,
            isMature: false,
          });
        }
      }
    }

    // fetchv2 retourne aussi le HTML des reponses 403 : un interstitiel
    // n'est pas un catalogue vide et doit etre explique a l'utilisateur.
    if (!list.length && /\/cdn-cgi\/challenge-platform\/|cf-chl-|<title>\s*(?:just a moment|attention required)/i.test(html || '')) {
      throw new Error("MangaScantrad : acces bloque par la verification du site ; ouvre la source dans le navigateur et reessaie.");
    }
    var hasNextPage = list.length >= 10;
    return { list: list, hasNextPage: hasNextPage };
  }

  _parseMadaraDate(dateText) {
    try {
      if (!dateText) return null;
      dateText = dateText.trim().toLowerCase();

      var numMatch = dateText.match(/(\d+)/);
      if (!numMatch) return null;
      var num = parseInt(numMatch[1]);
      var now = Date.now();

      if (/second|seconde/.test(dateText)) return now - num * 1000;
      if (/minute|min/.test(dateText)) return now - num * 60000;
      if (/hour|heure/.test(dateText)) return now - num * 3600000;
      if (/day|jour/.test(dateText)) return now - num * 86400000;
      if (/week|semaine/.test(dateText)) return now - num * 604800000;
      if (/month|mois/.test(dateText)) return now - num * 2592000000;
      if (/year|an/.test(dateText)) return now - num * 31536000000;

      var d = new Date(dateText);
      if (!isNaN(d.getTime())) return d.getTime();

      // Short French month format: "1 jan 2024" or "1 janv. 2024"
      var frMonths = {
        "jan": 0, "fev": 1, "mar": 2, "avr": 3,
        "mai": 4, "juin": 5, "juil": 6, "aou": 7,
        "sep": 8, "oct": 9, "nov": 10, "dec": 11,
        "janvier": 0, "fevrier": 1, "mars": 2, "avril": 3,
        "juillet": 6, "aout": 7, "septembre": 8, "octobre": 9,
        "novembre": 10, "decembre": 11
      };
      var frMatch = dateText.match(/(\d+)\s+(\w+)\.?\s+(\d{4})/);
      if (frMatch) {
        var key = frMatch[2].replace(/\.$/, "");
        var month = frMonths[key];
        if (month !== undefined) {
          return new Date(parseInt(frMatch[3]), month, parseInt(frMatch[1])).getTime();
        }
      }

      return null;
    } catch (e) {
      return null;
    }
  }
}
