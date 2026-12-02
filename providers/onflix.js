const DEFAULT_MAIN_URL = "https://onflix.lat";
const STATUS_PAGE = "https://onflixstatus.com";
const API_URL = "https://k8s.onflixcdn.com/api";
const UA = "Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36";

const DEAD_HOSTS = ["ss.onflixstream.site", "vip.opstream90.com"];
const SRC_PRIORITY = ["pa", "sn", "nc", "op"];
const AUDIO_ORDER = ["vietsub", "thuyet_minh", "long_tieng"];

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

function originOf(url) {
  const m = String(url || "").match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : DEFAULT_MAIN_URL;
}

function isHostUsable(url) {
  if (!url || !String(url).startsWith("http")) return false;
  const low = String(url).toLowerCase();
  return !DEAD_HOSTS.some(h => low.includes(h));
}

function isJunkTsHost(url) {
  return /amass\d+\.top|hihihoho\d+\.top/i.test(String(url || ""));
}

function audioKeyOf(type) {
  return String(type || "").toLowerCase().trim();
}

function audioLabelOf(type) {
  const k = audioKeyOf(type);
  if (k.includes("thuyet")) return "Thuyết Minh";
  if (k.includes("long")) return "Lồng Tiếng";
  if (k.includes("vietsub") || k === "") return "Vietsub";
  return String(type || "Vietsub").trim();
}

