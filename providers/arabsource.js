/**
 * ArabSource - Nuvio JS Provider (scaffold)
 *
 * NOTE (important, honest): "ArabSource" is not a clearly identifiable public
 * streaming site with a stable, documented structure (searches mostly surface
 * unrelated results, and common domains park/redirect). This provider is a
 * CONFIGURABLE scraper scaffold so you can point it at the exact ArabSource
 * domain you mean and adjust selectors/paths without rewriting everything.
 *
 * It follows the same Nuvio provider contract as the Arabic-Nuvio repo:
 *   - getStreams(tmdbId, mediaType, season, episode) -> Array of stream objects
 *   - onSettings() -> settings schema
 *
 * Configure in Nuvio -> Plugins -> Provider settings:
 *   - domain: the real ArabSource base URL (e.g. https://example.com)
 *   - searchPath: search path template, {q} = encoded query (default: /?s={q})
 *   - cookie: optional cookie header if the site needs it
 *
 * What it does:
 *   1. Resolves TMDB/IMDB id to Arabic/English titles via TMDB.
 *   2. Searches the configured domain for the title.
 *   3. Opens the best-matching item page and extracts direct video URLs
 *      (mp4/m3u8) from <source>, <video>, iframes, or raw links in HTML.
 *   4. Returns Nuvio stream objects.
 *
 * You WILL likely need to tweak searchPath / the link regexes for the specific
 * site you target. The code is deliberately small and commented for that.
 */

var DEFAULT_DOMAIN = "https://arabseed.show"; // <-- CHANGE to your real ArabSource domain
var PROVIDER_NAME = "ArabSource";
var DEFAULT_TMDB_API_KEY = "8265bd1679663a7ea12ac168da84d2e8";
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function getSettings() {
  var s = (typeof globalThis !== "undefined" && globalThis.SCRAPER_SETTINGS) ? globalThis.SCRAPER_SETTINGS : {};
  return s || {};
}
function getDomain() {
  var s = getSettings();
  var d = (s.domain && String(s.domain).trim()) ? String(s.domain).trim() : DEFAULT_DOMAIN;
  return d.replace(/\/+$/, "");
}
function getSearchPath() {
  var s = getSettings();
  var p = (s.searchPath && String(s.searchPath).trim()) ? String(s.searchPath).trim() : "/?s={q}";
  return p;
}
function getCookie() { var s = getSettings(); return (s.cookie && String(s.cookie).trim()) ? String(s.cookie).trim() : ""; }

function encodeHeaderUrl(url) {
  var s = String(url || ""); if (!s) return s; var out = "";
  for (var i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) <= 0x7F) { out += s.charAt(i); continue; }
    var run = ""; while (i < s.length && s.charCodeAt(i) > 0x7F) { run += s.charAt(i); i++; } i--; out += encodeURIComponent(run).toUpperCase();
  }
  return out;
}
function safeHeaders(extra) {
  var headers = Object.assign({}, extra || {});
  for (var k in headers) { if (Object.prototype.hasOwnProperty.call(headers, k) && typeof headers[k] === "string" && headers[k].indexOf("http") !== -1) headers[k] = encodeHeaderUrl(headers[k]); }
  return headers;
}
function fetchWithTimeout(url, options, timeoutMs) {
  var ms = timeoutMs || 8000;
  return Promise.race([fetch(url, options), new Promise(function (_, rej) { setTimeout(function () { rej(new Error("Timeout")); }, ms); })]);
}
async function safeTextFetch(url, options) {
  try {
    var opts = options || {};
    var cookie = getCookie();
    var headers = safeHeaders(Object.assign({ "User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8", "Accept-Language": "ar,en;q=0.8" }, cookie ? { "Cookie": cookie } : {}, opts.headers || {}));
    var res = await fetchWithTimeout(url, { method: opts.method || "GET", headers: headers, body: opts.body }, opts.timeoutMs || 8000);
    if (!res) return null;
    var text = await res.text();
    return { text: text, url: res.url || url, status: res.status };
  } catch (e) { return null; }
}
async function safeJsonFetch(url) {
  try { var res = await fetchWithTimeout(url, { headers: safeHeaders({ "User-Agent": USER_AGENT, "Accept": "application/json" }) }, 8000); if (!res || !res.ok) return null; return await res.json(); } catch (e) { return null; }
}

