const MAIN_URL = "https://phimlongtieng.link";
const DEFAULT_BASE_URL = "https://www.1phim22.com";
const PROXY_PREFIX = "https://proxy.corsfix.com/?";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const ABYSS_HOSTS = [
  "abysscdn.com", "abyssplayer.com", "abyss.ahay.stream",
  "playhydrax.com", "zplayer.io", "iamcdn.net", "short.ink", "short.icu", "player-cdn.com"
];

let cachedBaseUrl = null;

// ===================== CRYPTO: SHA-512 + HMAC + PBKDF2 + AES-256-CBC =====================
const MASK64 = 0xffffffffffffffffn;
const SHA512_H = [];
const SHA512_K = [];
const AES_SBOX = new Uint8Array(256);
const AES_INV_SBOX = new Uint8Array(256);

(function initCryptoTables() {
  const primes = [];
  for (let n = 2; primes.length < 80; n++) {
    let ok = true;
    for (let d = 2; d * d <= n; d++) {
      if (n % d === 0) { ok = false; break; }
    }
    if (ok) primes.push(n);
  }

  function isqrt(n) {
    let x = 1n << 66n;
    while (true) {
      const y = (x + n / x) >> 1n;
      if (y >= x) break;
      x = y;
    }
    while ((x + 1n) * (x + 1n) <= n) x++;
    while (x * x > n) x--;
    return x;
  }

  function icbrt(n) {
    let x = 1n << 68n;
    while (true) {
      const y = (2n * x + n / (x * x)) / 3n;
      if (y >= x) break;
      x = y;
    }
    while ((x + 1n) * (x + 1n) * (x + 1n) <= n) x++;
    while (x * x * x > n) x--;
    return x;
  }

  for (let i = 0; i < 8; i++) {
    SHA512_H.push(isqrt(BigInt(primes[i]) << 128n) & MASK64);
  }
  for (let i = 0; i < 80; i++) {
    SHA512_K.push(icbrt(BigInt(primes[i]) << 192n) & MASK64);
  }

  const rotl8 = (x, s) => ((x << s) | (x >>> (8 - s))) & 0xff;
  let p = 1, q = 1;
  AES_SBOX[0] = 0x63;
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x1b : 0)) & 0xff;
    q ^= q << 1; q ^= q << 2; q ^= q << 4;
    q = (q ^ (q & 0x80 ? 0x09 : 0)) & 0xff;
    AES_SBOX[p] = q ^ rotl8(q, 1) ^ rotl8(q, 2) ^ rotl8(q, 3) ^ rotl8(q, 4) ^ 0x63;
  } while (p !== 1);
  for (let i = 0; i < 256; i++) AES_INV_SBOX[AES_SBOX[i]] = i;
})();

function utf8ToBytes(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) {
      out.push(c);
    } else if (c < 0x800) {
      out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    } else if ((c & 0xfc00) === 0xd800 && i + 1 < str.length && (str.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      const cp = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(++i) & 0x3ff));
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function bytesToUtf8(bytes) {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++], b2 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++], b2 = bytes[i++], b3 = bytes[i++];
      let cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 | (cp >> 10), 0xdc00 | (cp & 0x3ff));
    }
  }
  return out;
}

function hexToBytes(hex) {
  const clean = String(hex || "").trim();
  const out = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.substr(i * 2, 2), 16) || 0;
  }
  return out;
}

