const MAIN_URL = "https://vsmov.com";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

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

function extractEpNumber(name, index) {
  const digits = String(name || "").replace(/\D+/g, "");
  return digits ? parseInt(digits, 10) : index + 1;
}

function serverTagOf(serverName) {
  const n = normText(serverName);
  if (n.includes("thuyet minh")) return "TM";
  if (n.includes("long tieng")) return "LT";
  if (n.includes("vietsub") || n.includes("phu de")) return "VS";
  if (n === "4k") return "4K";
  return String(serverName || "").trim();
}

function mapSubLang(code, name) {
  const c = String(code || "").toLowerCase().trim();
  if (c === "vi" || c === "vn" || c === "vie") return "Vietnamese";
  if (c === "en" || c === "eng") return "English";
  return String(name || code || "Vietnamese").trim();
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
    const res = await fetch(url, { headers: headers || { "User-Agent": UA, "Referer": MAIN_URL + "/" } });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function fetchTextSafe(url, headers) {
  try {
    const res = await fetch(url, { headers: headers || { "User-Agent": UA, "Referer": MAIN_URL + "/" } });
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

  const tType = item.tmdb && item.tmdb.type;
  if (isTv && tType === "tv") score += 20;
  if (!isTv && tType === "movie") score += 20;

  if (meta.year && item.year) {
    const diff = Math.abs(parseInt(item.year, 10) - meta.year);
    if (diff === 0) score += 25;
    else if (diff === 1) score += 10;
  }
  return score;
}

function extractBalanced(text, startIdx, openCh, closeCh) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = startIdx; i < text.length; i++) {
    const c = text.charAt(i);
    if (esc) {
      esc = false;
    } else if (inStr) {
      if (c === "\\") esc = true;
      else if (c === "\"") inStr = false;
    } else {
      if (c === "\"") inStr = true;
      else if (c === openCh) depth++;
      else if (c === closeCh) {
        depth--;
        if (depth === 0) return text.slice(startIdx, i + 1);
      }
    }
  }
  return null;
}

function grabPageServers(html, varName) {
  const re = new RegExp(`(?:var|const|let)\\s+${varName}\\s*=\\s*`);
  const m = html.match(re);
  if (!m) return [];
  const start = html.indexOf("[", m.index + m[0].length);
  if (start < 0) return [];
  const raw = extractBalanced(html, start, "[", "]");
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(s => s && Array.isArray(s.list) && s.list.length > 0) : [];
  } catch (e) {
    return [];
  }
}

function extractJsVar(html, varName) {
  const re1 = new RegExp(`(?:const|let|var)\\s+${varName}\\s*=\\s*["']([^"']+)["']`);
  const m1 = html.match(re1);
  if (m1 && m1[1]) return m1[1];
  const re2 = new RegExp(`window\\.${varName}\\s*=\\s*["']([^"']+)["']`);
  const m2 = html.match(re2);
  if (m2 && m2[1]) return m2[1];
  return null;
}

function extractPlayerOptions(html) {
  const idx = html.indexOf("const playerOptions = ");
  if (idx < 0) return null;
  const objStart = html.indexOf("{", idx);
  if (objStart < 0) return null;
  const raw = extractBalanced(html, objStart, "{", "}");
  if (!raw) return null;
  try {
    const cleaned = raw
      .replace(/,\s*\}/g, "}")
      .replace(/,\s*\]/g, "]");
    return JSON.parse(cleaned);
  } catch (e) {
    return null;
  }
}

