import { normalizePath, todayInUtc7 } from '../../src/lib/pageviews.js';

const UPSERT = `INSERT INTO pageviews (date, path, country, count) VALUES (?, ?, ?, 1)
  ON CONFLICT(date, path, country) DO UPDATE SET count = count + 1`;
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

/**
 * Record one pageview. Returns the normalized path that was counted,
 * or null when nothing was written.
 */
export async function trackPage({ db, country, path, date }) {
  const normalized = normalizePath(path);
  if (normalized === '/' && String(path).trim() === '') return null;
  if (isExcluded(normalized)) return null;

  const safeCountry = /^[A-Z]{2}$/.test(country || '') ? country : 'XX';
  await db.batch([
    db.prepare(UPSERT).bind(date, normalized, safeCountry),
    db.prepare(BUMP_TOTAL),
  ]);
  return normalized;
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

  try {
    let path = null;
    try {
      const body = await request.json();
      if (body && typeof body.path === 'string') path = body.path;
    } catch {
      // no/invalid JSON body: nothing to count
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
