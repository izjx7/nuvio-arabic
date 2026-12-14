/**
 * ArabP2P - Nuvio JS Provider (scaffold)
 *
 * IMPORTANT:
 * - ArabP2P is a PRIVATE torrent tracker (login required). It does NOT expose a public
 *   streaming API. This provider is a working scaffold that you must configure with
 *   your own account session cookie and (optionally) a reachable domain.
 * - This provider returns magnet links / torrent links as "streams" only when it can
 *   extract them from ArabP2P pages. Playback depends on whether your Nuvio build/player
 *   supports magnet/torrent handling (many do not). For direct HTTP playback you would
 *   need a separate debrid/torrent-to-http resolver (not included).
 *
 * Settings (Nuvio -> Plugins -> Provider settings):
 *   - domain: base URL, e.g. https://arabp2p.net
 *   - cookie: your logged-in Cookie header value from the browser (uid=...; pass=...)
 *
 * How to get cookie:
 *   1) Log in to ArabP2P in your browser.
 *   2) Open DevTools -> Network -> reload page -> click a request to arabp2p.net
 *   3) Copy the full "Cookie" request header value and paste into settings.
 */

var DEFAULT_DOMAIN = "https://www.arabp2p.net";
var PROVIDER_NAME = "ArabP2P";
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

function getCookie() {
  var s = getSettings();
  var direct = (s.cookie && String(s.cookie).trim()) ? normalizeCookie(String(s.cookie).trim()) : "";
  if (direct) return direct;
  // Convenience: allow separate uid/pass fields (xbtit-style trackers)
  var uid = (s.uid && String(s.uid).trim()) ? String(s.uid).trim() : "";
  var pass = (s.pass && String(s.pass).trim()) ? String(s.pass).trim() : "";
  if (uid && pass) return "uid=" + uid + "; pass=" + pass;
  return "";
}

function normalizeCookie(cookie) {
  var c = String(cookie || "").trim();
  if (!c) return "";
  // Accept common copy-paste variants: "uid_:"/"pass_:" labels, newlines, missing semicolons
  c = c.replace(/\r?\n/g, "; ").replace(/\s*;\s*/g, "; ").replace(/;{2,}/g, "; ").trim();
  // normalize uid_/pass_ key names to uid/pass (some UIs show them with underscore)
  c = c.replace(/(^|;\s*)uid_\s*=\s*/ig, "$1uid=");
  c = c.replace(/(^|;\s*)pass_\s*=\s*/ig, "$1pass=");
  return c;
}

function hasAuthCookie(cookie) {
  var c = normalizeCookie(cookie);
  if (!c) return false;
  // xbtit-style trackers usually use uid+pass; also accept SMF/xbtit session cookies
  return /(^|;\s*)(uid|pass|xbtit_sid|SMFCookie\w+|PHPSESSID|session)=/i.test(c);
}

function encodeHeaderUrl(url) {
  var s = String(url || "");
  if (!s) return s;
  var out = "";
  for (var i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) <= 0x7F) { out += s.charAt(i); continue; }
    var run = "";
    while (i < s.length && s.charCodeAt(i) > 0x7F) { run += s.charAt(i); i++; }
    i--;
    out += encodeURIComponent(run).toUpperCase();
  }
  return out;
}

function safeHeaders(extra) {
  var headers = Object.assign({}, extra || {});
  for (var k in headers) {
    if (Object.prototype.hasOwnProperty.call(headers, k) && typeof headers[k] === "string" && headers[k].indexOf("http") !== -1) {
      headers[k] = encodeHeaderUrl(headers[k]);
    }
  }
  return headers;
}

function fetchWithTimeout(url, options, timeoutMs) {
  var ms = timeoutMs || 8000;
  return Promise.race([
    fetch(url, options),
    new Promise(function (_, reject) { setTimeout(function () { reject(new Error("Timeout")); }, ms); })
  ]);
}

async function safeTextFetch(url, options) {
  try {
    var opts = options || {};
    var cookie = normalizeCookie(getCookie());
    var headers = safeHeaders(Object.assign({
      "User-Agent": USER_AGENT,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ar,en;q=0.8",
      "Referer": getDomain() + "/"
    }, cookie ? { "Cookie": cookie } : {}, opts.headers || {}));
    var res = await fetchWithTimeout(url, { method: opts.method || "GET", headers: headers, body: opts.body }, opts.timeoutMs || 8000);
    if (!res) return null;
    var text = await res.text();
    return { text: text, url: res.url || url, status: res.status, ok: !!res.ok };
  } catch (e) {
    return null;
  }
}

