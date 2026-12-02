const API_BASES = ["https://phim.nguonc.com/api", "https://nguonc.com/api"];
const SITE_ORIGIN = "https://phim.nguonc.com";
const UA = "Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36";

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
  return m ? m[1] : SITE_ORIGIN;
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
      headers: headers || {
        "User-Agent": UA,
        "Accept": "application/json, text/plain, */*",
        "Referer": SITE_ORIGIN + "/"
      }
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
      headers: headers || {
        "User-Agent": UA,
        "Referer": SITE_ORIGIN + "/"
      }
    });
    if (!res || !res.ok) return "";
    return await res.text();
  } catch (e) {
    return "";
  }
}

async function fetchApiJson(path) {
  for (const base of API_BASES) {
    const origin = originOf(base);
    const data = await fetchJson(base + path, {
      "User-Agent": UA,
      "Accept": "application/json, text/plain, */*",
      "Referer": origin + "/"
    });
    if (data && (data.status === "success" || Array.isArray(data.items) || data.movie)) {
      return { data, origin };
    }
  }
  return { data: null, origin: SITE_ORIGIN };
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

function pickBestVariantUrl(masterText, masterUrl) {
  const lines = masterText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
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

async function verifyHlsUrl(playlistUrl, headers) {
  const body = (await fetchTextSafe(playlistUrl, headers)).trim();
  if (!body.startsWith("#EXTM3U") || body.includes("#ENC-AESGCM")) return null;

  if (body.includes("#EXT-X-STREAM-INF")) {
    const childUrl = pickBestVariantUrl(body, playlistUrl);
    if (!childUrl) return null;
    const childBody = (await fetchTextSafe(childUrl, headers)).trim();
    if (!childBody.startsWith("#EXTM3U") || childBody.includes("#ENC-AESGCM")) return null;
    // Neu master khong co duoi .m3u8 nhung playlist con co duoi .m3u8 thi dung luon playlist con
    if (!/\.m3u8(\?|$)/i.test(playlistUrl) && /\.m3u8(\?|$)/i.test(childUrl)) {
      return childUrl;
    }
  }
  return playlistUrl;
}

async function requestIssue(embedUrl, postHeaders, bootstrapToken, mainOrigin, prettyMode) {
  try {
    const res = await fetch(embedUrl, {
      method: "POST",
      headers: postHeaders,
      body: JSON.stringify({
        action: "issue",
        bootstrap: bootstrapToken,
        playlist_format: "hls",
        pretty_url: prettyMode,
        path_chunks: prettyMode,
        frame_origins: [mainOrigin]
      })
    });
    if (!res || !res.ok) return "";
    const json = await res.json();
    const raw = json && typeof json.playlist === "string" ? json.playlist : "";
    return resolveRelativeUrl(embedUrl, raw);
  } catch (e) {
    return "";
  }
}

async function resolveStreamc(embedUrl, mainOrigin) {
  try {
    const embedOrigin = originOf(embedUrl);
    const postHeaders = {
      "Content-Type": "application/json",
      "Accept": "application/json, text/plain, */*",
      "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
      "Origin": embedOrigin,
      "Referer": embedUrl,
      "User-Agent": UA,
      "X-Requested-With": "XMLHttpRequest",
      "Sec-Fetch-Dest": "empty",
      "Sec-Fetch-Mode": "cors",
      "Sec-Fetch-Site": "same-origin"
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
        referrer: mainOrigin + "/",
        frame_origins: [mainOrigin]
      })
    });

    if (!bootRes || !bootRes.ok) {
      // Neu khong phai Cloudflare 403 thi thu quet link m3u8 truc tiep trong HTML
      if (bootRes && bootRes.status !== 403 && bootRes.status !== 503) {
        return await resolveGenericEmbed(embedUrl, mainOrigin);
      }
      return null;
    }

    let bootJson = null;
    try {
      bootJson = await bootRes.json();
    } catch (e) {
      return null;
    }
    if (!bootJson || !bootJson.bootstrap || bootJson.turnstileEnabled === true) return null;

    // Thu lay link chuan duoi .m3u8 truoc, dung lai cung token bootstrap neu can fallback
    let playlistUrl = await requestIssue(embedUrl, postHeaders, bootJson.bootstrap, mainOrigin, false);
    if (!playlistUrl) {
      playlistUrl = await requestIssue(embedUrl, postHeaders, bootJson.bootstrap, mainOrigin, true);
    }
    if (!playlistUrl || !playlistUrl.startsWith("http")) return null;

    const verifiedUrl = await verifyHlsUrl(playlistUrl, linkHeaders);
    if (!verifiedUrl) return null;

    return { url: verifiedUrl, headers: linkHeaders };
  } catch (e) {
    return null;
  }
}

async function resolveGenericEmbed(embedUrl, mainOrigin) {
  const html = await fetchTextSafe(embedUrl, {
    "Referer": mainOrigin + "/",
    "User-Agent": UA
  });
  if (!html) return null;
  const m = html.match(/["'](https?:\/\/[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?)["']/i);
  if (!m || !m[1]) return null;
  const clean = m[1].replace(/\\\//g, "/");
  return {
    url: clean,
    headers: { "Referer": embedUrl, "Origin": originOf(embedUrl), "User-Agent": UA }
  };
}

async function resolveServerEpisode(srv, isTv, targetEp, siteOrigin) {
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

  // 1. Uu tien link m3u8 truc tiep neu API co san
  if (picked.m3u8 && String(picked.m3u8).startsWith("http")) {
    const directHdrs = { "Referer": siteOrigin + "/", "User-Agent": UA };
    const okM3u8 = await verifyHlsUrl(picked.m3u8.trim(), directHdrs);
    if (okM3u8) {
      return {
        name: "Nguồn C",
        title: `${serverName} - ${epLabel}`,
        url: okM3u8,
        quality: "Auto",
        headers: directHdrs
      };
    }
  }

  // 2. Giai ma embed (streamc.xyz hoac embed khac)
  const embedStr = picked.embed ? String(picked.embed).trim() : "";
  if (!embedStr.startsWith("http")) return null;

  const resolved = /streamc\.xyz/i.test(embedStr)
    ? await resolveStreamc(embedStr, siteOrigin)
    : await resolveGenericEmbed(embedStr, siteOrigin);

  if (!resolved) return null;
  return {
    name: "Nguồn C",
    title: `${serverName} - ${epLabel}`,
    url: resolved.url,
    quality: "Auto",
    headers: resolved.headers
  };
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
    let siteOrigin = SITE_ORIGIN;

    for (const q of queries) {
      const { data, origin } = await fetchApiJson(`/films/search?keyword=${encodeURIComponent(q)}`);
      siteOrigin = origin;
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

    const { data: detail, origin: detailOrigin } = await fetchApiJson(`/film/${encodeURIComponent(best.slug)}`);
    if (!detail || !detail.movie || !Array.isArray(detail.movie.episodes)) return [];
    siteOrigin = detailOrigin || siteOrigin;

    const targetEp = parseInt(episode, 10) || 1;
    const settled = await Promise.all(
      detail.movie.episodes.map(srv => resolveServerEpisode(srv, isTv, targetEp, siteOrigin))
    );

    const streams = [];
    const seenUrls = {};
    for (const st of settled) {
      if (st && st.url && !seenUrls[st.url]) {
        seenUrls[st.url] = true;
        streams.push(st);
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