function stripTags(html) { return String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#\d+;/g, " ").replace(/\s+/g, " ").trim(); }
function decodeEntities(s) { return String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"); }
function normalizeTitle(s) {
  return String(s || "").toLowerCase().replace(/[\u064B-\u065F\u0670]/g, "").replace(/[إأآا]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه")
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ").replace(/\s+/g, " ").trim();
}
function titleScore(hay, query) {
  var h = normalizeTitle(hay), q = normalizeTitle(query); if (!q) return 0;
  if (h.indexOf(q) !== -1) return 100 + q.length;
  var words = q.split(" ").filter(function (w) { return w.length > 1; }); var score = 0;
  for (var i = 0; i < words.length; i++) if (h.indexOf(words[i]) !== -1) score += 10; return score;
}

async function resolveTargetInfo(tmdbId, mediaType) {
  var tmdbKey = (typeof globalThis !== "undefined" && globalThis.TMDB_API_KEY) ? globalThis.TMDB_API_KEY : DEFAULT_TMDB_API_KEY;
  var cleanId = String(tmdbId || "").replace(/^(?:tmdb:|movie:|series:|tv:)/i, "").split(":")[0].trim();
  var type = (String(mediaType || "movie").toLowerCase() === "movie") ? "movie" : "tv";
  var tmdbNum = null;
  if (/^tt\d+$/i.test(cleanId)) {
    var findData = await safeJsonFetch("https://api.themoviedb.org/3/find/" + cleanId.toLowerCase() + "?api_key=" + tmdbKey + "&external_source=imdb_id");
    if (findData) { var list = (type === "movie") ? (findData.movie_results || []) : (findData.tv_results || []); if (!list.length) list = (type === "movie") ? (findData.tv_results || []) : (findData.movie_results || []); if (list.length) tmdbNum = String(list[0].id); }
  } else if (/^\d+$/.test(cleanId)) { tmdbNum = cleanId; }
  if (!tmdbNum) return { titles: [], year: null, type: type };
  var details = await safeJsonFetch("https://api.themoviedb.org/3/" + type + "/" + tmdbNum + "?api_key=" + tmdbKey + "&append_to_response=translations");
  if (!details) return { titles: [], year: null, type: type };
  var titles = []; function add(t) { t = String(t || "").trim(); if (t && titles.indexOf(t) === -1) titles.push(t); }
  add(details.title || details.name); add(details.original_title || details.original_name);
  if (details.translations && details.translations.translations) { for (var i = 0; i < details.translations.translations.length; i++) { var tr = details.translations.translations[i]; if (tr && (tr.iso_639_1 === "ar" || tr.iso_639_1 === "en") && tr.data) add(tr.data.title || tr.data.name); } }
  var rawDate = details.release_date || details.first_air_date || ""; var ym = String(rawDate).match(/^(\d{4})/);
  return { titles: titles, year: ym ? ym[1] : null, type: type };
}

function absolutize(href, base) {
  if (!href) return null;
  href = decodeEntities(String(href).trim());
  if (href.indexOf("//") === 0) return "https:" + href;
  if (href.indexOf("http") === 0) return href;
  if (href.indexOf("/") === 0) return base.replace(/\/+$/, "") + href;
  return base.replace(/\/+$/, "") + "/" + href.replace(/^\/+/, "");
}

function extractSearchResults(html, baseUrl, query) {
  var results = [];
  // Generic WordPress/Arabic CMS patterns: post links with titles
  var patterns = [
    /<a[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']{3,})["'][^>]*>/gi,
    /<h[23][^>]*>\s*<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    /class=["'][^"']*(?:post|entry|movie|film|series|item)[^"']*["'][\s\S]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  ];
  var seen = {};
  for (var p = 0; p < patterns.length; p++) {
    var re = patterns[p]; var m;
    while ((m = re.exec(html)) !== null) {
      var href = absolutize(m[1], baseUrl);
      var title = decodeEntities(stripTags(m[2]));
      if (!href || !title || title.length < 2) continue;
      if (seen[href]) continue;
      // skip obvious non-content links
      if (/\/(category|tag|genre|year|search|page|wp-login|feed)\//i.test(href)) continue;
      seen[href] = true;
      var sc = titleScore(title + " " + href, query);
      if (sc > 0) results.push({ url: href, title: title, score: sc });
    }
  }
  results.sort(function (a, b) { return b.score - a.score; });
  return results;
}

function extractVideoStreams(html, pageUrl, baseUrl) {
  var streams = [];
  var seen = {};
  function add(url, q, label) {
    if (!url) return;
    url = decodeEntities(String(url).trim()).replace(/\\\//g, "/");
    if (url.indexOf("http") !== 0) url = absolutize(url, baseUrl);
    if (!url || seen[url]) return;
    if (!/\.(mp4|m3u8|mpd)(\?|#|$)/i.test(url) && !/googlevideo|stream|master\.m3u8/i.test(url)) return;
    seen[url] = true;
    var isHls = /\.m3u8(\?|#|$)/i.test(url);
    streams.push({
      name: PROVIDER_NAME + " - " + (q || "auto"),
      title: (label || "ArabSource") + " • " + (q || "auto") + (isHls ? " (HLS)" : " (MP4)"),
      url: url,
      quality: q || "auto",
      language: "ar",
      provider: "arabsource",
      type: isHls ? "hls" : "mp4",
      headers: safeHeaders({ "User-Agent": USER_AGENT, "Referer": pageUrl }),
      subtitles: []
    });
  }

  // <source src="...">
  var srcRe = /<(?:source|video)[^>]+(?:src|data-src)=["']([^"']+)["'][^>]*>/gi; var m;
  while ((m = srcRe.exec(html)) !== null) {
    var tag = m[0]; var qM = tag.match(/(?:size|res|label)=["']?(\d{3,4})p?/i) || m[1].match(/(\d{3,4})p/i);
    add(m[1], qM ? (qM[1] + "p") : "auto", "Direct");
  }
  // raw file links in scripts/HTML
  var rawRe = /["'](https?:\/\/[^"'\s]+?\.(?:mp4|m3u8)(?:\?[^"'\s]*)?)["']/gi;
  while ((m = rawRe.exec(html)) !== null) { var q2 = m[1].match(/(\d{3,4})p/i); add(m[1], q2 ? (q2[1] + "p") : "auto", "Direct"); }
  // iframe embeds (return as embed note - Nuvio may or may not handle)
  var iframeRe = /<iframe[^>]+src=["']([^"']+)["'][^>]*>/gi;
  while ((m = iframeRe.exec(html)) !== null) {
    var iu = absolutize(m[1], baseUrl);
    if (iu && !/facebook|twitter|google|ads/i.test(iu) && !seen[iu]) {
      // don't add as playable directly unless it's a known direct file; keep as last-resort external
      // (most Nuvio builds won't play arbitrary embeds, so we skip to avoid junk)
    }
  }
  return streams;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    var domain = getDomain();
    var idParts = String(tmdbId || "").split(":");
    if (idParts.length >= 3) {
      if (season == null && /^\d+$/.test(idParts[1])) season = parseInt(idParts[1], 10);
      if (episode == null && /^\d+$/.test(idParts[2])) episode = parseInt(idParts[2], 10);
      tmdbId = idParts[0];
    }
    var type = (String(mediaType || "movie").toLowerCase() === "movie") ? "movie" : "tv";
    var info = await resolveTargetInfo(tmdbId, type);
    var titles = info.titles && info.titles.length ? info.titles : [String(tmdbId)];

    var allResults = [];
    for (var t = 0; t < Math.min(titles.length, 3); t++) {
      var q = String(titles[t]).replace(/[:\-–]/g, " ").replace(/\s+/g, " ").trim();
      if (!q) continue;
      var searchPath = getSearchPath().replace("{q}", encodeURIComponent(q));
      var searchUrl = absolutize(searchPath, domain);
      var sRes = await safeTextFetch(searchUrl, { timeoutMs: 10000 });
      if (!sRes || !sRes.text) continue;
      var found = extractSearchResults(sRes.text, domain, q);
      for (var f = 0; f < found.length; f++) allResults.push(found[f]);
      if (allResults.length >= 5) break;
    }

    // de-dup by url, keep best scored
    var seenUrl = {}; var uniq = [];
    allResults.sort(function (a, b) { return b.score - a.score; });
    for (var i = 0; i < allResults.length; i++) { if (seenUrl[allResults[i].url]) continue; seenUrl[allResults[i].url] = true; uniq.push(allResults[i]); }

    var streams = [];
    for (var j = 0; j < Math.min(uniq.length, 3); j++) {
      var pageUrl = uniq[j].url;
      // for TV, try to find an episode link on the series page
      var pageRes = await safeTextFetch(pageUrl, { timeoutMs: 10000, headers: { Referer: domain + "/" } });
      if (!pageRes || !pageRes.text) continue;
      var targetPageHtml = pageRes.text;
      var targetPageUrl = pageRes.url || pageUrl;

      if (type === "tv" && (season != null || episode != null)) {
        var targetEp = episode != null ? parseInt(episode, 10) : 1;
        var epRe = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi; var em; var bestEp = null;
        while ((em = epRe.exec(pageRes.text)) !== null) {
          var eHref = absolutize(em[1], domain); var eText = stripTags(em[2]);
          if (!eHref) continue;
          var numM = eText.match(/(?:الحلقة|حلقة|Episode|Ep)\s*[:\-]?\s*(\d+)/i) || eHref.match(/[-\/](?:episode|ep|e)[-\/]?(\d+)/i);
          if (numM && parseInt(numM[1], 10) === targetEp) { bestEp = eHref; break; }
        }
        if (bestEp) {
          var epRes = await safeTextFetch(bestEp, { timeoutMs: 10000, headers: { Referer: targetPageUrl } });
          if (epRes && epRes.text) { targetPageHtml = epRes.text; targetPageUrl = epRes.url || bestEp; }
        }
      }

      var foundStreams = extractVideoStreams(targetPageHtml, targetPageUrl, domain);
      for (var sIdx = 0; sIdx < foundStreams.length; sIdx++) streams.push(foundStreams[sIdx]);
      if (streams.length >= 5) break;
    }

    // de-dup streams by url
    var seenS = {}; var out = [];
    for (var k = 0; k < streams.length; k++) { if (seenS[streams[k].url]) continue; seenS[streams[k].url] = true; out.push(streams[k]); }
    return out;
  } catch (err) {
    console.error("[ArabSource] getStreams error: " + (err && err.message ? err.message : String(err)));
    return [];
  }
}

function onSettings() {
  return [
    { type: "header", label: "ArabSource Settings (configurable)" },
    { type: "text", key: "domain", label: "Base URL (change to real ArabSource domain)", placeholder: DEFAULT_DOMAIN, defaultValue: DEFAULT_DOMAIN },
    { type: "text", key: "searchPath", label: "Search path ({q} = query)", placeholder: "/?s={q}", defaultValue: "/?s={q}" },
    { type: "text", key: "cookie", label: "Cookie (optional)", placeholder: "only if the site requires login", defaultValue: "" },
    { type: "note", label: "This is a generic scraper scaffold. Set the real domain/search path for the ArabSource site you use. It extracts direct mp4/m3u8 links from item pages." }
  ];
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams: getStreams, onSettings: onSettings }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; globalThis.onSettings = onSettings; }
