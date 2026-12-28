'use strict';

// Biography helpers: clean and chunk the bundled, story-style 励志 bios for all
// figures, rotate through the roster without repeating until everyone has been told,
// and keep the online Baike lookup as a fallback for entries without a bundled story.

const BAIKE_URL = 'https://wapbaike.baidu.com/item/';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const BIO_MAX_CHARS = 420;
const CHUNK_MAX_CHARS = 46;
const MS_PER_CHAR = 200;
const MIN_CHUNK_MS = 700;

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', mdash: '—', ndash: '–', middot: '·',
};

function decodeEntities(input) {
  return String(input || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? match : named;
  });
}

function parseBaikeHtml(html) {
  const source = String(html || '');
  const titleMatch = source.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = source.match(/<meta[^>]+name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i)
    || source.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/_百度百科.*$/, '').trim() : '';
  const description = descMatch ? decodeEntities(descMatch[1]).trim() : '';
  return { title, description };
}

function trimToSentence(text, maxChars) {
  const chars = Array.from(text);
  if (chars.length > maxChars) {
    const slice = chars.slice(0, maxChars).join('');
    const ends = ['。', '！', '？', '；'].map((p) => slice.lastIndexOf(p));
    const lastEnd = Math.max(...ends);
    if (lastEnd >= 24) return slice.slice(0, lastEnd + 1);
    return `${slice}。`;
  }
  if (!/[。！？；.!?]$/.test(text)) {
    const ends = ['。', '！', '？', '；'].map((p) => text.lastIndexOf(p));
    const lastEnd = Math.max(...ends);
    if (lastEnd >= 20) return text.slice(0, lastEnd + 1);
    return `${text}。`;
  }
  return text;
}

function cleanBioText(raw) {
  let text = decodeEntities(String(raw || ''));
  text = text.replace(/[\u00a0\u3000]/g, ' ');
  text = text.replace(/\[\d+(?:\s*[-–,，]\s*\d+)*\]/g, '');
  text = text.replace(/\s+/g, ' ').trim();
  text = text.replace(/[.…\s]+$/g, '');
  if (!text) return '';
  return trimToSentence(text, BIO_MAX_CHARS);
}

function splitBioChunks(text, maxLen = CHUNK_MAX_CHARS) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const charLen = (value) => Array.from(value).length;
  const sentences = clean.match(/[^。！？；]+[。！？；]?/g) || [];
  const chunks = [];
  let current = '';

  const flush = () => {
    if (current) chunks.push(current);
    current = '';
  };

  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (charLen(sentence) <= maxLen) {
      if (current && charLen(current + sentence) <= maxLen) current += sentence;
      else {
        flush();
        current = sentence;
      }
      continue;
    }
    flush();
    const clauses = sentence.match(/[^，、：,;]+[，、：,;]?/g) || [sentence];
    let part = '';
    for (const rawClause of clauses) {
      const clause = rawClause.trim();
      if (!clause) continue;
      if (charLen(clause) > maxLen) {
        if (part) {
          chunks.push(part);
          part = '';
        }
        const arr = Array.from(clause);
        for (let i = 0; i < arr.length; i += maxLen) {
          chunks.push(arr.slice(i, i + maxLen).join(''));
        }
        continue;
      }
      if (part && charLen(part + clause) <= maxLen) part += clause;
      else {
        if (part) chunks.push(part);
        part = clause;
      }
    }
    if (part) chunks.push(part);
  }
  flush();
  return chunks.map((chunk) => chunk.trim()).filter(Boolean);
}

function chunkDurationMs(text, msPerChar = MS_PER_CHAR) {
  const count = Array.from(String(text || '').trim()).length;
  return Math.max(MIN_CHUNK_MS, count * Math.max(100, Number(msPerChar) || MS_PER_CHAR));
}

function pickNextScientist(scientists, meta, options = {}) {
  const list = Array.isArray(scientists) ? scientists : [];
  if (!list.length) return null;
  if (options.onlyId) {
    const forced = list.find((item) => item.id === options.onlyId);
    if (forced) return forced;
  }
  const random = options.random || Math.random;
  const told = meta && meta.told && typeof meta.told === 'object' ? meta.told : {};
  const lastId = meta && meta.lastBioId ? meta.lastBioId : '';
  let pool = list.filter((item) => !Object.prototype.hasOwnProperty.call(told, item.id));
  if (!pool.length) {
    let oldest = Infinity;
    for (const item of list) {
      const stamp = Number(told[item.id]) || 0;
      if (stamp < oldest) oldest = stamp;
    }
    pool = list.filter((item) => (Number(told[item.id]) || 0) === oldest);
  }
  if (pool.length > 1 && lastId) {
    const withoutLast = pool.filter((item) => item.id !== lastId);
    if (withoutLast.length) pool = withoutLast;
  }
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index];
}

function markBioTold(meta, id, now = Date.now()) {
  if (!meta || !id) return;
  if (!meta.told || typeof meta.told !== 'object') meta.told = {};
  meta.told[id] = now;
  meta.lastBioId = id;
}

async function fetchOnlineBio(name, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') return null;
  const timeoutMs = Math.max(1000, Number(options.timeoutMs) || 7000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `${BAIKE_URL}${encodeURIComponent(name)}`;
    const response = await fetchImpl(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      },
    });
    if (!response || !response.ok) return null;
    const html = await response.text();
    const { title, description } = parseBaikeHtml(html);
    const text = cleanBioText(description);
    if (!text || text.length < 40 || !description.includes(name)) return null;
    return { text, title, source: 'baike' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function findBio(scientist, cachedText, options = {}) {
  if (!scientist) return null;
  // Curated figures (foreign scientists, historical figures) carry their own hand-written story; never look them up online.
  if (scientist.curated && cachedText) {
    return { text: cleanBioText(cachedText), title: scientist.name, source: 'curated', cached: true };
  }
  if (options.online !== false) {
    const online = await fetchOnlineBio(scientist.name, options);
    if (online && online.text) return { ...online, cached: false };
  }
  if (cachedText) return { text: cleanBioText(cachedText), title: scientist.name, source: 'cache', cached: true };
  return null;
}

module.exports = {
  BAIKE_URL,
  BIO_MAX_CHARS,
  CHUNK_MAX_CHARS,
  MS_PER_CHAR,
  MIN_CHUNK_MS,
  decodeEntities,
  parseBaikeHtml,
  cleanBioText,
  splitBioChunks,
  chunkDurationMs,
  pickNextScientist,
  markBioTold,
  fetchOnlineBio,
  findBio,
};