// Dung chuan ham resolveSingleLink() trong VsmovProvider.kt
async function resolveSingleLink(url, serverTag, epName) {
  if (!url || !url.startsWith("http")) return [];
  const tagPart = serverTag ? ` • ${serverTag}` : "";

  // Nhanh 1: link .m3u8 truc tiep
  if (/\.m3u8/i.test(url)) {
    return [{
      name: "VSMOV",
      title: `VSMOV HD${tagPart} - ${epName}`,
      url: url,
      quality: "Auto",
      headers: { "Referer": MAIN_URL + "/", "User-Agent": UA },
      _priority: url.includes("streamvsmov.com") ? 2 : 1
    }];
  }

  // Nhanh 2: trang embed streamvsmov.com/video/...
  if (url.includes("streamvsmov.com/video/")) {
    const html = await fetchTextSafe(url, { "Referer": MAIN_URL + "/", "User-Agent": UA });
    if (!html) return [];

    const baseUrl = extractJsVar(html, "baseUrl");
    const videoHash = extractJsVar(html, "videoHash");
    const opts = extractPlayerOptions(html);

    let playerSource = null;
    if (opts && opts.enableSignedUrl === true && opts.signedMasterUrl && opts.signedMasterUrl.trim()) {
      playerSource = opts.signedMasterUrl.trim();
    } else if (baseUrl && baseUrl.trim() && videoHash && videoHash.trim()) {
      playerSource = `${baseUrl.replace(/\/+$/, "")}/stream/${videoHash.trim()}/master.m3u8`;
    } else {
      playerSource = extractJsVar(html, "videoSrc");
    }

    if (playerSource && playerSource.startsWith("http")) {
      const subs = [];
      if (opts && Array.isArray(opts.subtitles)) {
        const subOrigin = (baseUrl && baseUrl.trim()) ? baseUrl.replace(/\/+$/, "") : url.split("/video/")[0];
        for (const s of opts.subtitles) {
          if (!s || !s.url) continue;
          let sUrl = String(s.url).trim();
          if (!sUrl.startsWith("http")) {
            sUrl = sUrl.startsWith("/") ? subOrigin + sUrl : subOrigin + "/" + sUrl;
          }
          subs.push({ lang: mapSubLang(s.code, s.name), url: sUrl });
        }
      }

      const head = html.split("</head>")[0] || "";
      const qM = head.match(/(\d{3,4})p|4k/i);
      const qLabel = qM ? (/4k/i.test(qM[0]) ? "4K" : `${qM[1]}p`) : "VIP";

      return [{
        name: "VSMOV",
        title: `VSMOV ${qLabel}${tagPart} - ${epName}`,
        url: playerSource,
        quality: qLabel === "VIP" ? "Auto" : qLabel,
        headers: { "Referer": url, "User-Agent": UA },
        subtitles: subs,
        _priority: 2
      }];
    }

    const urlVarM = html.match(/(?:const|let|var)\s+url\s*=\s*[`'"](https?:\/\/[^`'"]+\.m3u8[^`'"]*)[`'"]/);
    if (urlVarM && urlVarM[1]) {
      return [{
        name: "VSMOV",
        title: `VSMOV VIP${tagPart} - ${epName}`,
        url: urlVarM[1],
        quality: "Auto",
        headers: { "Referer": url, "User-Agent": UA },
        _priority: 2
      }];
    }

    const vSrc = extractJsVar(html, "videoSrc");
    if (vSrc && /\.m3u8/i.test(vSrc)) {
      return [{
        name: "VSMOV",
        title: `VSMOV VIP${tagPart} - ${epName}`,
        url: vSrc,
        quality: "Auto",
        headers: { "Referer": url, "User-Agent": UA },
        _priority: 2
      }];
    }
    return [];
  }

  // Nhanh 3: embed ngoai streamvsmov.com
  const html = await fetchTextSafe(url, { "Referer": MAIN_URL + "/", "User-Agent": UA });
  const m3u8M = html.match(/["'](https?:\/\/[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?)["']/i);
  if (m3u8M && m3u8M[1]) {
    return [{
      name: "VSMOV",
      title: `VSMOV${tagPart} - ${epName}`,
      url: m3u8M[1].replace(/\\\//g, "/"),
      quality: "Auto",
      headers: { "Referer": url, "User-Agent": UA },
      _priority: 1
    }];
  }
  return [];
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
      const res = await fetchJson(`${MAIN_URL}/api/tim-kiem?keyword=${encodeURIComponent(q)}&limit=24`);
      const items = res && Array.isArray(res.items) ? res.items : [];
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

    const [detailApi, pageHtml] = await Promise.all([
      fetchJson(`${MAIN_URL}/api/phim/${best.slug}`),
      fetchTextSafe(`${MAIN_URL}/phim/${best.slug}`)
    ]);

    const serverBuckets = [];
    const embedServers = grabPageServers(pageHtml, "embedEpisodes");
    const m3u8Servers = grabPageServers(pageHtml, "m3u8Episodes");

    for (const srv of m3u8Servers.concat(embedServers)) {
      serverBuckets.push({
        serverName: srv.server_name || "VSMOV",
        items: srv.list.map(ep => ({
          name: ep.name || ep.slug || "Full",
          slug: ep.slug || "",
          m3u8: ep.m3u8 || "",
          embed: ep.embed || ""
        }))
      });
    }

    if (detailApi && Array.isArray(detailApi.episodes)) {
      for (const srv of detailApi.episodes) {
        const list = Array.isArray(srv.server_data) ? srv.server_data : [];
        if (list.length) {
          serverBuckets.push({
            serverName: srv.server_name || "VSMOV",
            items: list.map(ep => ({
              name: ep.name || ep.slug || "Full",
              slug: ep.slug || "",
              m3u8: ep.link_m3u8 || "",
              embed: ep.link_embed || ""
            }))
          });
        }
      }
    }

    const streams = [];
    const seenInput = {};
    const seenOut = {};
    const targetEp = parseInt(episode, 10) || 1;

    for (const bucket of serverBuckets) {
      const tag = serverTagOf(bucket.serverName);
      let picked = null;
      if (!isTv) {
        picked = bucket.items.find(ep => /full/i.test(ep.name)) || bucket.items[0];
      } else {
        picked = bucket.items.find((ep, idx) => extractEpNumber(ep.name, idx) === targetEp)
          || bucket.items.find(ep => extractEpNumber(ep.slug, -1) === targetEp);
      }
      if (!picked) continue;

      const linksToTry = [];
      if (picked.m3u8 && picked.m3u8.startsWith("http")) linksToTry.push(picked.m3u8.trim());
      if (picked.embed && picked.embed.startsWith("http")) linksToTry.push(picked.embed.trim());

      for (const rawLink of linksToTry) {
        if (seenInput[rawLink]) continue;
        seenInput[rawLink] = true;
        const resolved = await resolveSingleLink(rawLink, tag, picked.name || "Full");
        for (const st of resolved) {
          if (!seenOut[st.url]) {
            seenOut[st.url] = true;
            streams.push(st);
          }
        }
      }
    }

    streams.sort((a, b) => (a._priority || 9) - (b._priority || 9));
    return streams.map(s => {
      const out = { name: s.name, title: s.title, url: s.url, quality: s.quality, headers: s.headers };
      if (s.subtitles && s.subtitles.length) out.subtitles = s.subtitles;
      return out;
    });
  } catch (err) {
    console.error("[VSMOV]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}