function base64ToBytes(b64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const s = String(b64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  const out = [];
  for (let i = 0; i < s.length; i += 4) {
    const a = chars.indexOf(s.charAt(i));
    const b = chars.indexOf(s.charAt(i + 1));
    const c = chars.indexOf(s.charAt(i + 2));
    const d = chars.indexOf(s.charAt(i + 3));
    if (a < 0 || b < 0) break;
    const n = (a << 18) | (b << 12) | ((c >= 0 ? c : 0) << 6) | (d >= 0 ? d : 0);
    out.push((n >> 16) & 0xff);
    if (s.charAt(i + 2) !== "=" && c >= 0) out.push((n >> 8) & 0xff);
    if (s.charAt(i + 3) !== "=" && d >= 0) out.push(n & 0xff);
  }
  return new Uint8Array(out);
}

function concatBytes(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function rotr64(x, n) {
  return ((x >> n) | (x << (64n - n))) & MASK64;
}

function sha512(msg) {
  const bitLen = BigInt(msg.length) * 8n;
  const rem = (msg.length + 17) % 128;
  const padZero = rem === 0 ? 0 : 128 - rem;
  const padded = new Uint8Array(msg.length + 1 + padZero + 16);
  padded.set(msg, 0);
  padded[msg.length] = 0x80;
  for (let i = 0; i < 8; i++) {
    padded[padded.length - 1 - i] = Number((bitLen >> BigInt(i * 8)) & 0xffn);
  }

  let h0 = SHA512_H[0], h1 = SHA512_H[1], h2 = SHA512_H[2], h3 = SHA512_H[3];
  let h4 = SHA512_H[4], h5 = SHA512_H[5], h6 = SHA512_H[6], h7 = SHA512_H[7];
  const w = new Array(80);

  for (let off = 0; off < padded.length; off += 128) {
    for (let i = 0; i < 16; i++) {
      let v = 0n;
      const base = off + i * 8;
      for (let b = 0; b < 8; b++) v = (v << 8n) | BigInt(padded[base + b]);
      w[i] = v;
    }
    for (let i = 16; i < 80; i++) {
      const s0 = rotr64(w[i - 15], 1n) ^ rotr64(w[i - 15], 8n) ^ (w[i - 15] >> 7n);
      const s1 = rotr64(w[i - 2], 19n) ^ rotr64(w[i - 2], 61n) ^ (w[i - 2] >> 6n);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & MASK64;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 80; i++) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ ((~e & MASK64) & g);
      const t1 = (h + S1 + ch + SHA512_K[i] + w[i]) & MASK64;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) & MASK64;
      h = g; g = f; f = e; e = (d + t1) & MASK64;
      d = c; c = b; b = a; a = (t1 + t2) & MASK64;
    }

    h0 = (h0 + a) & MASK64; h1 = (h1 + b) & MASK64; h2 = (h2 + c) & MASK64; h3 = (h3 + d) & MASK64;
    h4 = (h4 + e) & MASK64; h5 = (h5 + f) & MASK64; h6 = (h6 + g) & MASK64; h7 = (h7 + h) & MASK64;
  }

  const out = new Uint8Array(64);
  const hs = [h0, h1, h2, h3, h4, h5, h6, h7];
  for (let i = 0; i < 8; i++) {
    for (let b = 0; b < 8; b++) {
      out[i * 8 + (7 - b)] = Number((hs[i] >> BigInt(b * 8)) & 0xffn);
    }
  }
  return out;
}

function hmacSha512(keyBytes, msgBytes) {
  let k = keyBytes.length > 128 ? sha512(keyBytes) : keyBytes;
  const ipad = new Uint8Array(128);
  const opad = new Uint8Array(128);
  for (let i = 0; i < 128; i++) {
    const b = i < k.length ? k[i] : 0;
    ipad[i] = b ^ 0x36;
    opad[i] = b ^ 0x5c;
  }
  return sha512(concatBytes(opad, sha512(concatBytes(ipad, msgBytes))));
}

function pbkdf2HmacSha512(passBytes, saltBytes, iterations, dkLen) {
  const block1 = new Uint8Array([0, 0, 0, 1]);
  let u = hmacSha512(passBytes, concatBytes(saltBytes, block1));
  const t = new Uint8Array(u);
  for (let i = 1; i < iterations; i++) {
    u = hmacSha512(passBytes, u);
    for (let j = 0; j < dkLen; j++) t[j] ^= u[j];
  }
  return t.slice(0, dkLen);
}

function gmul(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p;
}

function expandKey256(key) {
  const rcon = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40];
  const w = new Uint8Array(240);
  w.set(key, 0);
  for (let i = 8; i < 60; i++) {
    let t0 = w[(i - 1) * 4], t1 = w[(i - 1) * 4 + 1], t2 = w[(i - 1) * 4 + 2], t3 = w[(i - 1) * 4 + 3];
    if (i % 8 === 0) {
      const tmp = t0;
      t0 = AES_SBOX[t1] ^ rcon[(i / 8) - 1];
      t1 = AES_SBOX[t2];
      t2 = AES_SBOX[t3];
      t3 = AES_SBOX[tmp];
    } else if (i % 8 === 4) {
      t0 = AES_SBOX[t0]; t1 = AES_SBOX[t1]; t2 = AES_SBOX[t2]; t3 = AES_SBOX[t3];
    }
    w[i * 4] = w[(i - 8) * 4] ^ t0;
    w[i * 4 + 1] = w[(i - 8) * 4 + 1] ^ t1;
    w[i * 4 + 2] = w[(i - 8) * 4 + 2] ^ t2;
    w[i * 4 + 3] = w[(i - 8) * 4 + 3] ^ t3;
  }
  return w;
}