function extractEpisodeNum(name) {
  const digits = String(name || "").replace(/\D+/g, "");
  return digits ? parseInt(digits, 10) : null;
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
    const res = await fetch(url, { headers: headers || { "User-Agent": UA, "Referer": DEFAULT_MAIN_URL + "/" } });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function fetchTextSafe(url, headers) {
  try {
    const res = await fetch(url, { headers: headers || { "User-Agent": UA, "Referer": DEFAULT_MAIN_URL + "/" } });
    if (!res || !res.ok) return "";
    return await res.text();
  } catch (e) {
    return "";
  }
}

async function getBaseUrl() {
  if (cachedBaseUrl) return cachedBaseUrl;
  let resolved = DEFAULT_MAIN_URL;
  const html = await fetchTextSafe(STATUS_PAGE, { "User-Agent": UA });
  const m = html.match(/property=["']og:url["']\s+content=["'](https?:\/\/[^"']+)["']/i)
    || html.match(/content=["'](https?:\/\/[^"']+)["']\s+property=["']og:url["']/i)
    || html.match(/href=["'](https?:\/\/(?:www\.)?onflix\.[a-z0-9.-]+)["']/i);
  if (m && m[1] && m[1].startsWith("http")) {
    resolved = m[1].replace(/\/+$/, "");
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
  const itemName = normText(item.title || item.name);
  const itemOrig = normText(item.original_title || item.origin_name);
  const targets = [meta.viTitle, meta.enTitle, meta.origTitle].map(normText).filter(Boolean);

  for (const t of targets) {
    if (itemName === t || itemOrig === t) score += 100;
    else if (itemName.includes(t) || itemOrig.includes(t) || (itemName && t.includes(itemName))) score += 45;
  }

  if (isTv && season > 1) {
    const sRegex = new RegExp(`(phan|season|mua|s)\\s*0?${season}\\b`, "i");
    if (sRegex.test(itemName) || sRegex.test(itemOrig)) score += 35;
  }

  const rawType = String(item.type || "").toLowerCase();
  const itemIsMovie = rawType.includes("phim-le");
  if (!isTv && itemIsMovie) score += 20;
  if (isTv && !itemIsMovie) score += 20;

  if (meta.year && item.year) {
    const diff = Math.abs(parseInt(item.year, 10) - meta.year);
    if (diff === 0) score += 25;
    else if (diff === 1) score += 10;
  }
  return score;
}

// Dung chuan ham extractDevalue() cua Onflix (Next.js __next_f.push)
function extractDevalue(html) {
  let out = "";
  let idx = 0;
  const marker = '__next_f.push([1,"';
  while (true) {
    const start = html.indexOf(marker, idx);
    if (start === -1) break;
    const contentStart = start + marker.length;
    const end = html.indexOf('"])', contentStart);
    if (end === -1) break;
    out += html.slice(contentStart, end);
    idx = end + 3;
  }
  return out
    .replace(/\\\\/g, "\\")
    .replace(/\\"/g, "\"")
    .replace(/\\\//g, "/")
    .replace(/\\n/g, "\n");
}

// Dung chuan ham parseEpisodeRecords() cua Onflix
function parseEpisodeRecords(payload) {
  const records = [];
  const re = /"id":((?:"[^"]*")|\d+),"image_url":(?:"[^"]*"|null),"link_embed":(?:"([^"]*)"|null),"link_m3u8":(?:"([^"]*)"|null),"name":"([^"]*)","server_name":"([^"]*)","slug":"([^"]*)","src":"([^"]*)","type":"([^"]*)"/g;
  let m;
  while ((m = re.exec(payload)) !== null) {
    records.push({
      id: String(m[1] || "").replace(/^"|"$/g, ""),
      link_embed: m[2] || "",
      link_m3u8: m[3] || "",
      name: m[4] || "",
      server_name: m[5] || "",
      slug: m[6] || "",
      src: m[7] || "",
      type: m[8] || ""
    });
  }
  return records;
}

function extractM3u8FromPhimapi(linkEmbed) {
  if (!linkEmbed || !String(linkEmbed).includes("player.phimapi.com/player/")) return null;
  const m = String(linkEmbed).match(/[?&]url=([^&]+)/i);
  if (!m) return null;
  try {
    const decoded = decodeURIComponent(m[1]);
    return decoded.startsWith("http") && decoded.includes(".m3u8") ? decoded : null;
  } catch (e) {
    return null;
  }
}

async function resolveStreamcDirect(embedUrl, mainUrl) {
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
        referrer: mainUrl + "/",
        frame_origins: [mainUrl]
      })
    });
    if (!bootRes || !bootRes.ok) return null;
    const bootJson = await bootRes.json();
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
        frame_origins: [mainUrl]
      })
    });
    if (!issueRes || !issueRes.ok) return null;
    const issueJson = await issueRes.json();
    const playlistUrl = issueJson && typeof issueJson.playlist === "string" ? issueJson.playlist : null;
    if (!playlistUrl || !playlistUrl.startsWith("http")) return null;

    const body = (await fetchTextSafe(playlistUrl, linkHeaders)).trim();
    if (!body.startsWith("#EXTM3U") || body.includes("#ENC-AESGCM")) return null;

    return { url: playlistUrl, headers: linkHeaders };
  } catch (e) {
    return null;
  }
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const [meta, baseUrl] = await Promise.all([getMeta(tmdbId, mediaType), getBaseUrl()]);
    if (!meta) return [];

    const hdrs = { "User-Agent": UA, "Referer": baseUrl + "/" };
    const queries = [];
    for (const q of [meta.viTitle, meta.enTitle, meta.origTitle]) {
      if (q && queries.indexOf(q) === -1) queries.push(q);
    }

    const seen = {};
    const candidates = [];
    for (const q of queries) {
      const res = await fetchJson(`${API_URL}/search?q=${encodeURIComponent(q)}`, hdrs);
      const movies = res && Array.isArray(res.movies) ? res.movies : [];
      for (const m of movies) {
        if (m.slug && !seen[m.slug]) {
          seen[m.slug] = true;
          candidates.push(m);
        }
      }
      if (candidates.length >= 12) break;
    }

    if (!candidates.length) return [];

    candidates.sort((a, b) => scoreItem(b, meta, isTv, season) - scoreItem(a, meta, isTv, season));
    const best = candidates[0];
    if (scoreItem(best, meta, isTv, season) < 35) return [];

    const html = await fetchTextSafe(`${baseUrl}/phim/${best.slug}`, hdrs);
    if (!html) return [];

    const payload = extractDevalue(html);
    const allRecords = parseEpisodeRecords(payload);
    if (!allRecords.length) return [];

    const targetEp = parseInt(episode, 10) || 1;
    let matched = [];

    if (!isTv) {
      matched = allRecords.filter(r => /full/i.test(r.name) || extractEpisodeNum(r.name) === null || extractEpisodeNum(r.name) === 1);
      if (!matched.length) matched = allRecords.slice(0, 8);
    } else {
      matched = allRecords.filter(r => extractEpisodeNum(r.name) === targetEp || extractEpisodeNum(r.slug) === targetEp);
    }

    matched.sort((a, b) => {
      const aa = AUDIO_ORDER.indexOf(audioKeyOf(a.type));
      const ab = AUDIO_ORDER.indexOf(audioKeyOf(b.type));
      const ra = aa < 0 ? 99 : aa;
      const rb = ab < 0 ? 99 : ab;
      if (ra !== rb) return ra - rb;
      const sa = SRC_PRIORITY.indexOf(String(a.src || "").toLowerCase());
      const sb = SRC_PRIORITY.indexOf(String(b.src || "").toLowerCase());
      return (sa < 0 ? 99 : sa) - (sb < 0 ? 99 : sb);
    });

    const cleanStreams = [];
    const fallbackStreams = [];
    const seenUrls = {};

    for (const rec of matched) {
      const audioLbl = audioLabelOf(rec.type);
      const srvName = rec.server_name ? `${audioLbl} (${rec.server_name})` : audioLbl;
      const epLbl = rec.name || "Full";

      let direct = isHostUsable(rec.link_m3u8) ? rec.link_m3u8 : null;
      if (!direct) {
        const fromPhimapi = extractM3u8FromPhimapi(rec.link_embed);
        if (isHostUsable(fromPhimapi)) direct = fromPhimapi;
      }

      if (direct && !seenUrls[direct]) {
        seenUrls[direct] = true;
        const item = {
          name: "Onflix",
          title: `${srvName} - ${epLbl}`,
          url: direct,
          quality: "Auto",
          headers: hdrs
        };
        if (isJunkTsHost(direct)) fallbackStreams.push(item);
        else cleanStreams.push(item);
        continue;
      }

      if (rec.link_embed && rec.link_embed.includes("streamc.xyz")) {
        const sc = await resolveStreamcDirect(rec.link_embed, baseUrl);
        if (sc && !seenUrls[sc.url]) {
          seenUrls[sc.url] = true;
          cleanStreams.push({
            name: "Onflix",
            title: `${srvName} - ${epLbl}`,
            url: sc.url,
            quality: "Auto",
            headers: sc.headers
          });
        }
      }
    }

    return cleanStreams.concat(fallbackStreams);
  } catch (err) {
    console.error("[Onflix]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}