const MAIN_URL = "https://phim.nguonc.com";
const API_URL = MAIN_URL + "/api";
const UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36";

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

function audioLabelOf(raw) {
  let t = String(raw || "").replace(/\s*#\s*\d+/g, "").trim();
  const m = t.match(/\(([^)]+)\)/);
  if (m && m[1].trim()) t = m[1].trim();
  const low = normText(t);
  if (low.includes("vietsub") || low.includes("phu de")) return "Vietsub";
  if (low.includes("thuyet minh") || low.includes("thuyet")) return "Thuyết Minh";
  if (low.includes("long tieng")) return "Lồng Tiếng";
  return t || "Vietsub";
}

function extractEpNumber(name, index) {
  const m = String(name || "").match(/\d+/);
  return m ? parseInt(m[0], 10) : index + 1;
}

function originOf(url) {
  const m = String(url || "").match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : MAIN_URL;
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

async function fetchJson(url, headers) {
  try {
    const res = await fetch(url, { headers: headers || { "User-Agent": UA, "Referer": MAIN_URL } });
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
  const plainHeaders = { "User-Agent": UA };

  if (key) {
    if (isImdb) {
      const [viFind, enFind] = await Promise.all([
        fetchJson(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=vi-VN`, plainHeaders),
        fetchJson(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=en-US`, plainHeaders)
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
      const dateStr = (en && (en.release_date || en.first_air_date)) || (vi && (vi.release_date || vi.first_air_date)) || "";
      if (viTitle || enTitle || origTitle) {
        return { viTitle, enTitle, origTitle, year: dateStr ? parseInt(dateStr.slice(0, 4), 10) : null };
      }
    } else {
      const [vi, en] = await Promise.all([
        fetchJson(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=vi-VN`, plainHeaders),
        fetchJson(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=en-US`, plainHeaders)
      ]);
      const viTitle = vi ? (vi.title || vi.name || "") : "";
      const enTitle = en ? (en.title || en.name || "") : "";
      const origTitle = (en && (en.original_title || en.original_name)) || (vi && (vi.original_title || vi.original_name)) || "";
      const dateStr = (en && (en.release_date || en.first_air_date)) || (vi && (vi.release_date || vi.first_air_date)) || "";
      if (viTitle || enTitle || origTitle) {
        return { viTitle, enTitle, origTitle, year: dateStr ? parseInt(dateStr.slice(0, 4), 10) : null };
      }
    }
  }

  if (!isImdb) {
    const [viHtml, enHtml] = await Promise.all([
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=vi-VN`, plainHeaders),
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=en-US`, plainHeaders)
    ]);
    const vi = parseTmdbHtml(viHtml);
    const en = parseTmdbHtml(enHtml);
    if (vi.title || en.title) {
      return { viTitle: vi.title, enTitle: en.title, origTitle: en.title || vi.title, year: en.year || vi.year };
    }
  }

  const fallbackUrl = isImdb
    ? `https://v3-cinemeta.strem.io/meta/${stremioType}/${encodeURIComponent(idStr)}.json`
    : `https://94c8cb9f702d-tmdb-addon.baby-beamup.club/meta/${stremioType}/tmdb:${encodeURIComponent(idStr)}.json`;
  const fb = await fetchJson(fallbackUrl, plainHeaders);
  if (fb && fb.meta && fb.meta.name) {
    const yMatch = String(fb.meta.releaseInfo || fb.meta.year || "").match(/\d{4}/);
    return {
      viTitle: "",
      enTitle: fb.meta.name,
      origTitle: fb.meta.name,
      year: yMatch ? parseInt(yMatch[0], 10) : null
    };
  }

  return null;
}

function scoreItem(item, meta, isTv, season) {
  let score = 0;
  const itemName = normText(item.name);
  const itemOrig = normText(item.original_name);
  const targets = [meta.viTitle, meta.enTitle, meta.origTitle].map(normText).filter(Boolean);

  for (const t of targets) {
    if (itemName === t || itemOrig === t) score += 100;
    else if (itemName.includes(t) || itemOrig.includes(t) || (itemName && t.includes(itemName))) score += 45;
  }

  if (isTv && season > 1) {
    const sRegex = new RegExp(`(phan|season|mua|s)\\s*0?${season}\\b`, "i");
    if (sRegex.test(itemName) || sRegex.test(itemOrig)) score += 35;
  }

  const totalEps = parseInt(item.total_episodes, 10) || 1;
  if (isTv && totalEps > 1) score += 20;
  if (!isTv && totalEps <= 1) score += 20;

  if (meta.year && item.created) {
    const itemYear = parseInt(String(item.created).slice(0, 4), 10);
    if (!isNaN(itemYear)) {
      const diff = Math.abs(itemYear - meta.year);
      if (diff === 0) score += 15;
      else if (diff === 1) score += 5;
    }
  }
  return score;
}

async function resolveStreamcHttp(embedUrl) {
  try {
    const embedOrigin = originOf(embedUrl);
    const postHeaders = {
      "Content-Type": "application/json",
      "Origin": embedOrigin,
      "Referer": embedUrl,
      "User-Agent": UA
    };
    const linkHeaders = {
      "Origin": embedOrigin,
      "Referer": embedOrigin + "/",
      "User-Agent": UA
    };

    const bootRes = await fetch(embedUrl, {
      method: "POST",
      headers: postHeaders,
      body: JSON.stringify({
        action: "bootstrap",
        referrer: MAIN_URL + "/",
        frame_origins: [MAIN_URL]
      })
    });
    if (!bootRes || !bootRes.ok) return null;
    const bootJson = await bootRes.json();
    if (!bootJson || !bootJson.bootstrap || bootJson.turnstileEnabled === true) {
      return null;
    }

    const issueRes = await fetch(embedUrl, {
      method: "POST",
      headers: postHeaders,
      body: JSON.stringify({
        action: "issue",
        bootstrap: bootJson.bootstrap,
        playlist_format: "hls",
        pretty_url: true,
        path_chunks: true,
        frame_origins: [MAIN_URL]
      })
    });
    if (!issueRes || !issueRes.ok) return null;
    const issueJson = await issueRes.json();
    const playlistUrl = issueJson && typeof issueJson.playlist === "string" ? issueJson.playlist : null;
    if (!playlistUrl || !playlistUrl.startsWith("http")) return null;

    const body = (await fetchTextSafe(playlistUrl, linkHeaders)).trim();
    if (!body.startsWith("#EXTM3U") || body.includes("#ENC-AESGCM")) {
      return null;
    }

    return { url: playlistUrl, headers: linkHeaders };
  } catch (e) {
    return null;
  }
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

    const seen = {};
    const candidates = [];

    for (const q of queries) {
      const data = await fetchJson(`${API_URL}/films/search?keyword=${encodeURIComponent(q)}`);
      const items = data && Array.isArray(data.items) ? data.items : [];
      for (const item of items) {
        if (item.slug && !seen[item.slug]) {
          seen[item.slug] = true;
          candidates.push(item);
        }
      }
      if (candidates.length >= 12) break;
    }

    if (!candidates.length) return [];

    candidates.sort((a, b) => scoreItem(b, meta, isTv, season) - scoreItem(a, meta, isTv, season));
    const best = candidates[0];
    if (scoreItem(best, meta, isTv, season) < 35) return [];

    const detail = await fetchJson(`${API_URL}/film/${best.slug}`);
    const servers = detail && detail.movie && Array.isArray(detail.movie.episodes)
      ? detail.movie.episodes
      : [];
    if (!servers.length) return [];

    const streams = [];

    for (const srv of servers) {
      const label = audioLabelOf(srv.server_name);
      const eps = Array.isArray(srv.items) ? srv.items : [];
      if (!eps.length) continue;

      let picked = null;
      if (!isTv) {
        picked = eps.find(ep => /full/i.test(ep.name || "")) || eps[0];
      } else {
        const targetEp = parseInt(episode, 10) || 1;
        picked = eps.find((ep, idx) => extractEpNumber(ep.name, idx) === targetEp)
          || eps.find(ep => extractEpNumber(ep.slug, -1) === targetEp);
      }

      if (!picked) continue;

      if (picked.m3u8 && picked.m3u8.startsWith("http")) {
        streams.push({
          name: "Nguồn C",
          title: `${label} - ${picked.name || "Full"}`,
          url: picked.m3u8,
          quality: "Auto",
          headers: { "Referer": MAIN_URL + "/", "User-Agent": UA }
        });
        continue;
      }

      if (picked.embed && picked.embed.startsWith("http")) {
        const resolved = await resolveStreamcHttp(picked.embed);
        if (resolved) {
          streams.push({
            name: "Nguồn C",
            title: `${label} - ${picked.name || "Full"}`,
            url: resolved.url,
            quality: "Auto",
            headers: resolved.headers
          });
        }
      }
    }

    return streams;
  } catch (err) {
    console.error("[NguonC]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}