function aes256DecryptBlock(block, rk) {
  const s = new Uint8Array(block);
  const addRK = r => {
    const base = r * 16;
    for (let i = 0; i < 16; i++) s[i] ^= rk[base + i];
  };
  const invShift = () => {
    let t = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = t;
    t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t;
    t = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = t;
  };
  const invSub = () => {
    for (let i = 0; i < 16; i++) s[i] = AES_INV_SBOX[s[i]];
  };
  const invMix = () => {
    for (let c = 0; c < 4; c++) {
      const i = c * 4;
      const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
      s[i] = gmul(a0, 14) ^ gmul(a1, 11) ^ gmul(a2, 13) ^ gmul(a3, 9);
      s[i + 1] = gmul(a0, 9) ^ gmul(a1, 14) ^ gmul(a2, 11) ^ gmul(a3, 13);
      s[i + 2] = gmul(a0, 13) ^ gmul(a1, 9) ^ gmul(a2, 14) ^ gmul(a3, 11);
      s[i + 3] = gmul(a0, 11) ^ gmul(a1, 13) ^ gmul(a2, 9) ^ gmul(a3, 14);
    }
  };

  addRK(14);
  for (let r = 13; r >= 1; r--) {
    invShift();
    invSub();
    addRK(r);
    invMix();
  }
  invShift();
  invSub();
  addRK(0);
  return s;
}

function cryptoJSAesDecrypt(passphrase, encryptedJsonStr) {
  try {
    const raw = String(encryptedJsonStr || "").trim();
    if (!raw.startsWith("{")) return null;
    const data = JSON.parse(raw);
    if (!data || !data.ciphertext || !data.salt || !data.iv) return null;

    const saltBytes = hexToBytes(data.salt);
    const ivBytes = hexToBytes(data.iv);
    const ctBytes = base64ToBytes(data.ciphertext);
    if (ctBytes.length === 0 || ctBytes.length % 16 !== 0 || ivBytes.length !== 16) return null;

    const key = pbkdf2HmacSha512(utf8ToBytes(passphrase), saltBytes, 999, 32);
    const rk = expandKey256(key);
    const out = new Uint8Array(ctBytes.length);
    let prev = ivBytes;

    for (let off = 0; off < ctBytes.length; off += 16) {
      const block = ctBytes.slice(off, off + 16);
      const dec = aes256DecryptBlock(block, rk);
      for (let j = 0; j < 16; j++) out[off + j] = dec[j] ^ prev[j];
      prev = block;
    }

    const pad = out[out.length - 1];
    if (pad < 1 || pad > 16) return null;
    return bytesToUtf8(out.slice(0, out.length - pad));
  } catch (e) {
    return null;
  }
}

// ===================== HELPERS & METADATA =====================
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

