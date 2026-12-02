const MAIN_URL = "https://hdvnn.net";
const FALLBACK_BASE = "https://hdvnn.xyz";
const UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0 Mobile Safari/537.36";

let cachedBaseUrl = null;

function normText(s) {
  if (!s) return "";
  let out = String(s).toLowerCase().trim();
  try {
    out = out.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  } catch (e) {}
  return out.replace(/đ/g, "d").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function decodeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function unescapeEntities(s) {
  return String(s || "")
    .replace(/&quot;/g, "\"")
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function base64Decode(str) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let s = String(str || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
  while (s.length % 4 !== 0) s += "=";
  let out = "";
  for (let i = 0; i < s.length; i += 4) {
    const a = chars.indexOf(s.charAt(i));
    const b = chars.indexOf(s.charAt(i + 1));
    const c = chars.indexOf(s.charAt(i + 2));
    const d = chars.indexOf(s.charAt(i + 3));
    if (a < 0 || b < 0) break;
    const n = (a << 18) | (b << 12) | ((c >= 0 ? c : 0) << 6) | (d >= 0 ? d : 0);
    out += String.fromCharCode((n >> 16) & 255);
    if (s.charAt(i + 2) !== "=" && c >= 0) out += String.fromCharCode((n >> 8) & 255);
    if (s.charAt(i + 3) !== "=" && d >= 0) out += String.fromCharCode(n & 255);
  }
  return out;
}

function fixUrl(url, base) {
  if (!url) return "";
  const u = String(url).trim();
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("//")) return "https:" + u;
  return u.startsWith("/") ? base + u : base + "/" + u;
}

function getInjectedTmdbKey() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.TMDB_API_KEY) {
      return String(globalThis.TMDB_API_KEY).trim();
    }
  } catch (e) {}
  try {
    if (typeof TMDB_API_KEY !== "undefined" && TMDB_API_KEY) {
      return String(TMDB_API_KEY).trim();
    }
  } catch (e) {}
  return "";
}