async function safeJsonFetch(url) {
  try {
    var cookie = getCookie();
    var res = await fetchWithTimeout(url, {
      method: "GET",
      headers: safeHeaders({ "User-Agent": USER_AGENT, "Accept": "application/json", "Cookie": cookie || "" })
    }, 8000);
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) { return null; }
}

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); });
}

function normalizeTitle(s) {
  return String(s || "").toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "") // Arabic diacritics
    .replace(/[إأآا]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه")
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ")
    .replace(/\s+/g, " ").trim();
}

function titleScore(hay, query) {
  var h = normalizeTitle(hay);
  var q = normalizeTitle(query);
  if (!q) return 0;
  if (h.indexOf(q) !== -1) return 100 + q.length;
  var words = q.split(" ").filter(function (w) { return w.length > 1; });
  var score = 0;
  for (var i = 0; i < words.length; i++) if (h.indexOf(words[i]) !== -1) score += 10;
  return score;
}

async function resolveTargetInfo(tmdbId, mediaType) {
  var tmdbKey = (typeof globalThis !== "undefined" && globalThis.TMDB_API_KEY) ? globalThis.TMDB_API_KEY : "8265bd1679663a7ea12ac168da84d2e8";
  var cleanId = String(tmdbId || "").replace(/^(?:tmdb:|movie:|series:|tv:)/i, "").split(":")[0].trim();
  var type = (String(mediaType || "movie").toLowerCase() === "movie") ? "movie" : "tv";
  var imdbId = null;
  var tmdbNum = null;

  if (/^tt\d+$/i.test(cleanId)) {
    imdbId = cleanId.toLowerCase();
    var findData = await safeJsonFetch("https://api.themoviedb.org/3/find/" + imdbId + "?api_key=" + tmdbKey + "&external_source=imdb_id");
    if (findData) {
      var list = (type === "movie") ? (findData.movie_results || []) : (findData.tv_results || []);
      if (!list.length) list = (type === "movie") ? (findData.tv_results || []) : (findData.movie_results || []);
      if (list.length) { tmdbNum = String(list[0].id); type = (type === "movie" && findData.movie_results && findData.movie_results.length) ? "movie" : type; }
    }
  } else if (/^\d+$/.test(cleanId)) {
    tmdbNum = cleanId;
  }
  if (!tmdbNum) return { titles: [], year: null, type: type, imdbId: imdbId };

  var details = await safeJsonFetch("https://api.themoviedb.org/3/" + type + "/" + tmdbNum + "?api_key=" + tmdbKey + "&append_to_response=external_ids,translations");
  if (!details) return { titles: [], year: null, type: type, imdbId: imdbId };

  var titles = [];
  function add(t) { t = String(t || "").trim(); if (t && titles.indexOf(t) === -1) titles.push(t); }
  add(details.title || details.name);
  add(details.original_title || details.original_name);
  if (details.translations && details.translations.translations) {
    for (var i = 0; i < details.translations.translations.length; i++) {
      var tr = details.translations.translations[i];
      if (tr && (tr.iso_639_1 === "ar" || tr.iso_639_1 === "en") && tr.data) add(tr.data.title || tr.data.name);
    }
  }
  var rawDate = details.release_date || details.first_air_date || "";
  var ym = String(rawDate).match(/^(\d{4})/);
  if (!imdbId && details.external_ids && details.external_ids.imdb_id) imdbId = String(details.external_ids.imdb_id).toLowerCase();
  return { titles: titles, year: ym ? ym[1] : null, type: type, imdbId: imdbId, tmdbId: tmdbNum };
}

