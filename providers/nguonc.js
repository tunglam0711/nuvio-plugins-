const MAIN_URL = "https://phim.nguonc.com";
const API_URL = "https://phim.nguonc.com/api";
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

function originOf(url) {
  const m = String(url || "").match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : MAIN_URL;
}

function resolveRelativeUrl(baseUrl, rel) {
  const r = String(rel || "").trim();
  if (!r) return "";
  if (/^https?:\/\//i.test(r)) return r;
  if (r.startsWith("//")) return "https:" + r;
  if (r.startsWith("/")) return originOf(baseUrl) + r;
  const dir = String(baseUrl || "").replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
  return dir + r;
}

function extractEpNumber(name, slug) {
  const m1 = String(name || "").match(/\d+/);
  if (m1) return parseInt(m1[0], 10);
  const m2 = String(slug || "").match(/\d+/);
  return m2 ? parseInt(m2[0], 10) : null;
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
    const res = await fetch(url, {
      headers: headers || { "User-Agent": UA, "Referer": MAIN_URL }
    });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function fetchTextSafe(url, headers) {
  try {
    const res = await fetch(url, {
      headers: headers || { "User-Agent": UA, "Referer": MAIN_URL }
    });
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
  const idStr = String(tmdbId || "").replace(/^(tmdb|movie|tv|series):/i, "").trim();
  if (!idStr) return null;

  const isImdb = idStr.startsWith("tt");
  const key = getInjectedTmdbKey();
  const plain = { "User-Agent": UA };

  if (key) {
    if (isImdb) {
      const [viF, enF] = await Promise.all([
        fetchJson(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=vi-VN`, plain),
        fetchJson(`https://api.themoviedb.org/3/find/${encodeURIComponent(idStr)}?api_key=${key}&external_source=imdb_id&language=en-US`, plain)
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
      const dateStr = (en && (en.release_date || en.first_air_date)) || (vi && (vi.release_date || vi.first_air_date)) || "";
      if (viTitle || enTitle || origTitle) {
        return { viTitle, enTitle, origTitle, year: dateStr ? parseInt(dateStr.slice(0, 4), 10) : null };
      }
    } else {
      const [vi, en] = await Promise.all([
        fetchJson(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=vi-VN`, plain),
        fetchJson(`https://api.themoviedb.org/3/${tmdbType}/${encodeURIComponent(idStr)}?api_key=${key}&language=en-US`, plain)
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
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=vi-VN`, plain),
      fetchTextSafe(`https://www.themoviedb.org/${tmdbType}/${encodeURIComponent(idStr)}?language=en-US`, plain)
    ]);
    const vi = parseTmdbHtml(viHtml), en = parseTmdbHtml(enHtml);
    if (vi.title || en.title) {
      return { viTitle: vi.title, enTitle: en.title, origTitle: en.title || vi.title, year: en.year || vi.year };
    }
  }

  const fbUrl = isImdb
    ? `https://v3-cinemeta.strem.io/meta/${stremioType}/${encodeURIComponent(idStr)}.json`
    : `https://94c8cb9f702d-tmdb-addon.baby-beamup.club/meta/${stremioType}/tmdb:${encodeURIComponent(idStr)}.json`;
  const fb = await fetchJson(fbUrl, plain);
  if (fb && fb.meta && fb.meta.name) {
    const ym = String(fb.meta.releaseInfo || fb.meta.year || "").match(/\d{4}/);
    return { viTitle: "", enTitle: fb.meta.name, origTitle: fb.meta.name, year: ym ? parseInt(ym[0], 10) : null };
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

  const totalEps = parseInt(item.total_episodes, 10) || 0;
  if (!isTv && totalEps === 1) score += 15;
  if (isTv && totalEps > 1) score += 15;

  const ym = String(item.created || item.modified || "").match(/\d{4}/);
  const itemYear = item.year ? parseInt(item.year, 10) : (ym ? parseInt(ym[0], 10) : null);
  if (meta.year && itemYear) {
    const diff = Math.abs(itemYear - meta.year);
    if (diff === 0) score += 20;
    else if (diff === 1) score += 10;
  }
  return score;
}

// Cac bo header chuan tu mediaVariants() trong NguonCProvider.kt
function buildMediaVariants(embedOrigin) {
  return [
    {
      label: "nav none",
      headers: {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.8",
        "Upgrade-Insecure-Requests": "1",
        "Priority": "u=0, i",
        "Sec-CH-UA": "\"Chromium\";v=\"148\", \"Google Chrome\";v=\"148\", \"Not/A)Brand\";v=\"99\"",
        "Sec-CH-UA-Mobile": "?1",
        "Sec-CH-UA-Platform": "\"Android\"",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
        "Sec-Fetch-User": "?1",
        "User-Agent": UA
      }
    },
    {
      label: "nav ref",
      headers: {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "Accept-Language": "vi-VN,vi;q=0.8",
        "Origin": embedOrigin,
        "Referer": embedOrigin + "/",
        "Upgrade-Insecure-Requests": "1",
        "Priority": "u=0, i",
        "Sec-CH-UA": "\"Chromium\";v=\"148\", \"Google Chrome\";v=\"148\", \"Not/A)Brand\";v=\"99\"",
        "Sec-CH-UA-Mobile": "?1",
        "Sec-CH-UA-Platform": "\"Android\"",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "cross-site",
        "Sec-Fetch-User": "?1",
        "User-Agent": UA
      }
    },
    {
      label: "cors",
      headers: {
        "Accept": "*/*",
        "Accept-Language": "vi-VN,vi;q=0.8",
        "DNT": "1",
        "Origin": embedOrigin,
        "Referer": embedOrigin + "/",
        "Priority": "u=1, i",
        "Sec-CH-UA": "\"Chromium\";v=\"148\", \"Google Chrome\";v=\"148\", \"Not/A)Brand\";v=\"99\"",
        "Sec-CH-UA-Mobile": "?1",
        "Sec-CH-UA-Platform": "\"Android\"",
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "cross-site",
        "Sec-GPC": "1",
        "User-Agent": UA
      }
    },
    {
      label: "UA Chrome",
      headers: {
        "Accept": "*/*",
        "Accept-Language": "vi-VN,vi;q=0.8",
        "Origin": embedOrigin,
        "Referer": embedOrigin + "/",
        "User-Agent": UA
      }
    },
    {
      label: "media UA",
      headers: {
        "Accept": "*/*",
        "User-Agent": "stagefright/1.2 (Linux;Android 10)"
      }
    },
    {
      label: "no header",
      headers: {}
    }
  ];
}

function firstNonCommentLine(body) {
  const lines = String(body || "").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (line && !line.startsWith("#")) return line;
  }
  return "";
}

function pickBestVariantUrl(masterText, masterUrl) {
  const lines = String(masterText || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let bestBw = -1;
  let bestUri = "";
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF")) {
      const bwM = lines[i].match(/BANDWIDTH=(\d+)/i);
      const bw = bwM ? parseInt(bwM[1], 10) : 0;
      const next = lines[i + 1];
      if (next && !next.startsWith("#") && bw >= bestBw) {
        bestBw = bw;
        bestUri = next;
      }
    }
  }
  return bestUri ? resolveRelativeUrl(masterUrl, bestUri) : "";
}

async function probeSegmentHeaders(segmentUrl, variants) {
  if (!segmentUrl) return null;
  const checks = await Promise.all(variants.map(async v => {
    try {
      const hdrs = Object.assign({}, v.headers, { "Range": "bytes=0-2047" });
      const res = await fetch(segmentUrl, { headers: hdrs });
      return res && res.status >= 200 && res.status < 300 ? v : null;
    } catch (e) {
      return null;
    }
  }));
  return checks.find(Boolean) || null;
}

async function resolveStreamc(embedUrl) {
  try {
    const embedOrigin = originOf(embedUrl);
    const postHeaders = {
      "Content-Type": "application/json",
      "Origin": embedOrigin,
      "Referer": embedUrl,
      "User-Agent": UA
    };
    const linkHeaders = {
      "Referer": embedOrigin + "/",
      "Origin": embedOrigin,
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

    let bootJson = null;
    try {
      bootJson = await bootRes.json();
    } catch (e) {
      return null;
    }
    if (!bootJson || !bootJson.bootstrap || bootJson.turnstileEnabled === true) return null;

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

    let issueJson = null;
    try {
      issueJson = await issueRes.json();
    } catch (e) {
      return null;
    }
    const rawPlaylist = issueJson && typeof issueJson.playlist === "string" ? issueJson.playlist : "";
    const playlistUrl = resolveRelativeUrl(embedUrl, rawPlaylist);
    if (!playlistUrl || !playlistUrl.startsWith("http")) return null;

    // Tai playlist de lay segment dau tien va do bo header chuan cho trinh phat
    const variants = buildMediaVariants(embedOrigin);
    let body = (await fetchTextSafe(playlistUrl, linkHeaders)).trim();
    if (!body.startsWith("#EXTM3U")) {
      body = (await fetchTextSafe(playlistUrl, variants[0].headers)).trim();
    }
    if (!body.startsWith("#EXTM3U") || body.includes("#ENC-AESGCM")) return null;

    let playUrl = playlistUrl;
    let mediaBody = body;
    if (body.includes("#EXT-X-STREAM-INF")) {
      const childUrl = pickBestVariantUrl(body, playlistUrl);
      if (childUrl) {
        const childBody = (await fetchTextSafe(childUrl, linkHeaders)).trim()
          || (await fetchTextSafe(childUrl, variants[0].headers)).trim();
        if (childBody.startsWith("#EXTM3U")) {
          if (childBody.includes("#ENC-AESGCM")) return null;
          mediaBody = childBody;
          playUrl = childUrl;
        }
      }
    }

    const firstSegRel = firstNonCommentLine(mediaBody);
    const firstSegUrl = firstSegRel ? resolveRelativeUrl(playUrl, firstSegRel) : "";
    const passing = await probeSegmentHeaders(firstSegUrl, variants);

    const isJunkCdn = /hihihoho\d+\.top|amass\d+\.top/i.test(firstSegUrl || playUrl);
    return {
      url: playUrl,
      headers: passing ? passing.headers : linkHeaders,
      tag: passing ? passing.label : "default",
      junkCdn: isJunkCdn
    };
  } catch (e) {
    return null;
  }
}

async function resolveServerEpisode(srv, isTv, targetEp) {
  const serverName = String(srv.server_name || "Nguồn C").trim();
  const epItems = Array.isArray(srv.items) ? srv.items : [];
  if (!epItems.length) return null;

  let picked = null;
  if (!isTv) {
    picked = epItems.find(ep => /full/i.test(String(ep.name || ""))) || epItems[0];
  } else {
    picked = epItems.find(ep => extractEpNumber(ep.name, ep.slug) === targetEp);
  }
  if (!picked) return null;

  const epLabel = picked.name || "Full";

  if (picked.m3u8 && String(picked.m3u8).startsWith("http")) {
    return {
      name: "Nguồn C",
      title: `${serverName} - ${epLabel}`,
      url: picked.m3u8.trim(),
      quality: "Auto",
      headers: { "Referer": MAIN_URL + "/", "User-Agent": UA },
      _priority: 1
    };
  }

  if (picked.embed && /streamc\.xyz/i.test(String(picked.embed))) {
    const resolved = await resolveStreamc(picked.embed.trim());
    if (resolved) {
      return {
        name: "Nguồn C",
        title: `${serverName} - ${epLabel}${resolved.junkCdn ? " (CDN tạp)" : ""}`,
        url: resolved.url,
        quality: "Auto",
        headers: resolved.headers,
        _priority: resolved.junkCdn ? 3 : 2
      };
    }
  }

  return null;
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

    const detail = await fetchJson(`${API_URL}/film/${encodeURIComponent(best.slug)}`);
    if (!detail || !detail.movie || !Array.isArray(detail.movie.episodes)) return [];

    const targetEp = parseInt(episode, 10) || 1;
    const settled = await Promise.all(
      detail.movie.episodes.map(srv => resolveServerEpisode(srv, isTv, targetEp))
    );

    const out = [];
    const seenUrls = {};
    settled
      .filter(Boolean)
      .sort((a, b) => (a._priority || 9) - (b._priority || 9))
      .forEach(st => {
        if (!seenUrls[st.url]) {
          seenUrls[st.url] = true;
          out.push({
            name: st.name,
            title: st.title,
            url: st.url,
            quality: st.quality,
            headers: st.headers
          });
        }
      });

    return out;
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