async function fetchJsonSafe(url, headers) {
  try {
    const res = await fetch(url, { headers: headers || { "User-Agent": UA } });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function fetchTextSafe(url, headers) {
  try {
    const res = await fetch(url, { headers: headers || { "User-Agent": UA } });
    if (!res || !res.ok) return "";
    return await res.text();
  } catch (e) {
    return "";
  }
}

async function getBaseUrl() {
  if (cachedBaseUrl) return cachedBaseUrl;
  const html = await fetchTextSafe(MAIN_URL, { "User-Agent": UA });
  let resolved = FALLBACK_BASE;
  if (html) {
    const refreshMatch = html.match(/meta\s+http-equiv=["']refresh["'][^>]*content=["']\d+;(https?:\/\/[^"']+)["']/i);
    const linkMatch = html.match(/<a\s+href=["'](https?:\/\/[^"']+)\/?["'][^>]*>\s*https?:\/\//i);
    const picked = (refreshMatch && refreshMatch[1]) || (linkMatch && linkMatch[1]);
    if (picked && picked.startsWith("http")) {
      resolved = picked.replace(/\/+$/, "").toLowerCase();
    }
  }
  cachedBaseUrl = resolved;
  return resolved;
}

function parseTmdbHtml(html) {
  if (!html) return { title: "", year: null };
  const ogMatch = html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
  const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const rawTag = titleTagMatch ? decodeHtml(titleTagMatch[1]) : "";
  let title = ogMatch ? decodeHtml(ogMatch[1]) : rawTag;
  title = title.replace(/\s*[—\-|]\s*The Movie Database.*$/i, "").trim();
  const yearMatch = rawTag.match(/\((?:TV Series\s*)?(\d{4})/i) || title.match(/\((\d{4})\)/);
  const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
  title = title.replace(/\s*\((?:TV Series\s*)?\d{4}[^)]*\)\s*$/i, "").trim();
  return { title, year };
}

async function getMeta(tmdbId, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  const tmdbType = isTv ? "tv" : "movie";
  const stremioType = isTv ? "series" : "movie";
  const idStr = String(tmdbId || "").trim();
  if (!idStr) return null;

  const isImdb = idStr.startsWith("tt");
  const key = getInjectedTmdbKey();
  const plain = { "User-Agent": UA };

  if (key) {
    if (isImdb) {
      const [viF, enF] = await Promise.all([
        fetchJsonSafe(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=vi-VN`, plain),
        fetchJsonSafe(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=en-US`, plain)
      ]);
      const pick = o => {
        if (!o) return null;
        const a = isTv ? (o.tv_results || o.movie_results) : (o.movie_results || o.tv_results);
        return Array.isArray(a) && a.length ? a[0] : null;
      };
      const vi = pick(viF), en = pick(enF);
      const viTitle = vi ? (vi.title || vi.name || "") : "";
      const enTitle = en ? (en.title || en.name || "") : "";
      const origTitle = (en && (en.original_title || en.original_name)) || (vi && (vi.original_title || vi.original_name)) || "";
      if (viTitle || enTitle || origTitle) return { viTitle, enTitle, origTitle };
    } else {
      const [vi, en] = await Promise.all([
        fetchJsonSafe(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=vi-VN`, plain),
        fetchJsonSafe(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=en-US`, plain)
      ]);
      const viTitle = vi ? (vi.title || vi.name || "") : "";
      const enTitle = en ? (en.title || en.name || "") : "";
      const origTitle = (en && (en.original_title || en.original_name)) || (vi && (vi.original_title || vi.original_name)) || "";
      if (viTitle || enTitle || origTitle) return { viTitle, enTitle, origTitle };
    }
  }

  if (!isImdb) {
    const [viHtml, enHtml] = await Promise.all([
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=vi-VN`, plain),
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=en-US`, plain)
    ]);
    const vi = parseTmdbHtml(viHtml), en = parseTmdbHtml(enHtml);
    if (vi.title || en.title) return { viTitle: vi.title, enTitle: en.title, origTitle: en.title || vi.title };
  }

  const fbUrl = isImdb
    ? `https://v3-cinemeta.strem.io/meta/${stremioType}/${encodeURIComponent(idStr)}.json`
    : `https://94c8cb9f702d-tmdb-addon.baby-beamup.club/meta/${stremioType}/tmdb:${encodeURIComponent(idStr)}.json`;
  const fb = await fetchJsonSafe(fbUrl, plain);
  if (fb && fb.meta && fb.meta.name) {
    return { viTitle: "", enTitle: fb.meta.name, origTitle: fb.meta.name };
  }
  return null;
}

function parseSearchCards(html, base) {
  const cards = [];
  const seen = {};
  const parts = html.split(/<div[^>]*class=["'][^"']*movie-item[^"']*["'][^>]*>/i);
  for (let i = 1; i < parts.length; i++) {
    const block = parts[i].slice(0, 2200);
    const hrefMatch = block.match(/<a[^>]*href=["']([^"']+)["'][^>]*>/i);
    if (!hrefMatch) continue;
    const link = fixUrl(hrefMatch[1], base);
    if (!link || seen[link]) continue;

    const nameMatch = block.match(/<div[^>]*class=["'][^"']*name-movie[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const titleAttr = block.match(/<a[^>]*title=["']([^"']+)["']/i);
    const title = decodeHtml(nameMatch ? nameMatch[1] : (titleAttr ? titleAttr[1] : ""));
    if (!title) continue;

    const epMatch = block.match(/<div[^>]*class=["'][^"']*episode-latest[^"']*["'][^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i);
    const epText = epMatch ? decodeHtml(epMatch[1]) : "";
    const isMovie = /ph[uú]t/i.test(epText);

    seen[link] = true;
    cards.push({ title, link, isMovie });
  }
  return cards;
}

function scoreCard(card, meta, isTv, season) {
  let score = 0;
  const cTitle = normText(card.title);
  const targets = [meta.viTitle, meta.enTitle, meta.origTitle].map(normText).filter(Boolean);

  for (const t of targets) {
    if (cTitle === t) score += 100;
    else if (cTitle.includes(t) || (cTitle && t.includes(cTitle))) score += 45;
  }
  if (isTv && season > 1) {
    const sRegex = new RegExp(`(phan|season|mua|s)\\s*0?${season}\\b`, "i");
    if (sRegex.test(cTitle)) score += 35;
  }
  if (!isTv && card.isMovie) score += 15;
  if (isTv && !card.isMovie) score += 15;
  return score;
}

async function resolveVk(vkUrl) {
  const oidM = vkUrl.match(/[?&]oid=(-?\d+)/);
  const idM = vkUrl.match(/[?&]id=(\d+)/);
  if (!oidM || !idM) return [];
  const extUrl = `https://vk.com/video_ext.php?oid=${oidM[1]}&id=${idM[1]}`;
  const html = await fetchTextSafe(extUrl, { "User-Agent": UA, "Referer": "https://vk.com/" });
  if (!html) return [];

  const out = [];
  const qualities = [["mp4_1080", "1080p"], ["mp4_720", "720p"], ["mp4_480", "480p"], ["mp4_360", "360p"], ["mp4_240", "240p"]];
  for (const [k, q] of qualities) {
    const m = html.match(new RegExp(`"${k}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`));
    if (m && m[1]) {
      const u = m[1].replace(/\\\//g, "/");
      if (u.startsWith("http")) {
        out.push({
          name: "HDVNN",
          title: `VK ${q}`,
          url: u,
          quality: q,
          headers: { "Referer": "https://vk.com/", "User-Agent": UA }
        });
      }
    }
  }
  const hlsM = html.match(/"hls"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (hlsM && hlsM[1]) {
    const hls = hlsM[1].replace(/\\\//g, "/");
    if (hls.startsWith("http")) {
      out.push({
        name: "HDVNN",
        title: "VK HLS",
        url: hls,
        quality: "Auto",
        headers: { "Referer": "https://vk.com/", "User-Agent": UA }
      });
    }
  }
  return out;
}

async function resolveOkRu(okUrl) {
  const html = await fetchTextSafe(okUrl, { "User-Agent": UA, "Referer": "https://ok.ru/" });
  if (!html) return [];
  const m = html.match(/data-options="([^"]+)"/);
  if (!m || !m[1]) return [];
  try {
    const opts = JSON.parse(unescapeEntities(m[1]));
    const rawMeta = opts && opts.flashvars && opts.flashvars.metadata;
    const meta = typeof rawMeta === "string" ? JSON.parse(rawMeta) : rawMeta;
    if (!meta) return [];

    const out = [];
    const hls = meta.ondemandHls || (meta.movie && (meta.movie.hlsManifestUrl || meta.movie.ondemandHls));
    if (hls && String(hls).startsWith("http")) {
      out.push({
        name: "HDVNN",
        title: "OK.ru HLS",
        url: hls,
        quality: "Auto",
        headers: { "Referer": "https://ok.ru/", "User-Agent": UA }
      });
    }
    if (!out.length && Array.isArray(meta.videos)) {
      const qMap = { fullhd: "1080p", quadhd: "1080p", ultra: "1080p", hd: "720p", sd: "480p", low: "360p" };
      for (const v of meta.videos) {
        if (v && v.url && String(v.url).startsWith("http")) {
          const q = qMap[String(v.name || "").toLowerCase()] || "Auto";
          out.push({
            name: "HDVNN",
            title: `OK.ru ${q}`,
            url: v.url,
            quality: q,
            headers: { "Referer": "https://ok.ru/", "User-Agent": UA }
          });
        }
      }
    }
    return out;
  } catch (e) {
    return [];
  }
}

async function resolveGooglePhotoEmbeds(embedUrl, referer) {
  const html = await fetchTextSafe(embedUrl, { "User-Agent": UA, "Referer": referer });
  if (!html) return [];
  const matches = html.match(/aHR0cHM6Ly9saDMuZ29vZ2xldXNlcmNvbnRlbnQuY29t[A-Za-z0-9+/=_-]*/g);
  if (!matches) return [];

  const seen = {};
  const out = [];
  for (const b of matches) {
    const decoded = base64Decode(b).trim();
    if (!decoded.startsWith("http") || seen[decoded]) continue;
    seen[decoded] = true;
    let q = "Auto";
    if (decoded.endsWith("=m22")) q = "1080p";
    else if (decoded.endsWith("=m37")) q = "720p";
    else if (decoded.endsWith("=m18")) q = "360p";
    out.push({
      name: "HDVNN",
      title: `Google Photos ${q}`,
      url: decoded,
      quality: q,
      headers: { "User-Agent": UA }
    });
  }
  return out;
}

async function extractFromPlayerUrls(urls, referer) {
  const streams = [];
  const seen = {};

  for (const u of urls) {
    if (!u || seen[u]) continue;
    seen[u] = true;
    const low = u.toLowerCase();

    if (/playhydrax|abyssplayer|abysscdn|short\.ink|short\.icu/.test(low)) continue;

    if (/\.(m3u8|mp4)(\?|$)/i.test(u)) {
      streams.push({
        name: "HDVNN",
        title: "Direct Stream",
        url: u,
        quality: "Auto",
        headers: { "Referer": referer, "User-Agent": UA }
      });
    } else if (/vk\.com|vkvideo\.ru|vk\.me/.test(low)) {
      const vk = await resolveVk(u);
      for (const s of vk) streams.push(s);
    } else if (/ok\.ru|odnoklassniki/.test(low)) {
      const ok = await resolveOkRu(u);
      for (const s of ok) streams.push(s);
    } else {
      const gp = await resolveGooglePhotoEmbeds(u, referer);
      for (const s of gp) streams.push(s);
    }
  }
  return streams;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const [meta, base] = await Promise.all([getMeta(tmdbId, mediaType), getBaseUrl()]);
    if (!meta) return [];

    const hdrs = { "User-Agent": UA, "Referer": base + "/" };
    const queries = [];
    for (const q of [meta.viTitle, meta.enTitle, meta.origTitle]) {
      if (q && queries.indexOf(q) === -1) queries.push(q);
    }

    const cards = [];
    const seen = {};
    for (const q of queries) {
      const html = await fetchTextSafe(`${base}/tim-kiem/${encodeURIComponent(q)}.html`, hdrs);
      for (const c of parseSearchCards(html, base)) {
        if (!seen[c.link]) {
          seen[c.link] = true;
          cards.push(c);
        }
      }
      if (cards.length >= 10) break;
    }

    if (!cards.length) return [];

    cards.sort((a, b) => scoreCard(b, meta, isTv, season) - scoreCard(a, meta, isTv, season));
    const best = cards[0];
    if (scoreCard(best, meta, isTv, season) < 35) return [];

    const detailHtml = await fetchTextSafe(best.link, hdrs);
    if (!detailHtml) return [];

    const targetEp = parseInt(episode, 10) || 1;
    let watchUrl = best.link;

    const epLinks = [];
    const aRegex = /<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let am;
    while ((am = aRegex.exec(detailHtml)) !== null) {
      const href = fixUrl(am[1], base);
      const label = decodeHtml(am[2]);
      if (/xem-phim|tap-\d+|full/i.test(href) || /^tập\s*\d+|^full$/i.test(label)) {
        const nm = label.match(/\d+/) || href.match(/tap-(\d+)/i);
        epLinks.push({ url: href, label, num: nm ? parseInt(nm[1] || nm[0], 10) : 1 });
      }
    }

    if (epLinks.length) {
      const picked = !isTv
        ? (epLinks.find(e => /full/i.test(e.label)) || epLinks[0])
        : epLinks.find(e => e.num === targetEp);
      if (picked) watchUrl = picked.url;
    }

    const watchHtml = watchUrl === best.link ? detailHtml : await fetchTextSafe(watchUrl, { "User-Agent": UA, "Referer": best.link });
    if (!watchHtml) return [];

    const candidates = [];
    const iframeRe = /<iframe[^>]*src=["']([^"']+)["']/gi;
    let im;
    while ((im = iframeRe.exec(watchHtml)) !== null) {
      candidates.push(fixUrl(im[1], base));
    }

    const directUrls = watchHtml.match(/https?:\/\/[^"'\\\s<>]+(?:\.m3u8|\.mp4|vk\.com\/video_ext[^"'\\\s<>]*|ok\.ru\/videoembed[^"'\\\s<>]*)/gi);
    if (directUrls) {
      for (const u of directUrls) candidates.push(u.replace(/\\\//g, "/"));
    }

    return await extractFromPlayerUrls(candidates, watchUrl);
  } catch (err) {
    console.error("[HDVNN]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}