function extractTorrentRows(html, baseUrl) {
  // xbtit-style trackers: table.lista rows with details link + download/magnet
  var rows = [];
  var rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  var m;
  while ((m = rowRegex.exec(html)) !== null) {
    var row = m[1];
    // details link (common patterns)
    var det = row.match(/href=["']([^"']*index\.php\?page=torrent-details[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!det) det = row.match(/href=["']([^"']*\/torrent\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!det) continue;
    var detailsUrl = det[1];
    if (detailsUrl.indexOf("http") !== 0) detailsUrl = baseUrl + "/" + detailsUrl.replace(/^\/+/, "");
    var name = decodeEntities(stripTags(det[2]));
    if (!name || name.length < 2) continue;

    var magnet = null;
    var magM = row.match(/href=["'](magnet:\?[^"']+)["']/i);
    if (magM) magnet = decodeEntities(magM[1]);

    var download = null;
    var dlM = row.match(/href=["']([^"']*(?:download|download\.php)[^"']*)["']/i);
    if (dlM) {
      download = dlM[1];
      if (download.indexOf("http") !== 0) download = baseUrl + "/" + download.replace(/^\/+/, "");
      download = decodeEntities(download);
    }

    var sizeM = row.match(/>(\d+(?:[\.,]\d+)?\s*(?:TB|GB|MB|KB|MiB|GiB))</i);
    var seedM = row.match(/class=["'][^"']*(?:seed|green)[^"']*["'][^>]*>\s*(\d+)\s*</i) || row.match(/>(\d+)<\/td>\s*<td[^>]*>\s*\d+\s*<\/td>/i);
    var qualityM = name.match(/\b(2160p|1080p|720p|480p|4k)\b/i);

    rows.push({
      name: name,
      detailsUrl: detailsUrl,
      magnet: magnet,
      download: download,
      size: sizeM ? sizeM[1] : null,
      seeds: seedM ? parseInt(seedM[1], 10) : null,
      quality: qualityM ? (qualityM[1].toLowerCase() === "4k" ? "2160p" : qualityM[1].toLowerCase()) : "unknown"
    });
  }
  return rows;
}

async function searchTorrents(domain, query) {
  // xbtit common search endpoint
  var url = domain + "/index.php?page=torrents&search=" + encodeURIComponent(query) + "&active=0";
  var res = await safeTextFetch(url, { timeoutMs: 10000 });
  if (!res || !res.text) return { rows: [], blocked: false, status: 0 };
  var text = res.text;
  // detect login wall
  var blocked = /name=["']uid["']|type=["']password["']|تسجيل الدخول|login/i.test(text) && !/logout|تسجيل الخروج/i.test(text);
  return { rows: extractTorrentRows(text, domain), blocked: blocked, status: res.status };
}

async function resolveMagnetFromDetails(detailsUrl, domain) {
  var res = await safeTextFetch(detailsUrl, { timeoutMs: 10000, headers: { Referer: domain + "/" } });
  if (!res || !res.text) return { magnet: null, download: null };
  var magM = res.text.match(/href=["'](magnet:\?[^"']+)["']/i);
  var magnet = magM ? decodeEntities(magM[1]) : null;
  var dlM = res.text.match(/href=["']([^"']*(?:download\.php\?id=\d+[^"']*|download[^"']*id=\d+)[^"']*)["']/i);
  var download = null;
  if (dlM) {
    download = dlM[1];
    if (download.indexOf("http") !== 0) download = domain + "/" + download.replace(/^\/+/, "");
    download = decodeEntities(download);
  }
  return { magnet: magnet, download: download };
}

function buildStream(row, magnetOrDownload, isMagnet) {
  var q = row.quality || "unknown";
  var sizePart = row.size ? " | " + row.size : "";
  var seedPart = (row.seeds != null) ? " | S:" + row.seeds : "";
  return {
    name: PROVIDER_NAME + " - " + q,
    title: row.name + sizePart + seedPart + (isMagnet ? " (magnet)" : " (torrent)"),
    url: magnetOrDownload,
    quality: q,
    language: "ar",
    provider: "arabp2p",
    type: isMagnet ? "magnet" : "torrent",
    headers: safeHeaders({ "User-Agent": USER_AGENT, "Referer": getDomain() + "/" }),
    subtitles: []
  };
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    var domain = getDomain();
    var cookie = getCookie();
    if (!hasAuthCookie(cookie)) {
      console.error("[ArabP2P] Missing/invalid cookie. Set your ArabP2P session cookie in provider settings.");
      return [];
    }

    var idParts = String(tmdbId || "").split(":");
    if (idParts.length >= 3) {
      if (season == null && /^\d+$/.test(idParts[1])) season = parseInt(idParts[1], 10);
      if (episode == null && /^\d+$/.test(idParts[2])) episode = parseInt(idParts[2], 10);
      tmdbId = idParts[0];
    }
    var type = (String(mediaType || "movie").toLowerCase() === "movie") ? "movie" : "tv";
    var info = await resolveTargetInfo(tmdbId, type);
    var titles = info.titles && info.titles.length ? info.titles : [String(tmdbId)];

    // Try a few title variants (prefer Arabic/original, then English)
    var queries = [];
    for (var t = 0; t < Math.min(titles.length, 4); t++) {
      var q = String(titles[t]).replace(/[:\-–]/g, " ").replace(/\s+/g, " ").trim();
      if (!q) continue;
      if (type === "tv" && season != null && episode != null) {
        var se = "S" + String(season).padStart(2, "0") + "E" + String(episode).padStart(2, "0");
        if (queries.indexOf(q + " " + se) === -1) queries.push(q + " " + se);
      }
      if (queries.indexOf(q) === -1) queries.push(q);
      if (info.year && queries.indexOf(q + " " + info.year) === -1) queries.push(q + " " + info.year);
    }

    var bestRows = [];
    var sawLoginWall = false;
    for (var qi = 0; qi < Math.min(queries.length, 4); qi++) {
      var sr = await searchTorrents(domain, queries[qi]);
      if (sr.blocked) { sawLoginWall = true; continue; }
      var rows = sr.rows || [];
      // score & keep relevant
      var scored = [];
      for (var r = 0; r < rows.length; r++) {
        var sc = titleScore(rows[r].name, queries[qi]);
        // year/type hints
        if (info.year && rows[r].name.indexOf(String(info.year)) !== -1) sc += 15;
        if (type === "tv" && season != null && episode != null) {
          var seTag = "s" + String(season).padStart(2, "0") + "e" + String(episode).padStart(2, "0");
          var seTag2 = String(season) + "x" + String(episode).padStart(2, "0");
          var nm = rows[r].name.toLowerCase();
          if (nm.indexOf(seTag) !== -1 || nm.indexOf(seTag2) !== -1) sc += 40;
        }
        if (sc > 0) scored.push({ row: rows[r], score: sc });
      }
      scored.sort(function (a, b) { return b.score - a.score; });
      for (var k = 0; k < Math.min(scored.length, 10); k++) bestRows.push(scored[k].row);
      if (bestRows.length >= 5) break;
    }

    if (sawLoginWall && bestRows.length === 0) {
      console.error("[ArabP2P] Login wall detected. Your cookie is missing/expired or the domain is wrong.");
      return [];
    }

    // de-dup by detailsUrl/name
    var seen = {};
    var uniq = [];
    for (var u = 0; u < bestRows.length; u++) {
      var key = bestRows[u].detailsUrl || bestRows[u].name;
      if (seen[key]) continue; seen[key] = true; uniq.push(bestRows[u]);
    }

    var streams = [];
    for (var i = 0; i < Math.min(uniq.length, 8); i++) {
      var row = uniq[i];
      var magnet = row.magnet;
      var download = row.download;
      if (!magnet && !download) {
        var extra = await resolveMagnetFromDetails(row.detailsUrl, domain);
        magnet = extra.magnet; download = extra.download;
      }
      if (magnet) streams.push(buildStream(row, magnet, true));
      else if (download) streams.push(buildStream(row, download, false));
    }

    return streams;
  } catch (err) {
    console.error("[ArabP2P] getStreams error: " + (err && err.message ? err.message : String(err)));
    return [];
  }
}

function onSettings() {
  return [
    { type: "header", label: "ArabP2P Settings (Private Tracker)" },
    { type: "text", key: "domain", label: "Base URL", placeholder: DEFAULT_DOMAIN, defaultValue: DEFAULT_DOMAIN },
    { type: "text", key: "cookie", label: "Session Cookie (full Cookie header)", placeholder: "uid=...; pass=...; xbtit_sid=...; SMFCookie216=...", defaultValue: "" },
    { type: "text", key: "uid", label: "uid (alternative to cookie)", placeholder: "e.g. 12345", defaultValue: "" },
    { type: "text", key: "pass", label: "pass hash (alternative to cookie)", placeholder: "md5 pass hash from cookie", defaultValue: "" },
    { type: "note", label: "Requires a logged-in ArabP2P account. Use the FULL browser Cookie (must include uid, pass, and often xbtit_sid / SMFCookie216). Returns magnet/torrent links; playback depends on your player/debrid support." }
  ];
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams: getStreams, onSettings: onSettings };
}
if (typeof globalThis !== "undefined") {
  globalThis.getStreams = getStreams;
  globalThis.onSettings = onSettings;
}
