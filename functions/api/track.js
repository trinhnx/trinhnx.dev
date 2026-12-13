import { normalizePath, todayInUtc7 } from '../../src/lib/pageviews.js';
import { isLimited } from '../../src/lib/limits.js';

const MAX_BODY_BYTES = 4096;
const MAX_ROWS_PER_DAY = 2000;

const INCREMENT = 'UPDATE pageviews SET count = count + 1 WHERE date = ? AND path = ? AND country = ?';
const INSERT = 'INSERT OR IGNORE INTO pageviews (date, path, country, count) VALUES (?, ?, ?, 1)';
const COUNT_DAY_ROWS = 'SELECT COUNT(*) AS rows FROM pageviews WHERE date = ?';
const BUMP_TOTAL = 'UPDATE totals SET total = total + 1 WHERE id = 1';
const TOTAL = 'SELECT total FROM totals WHERE id = 1';

function headers() {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}

function isExcluded(path) {
  return path === '/stats' || path === '/404' || path.startsWith('/404.');
}

// Reads the request body with a hard byte cap, so a huge body is never fully buffered.
async function readBody(request) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  if (!request.body) return '';

  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

/**
 * Record one pageview. Returns the normalized path that was counted,
 * or null when nothing was written. New (date, path, country) rows are
 * capped per day so an anonymous client cannot grow the table without
 * bound; known rows always keep counting.
 */
export async function trackPage({ db, country, path, date }) {
  const normalized = normalizePath(path);
  if (normalized === '/' && String(path).trim() === '') return null;
  if (isExcluded(normalized)) return null;

  const safeCountry = /^[A-Z]{2}$/.test(country || '') ? country : 'XX';

  const update = await db.prepare(INCREMENT).bind(date, normalized, safeCountry).run();
  let counted = (update?.meta?.changes ?? 0) > 0;

  if (!counted) {
    const row = await db.prepare(COUNT_DAY_ROWS).bind(date).first();
    if ((row?.rows ?? 0) < MAX_ROWS_PER_DAY) {
      await db.prepare(INSERT).bind(date, normalized, safeCountry).run();
      counted = true;
    }
  }

  if (counted) await db.prepare(BUMP_TOTAL).run();
  return counted ? normalized : null;
}

async function totalViews(db) {
  const row = await db.prepare(TOTAL).first();
  return row?.total ?? 0;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const h = headers();

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({}), { status: 405, headers: h });
  }

  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) {
    return new Response(JSON.stringify({}), { status: 403, headers: h });
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (await isLimited(env, 'TRACK_LIMITER', `track:${ip}`)) {
    return new Response(JSON.stringify({}), { status: 200, headers: h });
  }

  try {
    let path = null;
    const body = await readBody(request);
    if (body) {
      try {
        const parsed = JSON.parse(body);
        if (parsed && typeof parsed.path === 'string') path = parsed.path;
      } catch {
        // invalid JSON: nothing to count
      }
    }

    if (path !== null) {
      await trackPage({
        db: env.DB,
        country: request.headers.get('CF-IPCountry') || '',
        path,
        date: todayInUtc7(),
      });
    }

    const total = await totalViews(env.DB);
    return new Response(JSON.stringify({ total }), { status: 200, headers: h });
  } catch (error) {
    console.error('track failed:', error);
    return new Response(JSON.stringify({}), { status: 200, headers: h });
  }
}
