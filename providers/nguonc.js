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
    const res = await fetch(url, { headers: headers || { "User-Agent": UA, "Referer": SITE_ORIGIN + "/" } });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

async function fetchTextSafe(url, headers) {
  try {
    const res = await fetch(url, { headers: headers || { "User-Agent": UA, "Referer": SITE_ORIGIN + "/" } });
    if (!res || !res.ok) return "";
    return await res.text();
  } catch (e) {
    return "";
  }
}

async function fetchApiJson(path) {
  for (const base of API_BASES) {
    const data = await fetchJson(base + path, { "User-Agent": UA, "Referer": originOf(base) + "/" });
    if (data && (data.status === "success" || data.items || data.movie)) {
      return { data, origin: originOf(base) };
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
  const idStr = String
