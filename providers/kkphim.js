const MAIN_URL = "https://kkphim.com";
const API_DOMAIN = "https://phimapi.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// Doi thanh true neu muon loc quang cao M3U8 qua pacebin.onrender.com
const ENABLE_AD_CLEAN = false;
const SERVER_ORDER = ["Vietsub", "Thuyết Minh", "Lồng Tiếng"];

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

function displayServerName(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/\(([^)]+)\)/);
  return m && m[1].trim() ? m[1].trim() : s || "Vietsub";
}

function extractEpNumber(name, index) {
  const m = String(name || "").match(/\d+/);
  return m ? parseInt(m[0], 10) : index + 1;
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

  // Tang 1: Dung TMDB_API_KEY do Nuvio tu cap
  if (key) {
    if (isImdb) {
      const [viFind, enFind] = await Promise.all([
        fetchJson(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=vi-VN`),
        fetchJson(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=en-US`)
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
      const resolvedTmdbId = String((en && en.id) || (vi && vi.id) || "");
      if (viTitle || enTitle || origTitle) {
        return { viTitle, enTitle, origTitle, year: dateStr ? parseInt(dateStr.slice(0, 4), 10) : null, resolvedTmdbId };
      }
    } else {
      const [vi, en] = await Promise.all([
        fetchJson(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=vi-VN`),
        fetchJson(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=en-US`)
      ]);
      const viTitle = vi ? (vi.title || vi.name || "") : "";
      const enTitle = en ? (en.title || en.name || "") : "";
      const origTitle = (en && (en.original_title || en.original_name)) || (vi && (vi.original_title || vi.original_name)) || "";
      const dateStr = (en && (en.release_date || en.first_air_date)) || (vi && (vi.release_date || vi.first_air_date)) || "";
      if (viTitle || enTitle || origTitle) {
        return { viTitle, enTitle, origTitle, year: dateStr ? parseInt(dateStr.slice(0, 4), 10) : null, resolvedTmdbId: idStr };
      }
    }
  }

  // Tang 2: Cao the tieu de cong khai tu themoviedb.org (khong can key)
  if (!isImdb) {
    const [viHtml, enHtml] = await Promise.all([
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=vi-VN`),
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=en-US`)
    ]);
    const vi = parseTmdbHtml(viHtml);
    const en = parseTmdbHtml(enHtml);
    if (vi.title || en.title) {
      return {
        viTitle: vi.title,
        enTitle: en.title,
        origTitle: en.title || vi.title,
        year: en.year || vi.year,
        resolvedTmdbId: idStr
      };
    }
  }

  // Tang 3: Nguon metadata cong khai khong can key (Cinemeta / TMDB Addon)
  const fallbackUrl = isImdb
    ? `https://v3-cinemeta.strem.io/meta/${stremioType}/${encodeURIComponent(idStr)}.json`
    : `https://94c8cb9f702d-tmdb-addon.baby-beamup.club/meta/${stremioType}/tmdb:${encodeURIComponent(idStr)}.json`;
  const fb = await fetchJson(fallbackUrl);
  if (fb && fb.meta && fb.meta.name) {
    const yMatch = String(fb.meta.releaseInfo || fb.meta.year || "").match(/\d{4}/);
    return {
      viTitle: "",
      enTitle: fb.meta.name,
      origTitle: fb.meta.name,
      year: yMatch ? parseInt(yMatch[0], 10) : null,
      resolvedTmdbId: isImdb ? "" : idStr
    };
  }

  return null;
}

function scoreItem(item, meta, isTv, season) {
  let score = 0;

  if (meta.resolvedTmdbId && item.tmdb && String(item.tmdb.id) === String(meta.resolvedTmdbId)) {
    score += 500;
  }

  const itemName = normText(item.name);
  const itemOrig = normText(item.origin_name);
  const targets = [meta.viTitle, meta.enTitle, meta.origTitle].map(normText).filter(Boolean);

  for (const t of targets) {
    if (itemName === t || itemOrig === t) score += 100;
    else if (itemName.includes(t) || itemOrig.includes(t) || (itemName && t.includes(itemName))) score += 45;
  }

  if (isTv && season > 1) {
    const sRegex = new RegExp(`(phan|season|mua|s)\\s*0?${season}\\b`, "i");
    if (sRegex.test(itemName) || sRegex.test(itemOrig)) score += 35;
  }

  const itemIsTv = item.type === "series" || item.type === "hoathinh" || (item.tmdb && item.tmdb.type === "tv");
  const itemIsMovie = item.type === "single" || (item.tmdb && item.tmdb.type === "movie");
  if (isTv && itemIsTv) score += 20;
  if (!isTv && itemIsMovie) score += 20;

  if (meta.year && item.year) {
    const diff = Math.abs(parseInt(item.year, 10) - meta.year);
    if (diff === 0) score += 25;
    else if (diff === 1) score += 10;
  }
  return score;
}

async function cleanM3u8Url(masterUrl, headers) {
  try {
    const masterText = await fetchTextSafe(masterUrl, headers);
    if (!masterText) return masterUrl;
    const lines = masterText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let rel = null;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].endsWith(".m3u8")) {
        rel = lines[i];
        break;
      }
    }
    if (!rel) return masterUrl;

    const baseMaster = masterUrl.substring(0, masterUrl.lastIndexOf("/") + 1);
    const playlistUrl = rel.startsWith("http") ? rel : baseMaster + rel;
    const idMatch = playlistUrl.match(/\/([a-zA-Z0-9]+)\/\d+kb\/hls\//);
    const originMovieId = idMatch ? idMatch[1] : "";

    const subText = await fetchTextSafe(playlistUrl, headers);
    if (!subText) return masterUrl;
    const subLines = subText.split(/\r?\n/);

    const protoIdx = masterUrl.indexOf("://");
    const hostRoot = protoIdx > -1 ? masterUrl.slice(0, masterUrl.indexOf("/", protoIdx + 3)) : "";
    const baseSub = playlistUrl.substring(0, playlistUrl.lastIndexOf("/") + 1);

    const out = [];
    let tempTags = [];

    for (const rawLine of subLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("#")) {
        if (!trimmed.startsWith("#EXT-X-KEY")) tempTags.push(trimmed);
        continue;
      }

      let seg = trimmed.replace(/convertv\d+\//g, "").replace(/\/v\d+\//g, "/");
      if (!seg.startsWith("http")) {
        seg = seg.startsWith("/") ? hostRoot + seg : baseSub + seg;
      }

      const isTrash =
        seg.includes("adjump") ||
        seg.includes("segment_00") ||
        (originMovieId && !seg.includes(originMovieId));

      if (isTrash) {
        tempTags = [];
      } else {
        for (const tag of tempTags) {
          if (tag === "#EXT-X-DISCONTINUITY" && (out.length === 0 || out[out.length - 1] === "#EXT-X-DISCONTINUITY")) {
            continue;
          }
          out.push(tag);
        }
        tempTags = [];
        out.push(seg);
      }
    }

    for (const tag of tempTags) {
      if (tag !== "#EXT-X-DISCONTINUITY") out.push(tag);
    }
    while (out.length && out[out.length - 1] === "#EXT-X-DISCONTINUITY") out.pop();

    const cleaned = out.join("\n");
    if (!cleaned.trim()) return masterUrl;

    const up = await fetch("https://pacebin.onrender.com/kkphim.m3u8", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: cleaned
    });
    const uploadedUrl = (await up.text()).trim();
    return uploadedUrl.startsWith("http") ? uploadedUrl : masterUrl;
  } catch (e) {
    return masterUrl;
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

    const seenSlugs = {};
    const candidates = [];

    for (const q of queries) {
      const searchUrl = `${API_DOMAIN}/v1/api/tim-kiem?keyword=${encodeURIComponent(q)}`;
      const res = await fetchJson(searchUrl);
      const items = res && res.data && Array.isArray(res.data.items) ? res.data.items : [];
      for (const item of items) {
        if (item.slug && !seenSlugs[item.slug]) {
          seenSlugs[item.slug] = true;
          candidates.push(item);
        }
      }
      if (candidates.length >= 12) break;
    }

    if (!candidates.length) return [];

    candidates.sort((a, b) => scoreItem(b, meta, isTv, season) - scoreItem(a, meta, isTv, season));
    const best = candidates[0];
    if (scoreItem(best, meta, isTv, season) < 35) return [];

    const detail = await fetchJson(`${API_DOMAIN}/phim/${best.slug}`);
    const groups = detail && Array.isArray(detail.episodes) ? detail.episodes : [];
    if (!groups.length) return [];

    const headers = { "Referer": MAIN_URL, "User-Agent": UA };
    const streams = [];

    const sortedGroups = groups.slice().sort((a, b) => {
      const ia = SERVER_ORDER.findIndex(k => displayServerName(a.server_name).includes(k));
      const ib = SERVER_ORDER.findIndex(k => displayServerName(b.server_name).includes(k));
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });

    for (const group of sortedGroups) {
      const serverLabel = displayServerName(group.server_name);
      const list = Array.isArray(group.server_data) ? group.server_data : [];
      if (!list.length) continue;

      let pickedEp = null;
      if (!isTv) {
        pickedEp = list.find(ep => /full/i.test(ep.name || "")) || list[0];
      } else {
        const targetEp = parseInt(episode, 10) || 1;
        pickedEp = list.find((ep, idx) => extractEpNumber(ep.name, idx) === targetEp)
          || list.find(ep => extractEpNumber(ep.slug, -1) === targetEp);
      }

      if (!pickedEp || !pickedEp.link_m3u8) continue;

      const finalUrl = ENABLE_AD_CLEAN
        ? await cleanM3u8Url(pickedEp.link_m3u8, headers)
        : pickedEp.link_m3u8;

      streams.push({
        name: "KKPhim",
        title: `${serverLabel} - ${pickedEp.name || "Full"}`,
        url: finalUrl,
        quality: "Auto",
        headers: headers
      });
    }

    return streams;
  } catch (err) {
    console.error("[KKPhim]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}