function fixUrl(url, base) {
  if (!url) return "";
  const u = String(url).trim();
  if (/^https?:\/\//i.test(u)) return u;
  if (u.startsWith("//")) return "https:" + u;
  return u.startsWith("/") ? base + u : base + "/" + u;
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
  let resolved = DEFAULT_BASE_URL;
  const attempts = [
    { url: PROXY_PREFIX + MAIN_URL, headers: { "Origin": "http://localhost:3000", "User-Agent": UA } },
    { url: MAIN_URL, headers: { "User-Agent": UA } }
  ];
  for (const a of attempts) {
    const html = await fetchTextSafe(a.url, a.headers);
    if (!html) continue;
    const canM = html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["'](https?:\/\/[^/"']+)/i)
      || html.match(/<meta[^>]*property=["']og:url["'][^>]*content=["'](https?:\/\/[^/"']+)/i);
    if (canM && canM[1] && !canM[1].includes("phimlongtieng.link")) {
      resolved = canM[1].replace(/\/+$/, "");
      break;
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

// ===================== SCRAPER LOGIC =====================
function parseSearchCards(html, base) {
  const cards = [];
  const seen = {};
  const listMatch = html.match(/<ul[^>]*class=["'][^"']*list-film[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
  const scope = listMatch ? listMatch[1] : html;
  const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi;
  let m;

  while ((m = liRe.exec(scope)) !== null) {
    const block = m[1];
    const titleM = block.match(/<(?:h4|div)[^>]*class=["'][^"']*name[^"']*["'][^>]*>[\s\S]*?<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!titleM) continue;
    const link = fixUrl(titleM[1], base);
    const title = decodeHtml(titleM[2]);
    if (!link || !title || seen[link]) continue;

    const stM = block.match(/<div[^>]*class=["'][^"']*status[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const status = stM ? decodeHtml(stM[1]) : "";
    const isSeries = /tập/i.test(status) || (status.includes("/") && !/full/i.test(status));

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

function extractTrailerDecrypt(html) {
  const re = /function\s+trailer\s*\(\s*\)\s*\{\s*return\s+CryptoJSAesDecrypt\(\s*'Encrypt'\s*,\s*`([^`]*)`\s*\)\s*;\s*\}/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const dec = cryptoJSAesDecrypt("Encrypt", m[1]);
    if (dec) return dec;
  }
  return null;
}

function buildStreamHeaders(url, baseUrl, referer) {
  const low = String(url || "").toLowerCase();
  if (low.includes("ibyteimg.com") || low.includes("tiktokcdn.")) {
    return { "User-Agent": UA };
  }
  return { "User-Agent": UA, "Origin": baseUrl, "Referer": referer };
}

async function resolveServerTarget(targetUrl, serverName, baseUrl, playerPageUrl) {
  if (!targetUrl || isAbyssUrl(targetUrl)) return [];
  const fullUrl = fixUrl(targetUrl, baseUrl);
  const streams = [];

  if (/\.(m3u8|mp4)(\?|$)/i.test(fullUrl)) {
    streams.push({
      name: "Phim Đỉnh Cao",
      title: serverName,
      url: fullUrl,
      quality: "Auto",
      headers: buildStreamHeaders(fullUrl, baseUrl, playerPageUrl)
    });
    return streams;
  }

  // LoadVid / PriSave: lay videoUrl truc tiep neu co
  if (/^https?:\/\/(?:[a-z0-9-]+\.)*(?:loadvid|prisave)\.[a-z]{2,10}\/videos\/play\/[A-Za-z0-9_-]+\/?$/i.test(fullUrl)) {
    const lvHtml = await fetchTextSafe(fullUrl, { "User-Agent": UA, "Referer": playerPageUrl });
    const vMatch = lvHtml.match(/videoUrl:\s*'([^']*)'/);
    if (vMatch && vMatch[1] && vMatch[1].startsWith("http")) {
      streams.push({
        name: "Phim Đỉnh Cao",
        title: serverName,
        url: vMatch[1],
        quality: "Auto",
        headers: buildStreamHeaders(vMatch[1], baseUrl, fullUrl)
      });
    }
    return streams;
  }

  // Trang play2 chua CryptoJSAesDecrypt lop thu 2
  const p2Html = await fetchTextSafe(fullUrl, { "User-Agent": UA, "Referer": playerPageUrl });
  if (!p2Html) return streams;

  const decLink = extractTrailerDecrypt(p2Html);
  if (decLink && !isAbyssUrl(decLink) && decLink.startsWith("http")) {
    streams.push({
      name: "Phim Đỉnh Cao",
      title: serverName,
      url: decLink,
      quality: "Auto",
      headers: buildStreamHeaders(decLink, baseUrl, fullUrl)
    });
    return streams;
  }

  const directM = p2Html.match(/["'](https?:\/\/[^"'\\\s]+\.(?:m3u8|mp4)(?:\?[^"'\\\s]*)?)["']/i);
  if (directM && directM[1]) {
    const clean = directM[1].replace(/\\\//g, "/");
    streams.push({
      name: "Phim Đỉnh Cao",
      title: serverName,
      url: clean,
      quality: "Auto",
      headers: buildStreamHeaders(clean, baseUrl, fullUrl)
    });
  }

  return streams;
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

    const cards = [];
    const seen = {};
    for (const q of queries) {
      const slugQ = normText(q).replace(/\s+/g, "-");
      if (!slugQ) continue;
      const html = await fetchTextSafe(`${baseUrl}/search/${encodeURIComponent(slugQ)}/`, hdrs);
      for (const c of parseSearchCards(html, baseUrl)) {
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
    const aRe = /<a([^>]*)href=["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi;
    let am;
    while ((am = aRe.exec(detailHtml)) !== null) {
      const attrs = (am[1] + " " + am[3]).toLowerCase();
      if (/lock|disable|coming|soon|chua-chieu|sap-chieu/.test(attrs)) continue;
      const href = fixUrl(am[2], baseUrl);
      const label = decodeHtml(am[4]);
      if (/xem-phim|tap-\d+/i.test(href) || /^tập\s*\d+|^full$/i.test(label)) {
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

    const playerPath = extractTrailerDecrypt(watchHtml);
    if (!playerPath) return [];
    const playerPageUrl = fixUrl(playerPath, baseUrl);

    const playerHtml = await fetchTextSafe(playerPageUrl, { "User-Agent": UA, "Referer": watchUrl });
    if (!playerHtml) return [];

    const funcToUrl = {};
    const funcRe = /function\s+([a-zA-Z0-9_]+)\s*\(\)\s*\{\s*return\s+CryptoJSAesDecrypt\(\s*'([^']+)'\s*,\s*`([^`]+)`\s*\)\s*;?\s*\}/g;
    let fm;
    while ((fm = funcRe.exec(playerHtml)) !== null) {
      const dec = cryptoJSAesDecrypt(fm[2], fm[3]);
      if (dec) funcToUrl[fm[1]] = dec;
    }

    const varToUrl = {};
    const dictRe = /'([^']+)'\.split\('\|'\)/g;
    let dm;
    while ((dm = dictRe.exec(playerHtml)) !== null) {
      const words = dm[1].split("|");
      const fn = words.find(w => Boolean(funcToUrl[w]));
      if (fn) {
        const vn = words.find(w => w && w !== "var" && w !== fn);
        if (vn) varToUrl[vn] = funcToUrl[fn];
      }
    }

    const assignRe = /var\s+([a-zA-Z0-9_]+)\s*=\s*([a-zA-Z0-9_]+)\(\)\s*;/g;
    let asM;
    while ((asM = assignRe.exec(playerHtml)) !== null) {
      if (funcToUrl[asM[2]]) varToUrl[asM[1]] = funcToUrl[asM[2]];
    }

    const targets = [];
    const seenTargets = {};

    const btnRe = /<span[^>]*class=["'][^"']*vb_btnt-primary[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi;
    let bm;
    let idx = 1;
    while ((bm = btnRe.exec(playerHtml)) !== null) {
      const fullTag = bm[0];
      const srvName = decodeHtml(bm[1]) || `Server ${idx}`;
      idx++;
      const onClickM = fullTag.match(/onclick=["'][^"']*\(([^)]+)\)["']/i);
      if (onClickM) {
        const arg = onClickM[1].replace(/['"\s]/g, "");
        const u = varToUrl[arg] || funcToUrl[arg];
        if (u && !seenTargets[u]) {
          seenTargets[u] = true;
          targets.push({ name: srvName, url: u });
        }
      }
    }

    if (!targets.length) {
      let sIdx = 1;
      for (const k of Object.keys(funcToUrl)) {
        const u = funcToUrl[k];
        if (u && !seenTargets[u]) {
          seenTargets[u] = true;
          targets.push({ name: `S${sIdx++}`, url: u });
        }
      }
    }

    const streams = [];
    const seenOut = {};
    for (const t of targets) {
      const found = await resolveServerTarget(t.url, t.name, baseUrl, playerPageUrl);
      for (const st of found) {
        if (!seenOut[st.url]) {
          seenOut[st.url] = true;
          streams.push(st);
        }
      }
    }

    return streams;
  } catch (err) {
    console.error("[PhimDinhCao]", err);
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
} else {
  globalThis.getStreams = getStreams;
}