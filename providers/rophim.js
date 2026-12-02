const MAIN_URL = "https://rophim.bar";
const UA = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

const ABYSS_HOSTS = [
  "abysscdn.com", "abyssplayer.com", "abyss.ahay.stream",
  "playhydrax.com", "zplayer.io", "iamcdn.net", "short.ink", "short.icu"
];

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

function absoluteUrl(src) {
  if (!src) return "";
  if (/^https?:\/\//i.test(src)) return src;
  if (src.startsWith("//")) return "https:" + src;
  return src.startsWith("/") ? MAIN_URL + src : MAIN_URL + "/" + src;
}

function isAbyssUrl(url) {
  const low = String(url || "").toLowerCase();
  return ABYSS_HOSTS.some(h => low.includes(h));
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

async function fetchText(url, referer) {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": UA,
        "Referer": referer || MAIN_URL + "/"
      }
    });
    if (!res || !res.ok) return "";
    return await res.text();
  } catch (e) {
    return "";
  }
}

async function fetchJsonSafe(url) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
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

  let year = null;
  const yearMatch = rawTag.match(/\((?:TV Series\s*)?(\d{4})/i) || title.match(/\((\d{4})\)/);
  if (yearMatch) year = parseInt(yearMatch[1], 10);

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

  if (key) {
    if (isImdb) {
      const [viFind, enFind] = await Promise.all([
        fetchJsonSafe(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=vi-VN`),
        fetchJsonSafe(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=en-US`)
      ]);
      const pick = obj => {
        if (!obj) return null;
        const arr = isTv ? (obj.tv_results || obj.movie_results) : (obj.movie_results || obj.tv_results);
        return Array.isArray(arr) && arr.length ? arr[0] : null;
      };
      const vi = pick(viFind);
      const en = pick(enFind);
      const viTitle = vi ? (vi.title || vi.name || "") : "";
      const enTitle = en ? (en.title || en.name || "") : "";
      const origTitle = (en && (en.original_title || en.original_name)) || (vi && (vi.original_title || vi.original_name)) || "";
      if (viTitle || enTitle || origTitle) return { viTitle, enTitle, origTitle };
    } else {
      const [vi, en] = await Promise.all([
        fetchJsonSafe(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=vi-VN`),
        fetchJsonSafe(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=en-US`)
      ]);
      const viTitle = vi ? (vi.title || vi.name || "") : "";
      const enTitle = en ? (en.title || en.name || "") : "";
      const origTitle = (en && (en.original_title || en.original_name)) || (vi && (vi.original_title || vi.original_name)) || "";
      if (viTitle || enTitle || origTitle) return { viTitle, enTitle, origTitle };
    }
  }

  if (!isImdb) {
    const [viHtml, enHtml] = await Promise.all([
      fetchText(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=vi-VN`, "https://www.themoviedb.org/"),
      fetchText(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=en-US`, "https://www.themoviedb.org/")
    ]);
    const vi = parseTmdbHtml(viHtml);
    const en = parseTmdbHtml(enHtml);
    if (vi.title || en.title) {
      return { viTitle: vi.title, enTitle: en.title, origTitle: en.title || vi.title };
    }
  }

  const fallbackUrl = isImdb
    ? `https://v3-cinemeta.strem.io/meta/${stremioType}/${encodeURIComponent(idStr)}.json`
    : `https://94c8cb9f702d-tmdb-addon.baby-beamup.club/meta/${stremioType}/tmdb:${encodeURIComponent(idStr)}.json`;
  const fb = await fetchJsonSafe(fallbackUrl);
  if (fb && fb.meta && fb.meta.name) {
    return { viTitle: "", enTitle: fb.meta.name, origTitle: fb.meta.name };
  }

  return null;
}

