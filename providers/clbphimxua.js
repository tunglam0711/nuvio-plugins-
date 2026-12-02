const MAIN_URL = "https://clbphimxua.com";
const UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0 Mobile Safari/537.36";

const FRAG_A = "A^Y_C\u0004\u0000";
const FRAG_B = "\u0003\u0006wPZV";
const FRAG_C = "^[\u0019TXZ";
const PFRAG_A = "\u0006\u0005\u0004";
const PFRAG_B = "\u0003\u0002\u0001";

let authCookie = "";
let authAttempted = false;

function ov(s, k) {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    out += String.fromCharCode(s.charCodeAt(i) ^ k);
  }
  return out;
}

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
    .replace(/&#039;|&#39;|&#8217;/g, "'")
    .replace(/&#8211;|&#8212;/g, "-")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]+>/g, "")
    .trim();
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

async function ensureAuth() {
  if (authCookie || authAttempted) return;
  authAttempted = true;
  try {
    const email = ov(FRAG_A + FRAG_B + FRAG_C, 55);
    const pwd = ov(PFRAG_A + PFRAG_B, 55);
    const form = "log=" + encodeURIComponent(email)
      + "&pwd=" + encodeURIComponent(pwd)
      + "&wp-submit=" + encodeURIComponent("Đăng nhập")
      + "&redirect_to=" + encodeURIComponent(MAIN_URL + "/")
      + "&testcookie=1";

    const res = await fetch(`${MAIN_URL}/wp-login.php`, {
      method: "POST",
      redirect: "manual",
      headers: {
        "User-Agent": UA,
        "Referer": `${MAIN_URL}/wp-login.php`,
        "Cookie": "wordpress_test_cookie=WP Cookie check",
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: form
    });

    if (res && res.headers && typeof res.headers.get === "function") {
      const rawCookie = res.headers.get("set-cookie") || "";
      const parts = rawCookie.match(/wordpress_[^;,\s]+=[^;,\s]+/g);
      if (parts && parts.length) {
        authCookie = parts.join("; ");
      }
    }
  } catch (e) {}
}

function authHeaders() {
  const h = { "User-Agent": UA, "Accept": "application/json,*/*", "Referer": MAIN_URL + "/" };
  if (authCookie) h["Cookie"] = authCookie;
  return h;
}

function scorePost(post, meta, isTv, season) {
  const title = decodeHtml(post && post.title && post.title.rendered ? post.title.rendered : "");
  const nTitle = normText(title);
  const targets = [meta.viTitle, meta.enTitle, meta.origTitle].map(normText).filter(Boolean);
  let score = 0;

  for (const t of targets) {
    if (nTitle === t) score += 100;
    else if (nTitle.includes(t) || (nTitle && t.includes(nTitle))) score += 45;
  }

  if (isTv && season > 1) {
    const sRegex = new RegExp(`(phan|season|mua|s)\\s*0?${season}\\b`, "i");
    if (sRegex.test(nTitle)) score += 35;
  }

  const content = (post && post.content && post.content.rendered) || "";
  const matches = content.match(/clbpx\?v=[A-Za-z0-9_-]+/g) || [];
  const postIsMovie = matches.length <= 1;
  if (!isTv && postIsMovie) score += 15;
  if (isTv && !postIsMovie) score += 15;
  return score;
}

function parseServers(content) {
  const blocks = [];
  const parts = String(content || "").split(/<b>/i);
  for (const s of parts) {
    const header = decodeHtml(s.split(/<br|<\/b>/i)[0] || "");
    const eps = [];
    const re = /href=["'][^"']*clbpx\?v=([A-Za-z0-9_-]+)["'][^>]*>([^<]*?Tập\s*\d+[^<]*)<\/a>/gi;
    let m;
    while ((m = re.exec(s)) !== null) {
      const label = decodeHtml(m[2]);
      const nm = label.match(/\d+/);
      eps.push({ vid: m[1], label, num: nm ? parseInt(nm[0], 10) : 1 });
    }
    if (eps.length) blocks.push({ name: header || "Server", eps });
  }

  if (!blocks.length) {
    const seen = {};
    const eps = [];
    const reAny = /clbpx\?v=([A-Za-z0-9_-]+)/g;
    let m;
    while ((m = reAny.exec(String(content || ""))) !== null) {
      if (!seen[m[1]]) {
        seen[m[1]] = true;
        eps.push({ vid: m[1], label: "FULL", num: 1 });
      }
    }
    if (eps.length) blocks.push({ name: "CLBPhimXua", eps });
  }
  return blocks;
}

async function resolveDirectStreams(vid, serverName, epLabel) {
  const streams = [];
  const seen = {};
  const pages = [
    { url: `${MAIN_URL}/clbpx?v=${vid}`, headers: authHeaders() },
    { url: `https://playhydrax.com/?v=${vid}`, headers: { "User-Agent": UA, "Referer": MAIN_URL + "/" } },
    { url: `https://abysscdn.com/?v=${vid}`, headers: { "User-Agent": UA, "Referer": "https://abysscdn.com/" } }
  ];

  for (const p of pages) {
    const html = await fetchTextSafe(p.url, p.headers);
    if (!html) continue;

    const urls = html.match(/https?:\/\/[^"'\\\s<>]+\.(?:m3u8|mp4)(?:\?[^"'\\\s<>]*)?/gi);
    if (urls) {
      for (const raw of urls) {
        const clean = raw.replace(/\\\//g, "/");
        if (seen[clean]) continue;
        seen[clean] = true;
        streams.push({
          name: "CLBPhimXua",
          title: `${serverName} - ${epLabel}`,
          url: clean,
          quality: "Auto",
          headers: { "Referer": p.url, "User-Agent": UA }
        });
      }
    }
    if (streams.length) break;
  }

  return streams;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const [meta] = await Promise.all([getMeta(tmdbId, mediaType), ensureAuth()]);
    if (!meta) return [];

    const queries = [];
    for (const q of [meta.viTitle, meta.enTitle, meta.origTitle]) {
      if (q && queries.indexOf(q) === -1) queries.push(q);
    }

    const posts = [];
    const seen = {};
    for (const q of queries) {
      const url = `${MAIN_URL}/wp-json/wp/v2/posts?search=${encodeURIComponent(q)}&per_page=15&_embed`;
      const arr = await fetchJsonSafe(url, authHeaders());
      if (Array.isArray(arr)) {
        for (const p of arr) {
          if (p && p.id && !seen[p.id]) {
            seen[p.id] = true;
            posts.push(p);
          }
        }
      }
      if (posts.length >= 10) break;
    }

    if (!posts.length) return [];

    posts.sort((a, b) => scorePost(b, meta, isTv, season) - scorePost(a, meta, isTv, season));
    const best = posts[0];
    if (scorePost(best, meta, isTv, season) < 35) return [];

    const content = (best.content && best.content.rendered) || "";
    const servers = parseServers(content);
    const targetEp = parseInt(episode, 10) || 1;
    const streams = [];
    const triedVids = {};

    for (const srv of servers) {
      const picked = !isTv
        ? (srv.eps.find(e => /full/i.test(e.label)) || srv.eps[0])
        : srv.eps.find(e => e.num === targetEp);
      if (!picked || triedVids[picked.vid]) continue;
      triedVids[picked.vid] = true;

      const found = await resolveDirectStreams(picked.vid, srv.name, picked.label);
      for (const st of found) streams.push(st);
    }

    return streams;
  } catch (err) {
    console.error("[CLBPhimXua]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}