function parseSearchCards(html) {
  const cleaned = html.replace(/<div[^>]*class=["'][^"']*most-view[^"']*["'][\s\S]*?<\/ul>/gi, "");
  const cards = [];
  const seen = {};
  const liRegex = /<li[^>]*class=["'][^"']*film-item[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi;
  let m;

  while ((m = liRegex.exec(cleaned)) !== null) {
    const block = m[1];
    const hrefMatch = block.match(/<a[^>]*href=["']([^"']+)["'][^>]*>/i);
    if (!hrefMatch) continue;
    const link = absoluteUrl(hrefMatch[1].trim());
    if (!link || link.endsWith("#") || seen[link]) continue;

    const pName = block.match(/<p[^>]*class=["'][^"']*name[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
    const titleAttr = block.match(/<a[^>]*title=["']([^"']+)["']/i);
    const title = decodeHtml(pName ? pName[1] : (titleAttr ? titleAttr[1] : ""));
    if (!title) continue;

    const statusMatch = block.match(/<label[^>]*class=["'][^"']*current-status[^"']*["'][^>]*>([\s\S]*?)<\/label>/i);
    const isSeries = statusMatch ? /\d+\s*\/\s*\d+/.test(statusMatch[1]) : false;

    seen[link] = true;
    cards.push({ title, link, isSeries });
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
  if (isTv === card.isSeries) score += 15;
  return score;
}

function parseEpisodeAnchors(html) {
  const eps = [];
  const seen = {};
  const aRegex = /<a[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = aRegex.exec(html)) !== null) {
    const url = m[1].trim();
    const label = decodeHtml(m[2]);
    if (!url || seen[url]) continue;
    const numMatch = label.match(/\d+/);
    const number = numMatch ? parseInt(numMatch[0], 10) : 1;
    seen[url] = true;
    eps.push({ url, label: label || "Full", number });
  }
  return eps;
}

function parseEmbedSources(html) {
  const blockMatch = html.match(/var\s+sources\s*=\s*\[([\s\S]*?)\]\s*;/i);
  if (!blockMatch) return [];
  const sources = [];
  const seen = {};
  const objRegex = /\{[^{}]*\}/g;
  let m;

  while ((m = objRegex.exec(blockMatch[1])) !== null) {
    const body = m[0];
    const fileMatch = body.match(/file\s*:\s*['"]([^'"]+)['"]/i);
    if (!fileMatch) continue;
    const file = fileMatch[1].replace(/\\\//g, "/").trim();
    if (!file || seen[file]) continue;
    const labelMatch = body.match(/label\s*:\s*['"]([^'"]*)['"]/i);
    seen[file] = true;
    sources.push({ label: (labelMatch && labelMatch[1].trim()) || "Auto", url: file });
  }
  return sources;
}

function parseEmbedTracks(html) {
  const blockMatch = html.match(/var\s+tracks\s*=\s*\[([\s\S]*?)\]\s*;/i);
  if (!blockMatch) return [];
  const tracks = [];
  const seen = {};
  const objRegex = /\{[^{}]*\}/g;
  let m;

  while ((m = objRegex.exec(blockMatch[1])) !== null) {
    const body = m[0];
    const fileMatch = body.match(/file\s*:\s*['"]([^'"]+)['"]/i);
    if (!fileMatch) continue;
    const file = fileMatch[1].replace(/\\\//g, "/").trim();
    if (!file.startsWith("http") || seen[file]) continue;
    const labelMatch = body.match(/label\s*:\s*['"]([^'"]*)['"]/i);
    seen[file] = true;
    tracks.push({ lang: (labelMatch && labelMatch[1].trim()) || "Vietsub", url: file });
  }
  return tracks;
}

async function resolveWatchPage(pageUrl, serverName) {
  const html = await fetchText(pageUrl, MAIN_URL + "/");
  if (!html) return [];

  const embeds = [];
  const seen = {};
  const iframeRegex = /<iframe[^>]*src=["']([^"']+)["']/gi;
  let m;
  while ((m = iframeRegex.exec(html)) !== null) {
    const src = absoluteUrl(m[1].trim());
    if (src && !seen[src]) {
      seen[src] = true;
      embeds.push(src);
    }
  }

  const streams = [];
  for (const embed of embeds) {
    if (isAbyssUrl(embed)) continue;

    if (/\.(m3u8|mp4)(\?|$)/i.test(embed)) {
      streams.push({
        name: "RoPhim",
        title: serverName || "Direct",
        url: embed,
        quality: "Auto",
        headers: { "Referer": pageUrl, "User-Agent": UA }
      });
      continue;
    }

    const embedHtml = await fetchText(embed, pageUrl);
    if (!embedHtml) continue;

    const sources = parseEmbedSources(embedHtml);
    const subtitles = parseEmbedTracks(embedHtml);

    for (const src of sources) {
      streams.push({
        name: "RoPhim",
        title: `${serverName || "Server"} - ${src.label}`,
        url: src.url,
        quality: src.label,
        headers: { "Referer": embed, "User-Agent": UA },
        subtitles: subtitles
      });
    }
  }

  return streams;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const meta = await getMeta(tmdbId, mediaType);
    if (!meta) return [];

    const queries = [];
    for (const q of [meta.viTitle, meta.enTitle, meta.origTitle]) {
      if (q && queries.indexOf(q) === -1) queries.push(q);
    }

    const cards = [];
    const seen = {};

    for (const q of queries) {
      const html = await fetchText(`${MAIN_URL}/tim-kiem/${encodeURIComponent(q)}`, MAIN_URL + "/");
      for (const c of parseSearchCards(html)) {
        if (!seen[c.link]) {
          seen[c.link] = true;
          cards.push(c);
        }
      }
      if (cards.length >= 8) break;
    }

    if (!cards.length) return [];

    cards.sort((a, b) => scoreCard(b, meta, isTv, season) - scoreCard(a, meta, isTv, season));
    const best = cards[0];
    if (scoreCard(best, meta, isTv, season) < 35) return [];

    let docHtml = await fetchText(best.link, MAIN_URL + "/");
    if (!docHtml) return [];

    const watchBtn = docHtml.match(/<a[^>]*class=["'][^"']*btn-see[^"']*["'][^>]*href=["']([^"']+)["']/i)
      || docHtml.match(/<a[^>]*href=["']([^"']*xem-phim[^"']*)["']/i);
    let watchUrl = watchBtn ? absoluteUrl(watchBtn[1]) : best.link;

    if (watchUrl !== best.link) {
      const watchHtml = await fetchText(watchUrl, best.link);
      if (watchHtml) docHtml = watchHtml;
    }

    const targetPages = [];
    const targetEp = parseInt(episode, 10) || 1;

    const serverBlock = docHtml.match(/<ul[^>]*class=["'][^"']*choose-server[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
    const servers = [];
    if (serverBlock) {
      const srvRegex = /<a[^>]*data-id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let sm;
      while ((sm = srvRegex.exec(serverBlock[1])) !== null) {
        const sName = decodeHtml(sm[2]).replace(/^Xem\s*/i, "").trim() || `Server ${sm[1]}`;
        servers.push({ id: sm[1].trim(), name: sName });
      }
    }

    const movieIdMatch = docHtml.match(/data-id=["'](\d+)["']/i) || docHtml.match(/movie_id\s*[:=]\s*['"]?(\d+)/i);
    const movieId = movieIdMatch ? movieIdMatch[1] : "";

    if (servers.length > 0 && movieId) {
      for (const srv of servers) {
        try {
          const body = `id=${encodeURIComponent(movieId)}&episodeid=&name=rophim&server=${encodeURIComponent(srv.id)}`;
          const epRes = await fetch(`${MAIN_URL}/ajax/episode`, {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              "Referer": watchUrl,
              "User-Agent": UA
            },
            body: body
          });
          if (!epRes || !epRes.ok) continue;
          const eps = parseEpisodeAnchors(await epRes.text());
          const picked = !isTv
            ? (eps.find(e => /full/i.test(e.label)) || eps[0])
            : eps.find(e => e.number === targetEp);
          if (picked) targetPages.push({ url: picked.url, serverName: srv.name });
        } catch (e) {}
      }
    }

    if (!targetPages.length) {
      const inlineList = docHtml.match(/<ul[^>]*class=["'][^"']*list-episode[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
      const eps = inlineList ? parseEpisodeAnchors(inlineList[1]) : [];
      const picked = !isTv
        ? (eps.find(e => /full/i.test(e.label)) || eps[0])
        : eps.find(e => e.number === targetEp);
      targetPages.push({ url: picked ? picked.url : watchUrl, serverName: "RoPhim" });
    }

    const allStreams = [];
    for (const page of targetPages) {
      const found = await resolveWatchPage(page.url, page.serverName);
      for (const st of found) allStreams.push(st);
    }

    return allStreams;
  } catch (err) {
    console.error("[RoPhim]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}