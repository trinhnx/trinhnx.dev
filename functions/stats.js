import { monthStart, todayInUtc7, weekStart } from '../src/lib/pageviews.js';
import { isLimited } from '../src/lib/limits.js';

const MIN_KEY_LENGTH = 16;
const AUTH_FAILURE_DELAY_MS = 400;

const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
};

const AUTH_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'WWW-Authenticate': 'Basic realm="stats", charset="UTF-8"',
};

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseBasicPassword(header) {
  if (typeof header !== 'string' || !header.startsWith('Basic ')) return null;
  try {
    const decoded = atob(header.slice(6));
    const idx = decoded.indexOf(':');
    return idx === -1 ? null : decoded.slice(idx + 1);
  } catch {
    return null;
  }
}

// Constant-time-ish comparison: both sides are hashed to a fixed length first.
async function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || b === '') return false;
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

function daysAgo(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

const sum = (row, key) => (row && typeof row[key] === 'number' ? row[key] : 0);

function table(rows, renderRow) {
  if (!rows.length) return '<tr><td colspan="2">No data</td></tr>';
  return rows.map(renderRow).join('');
}

function renderPage({ today, total, todayViews, weekViews, monthViews, daily, topPages, topCountries }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Stats | trinhnx.dev</title>
<style>
  body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-width: 860px; margin: 2rem auto; padding: 0 1rem; background: #111; color: #eee; }
  a { color: #eee; }
  .top { margin-bottom: .5rem; }
  .top a { text-decoration: none; border-bottom: 1px dotted #555; }
  h1, h2 { font-weight: 600; }
  .cards { display: flex; gap: 1rem; flex-wrap: wrap; }
  .card { border: 1px solid #333; border-radius: 8px; padding: .75rem 1rem; min-width: 120px; }
  .card b { display: block; font-size: 1.4rem; }
  table { border-collapse: collapse; width: 100%; margin: .5rem 0 1.5rem; }
  td, th { text-align: left; padding: .25rem .5rem; border-bottom: 1px solid #222; }
  td:last-child, th:last-child { text-align: right; }
  .muted { color: #888; }
</style>
</head>
<body>
<nav class="top"><a href="/">← trinhnx.dev</a></nav>
<h1>trinhnx.dev stats</h1>
<p class="muted">Today: ${escapeHtml(today)} (UTC+7)</p>
<div class="cards">
  <div class="card">Total<b>${total}</b></div>
  <div class="card">Today<b>${todayViews}</b></div>
  <div class="card">This week<b>${weekViews}</b></div>
  <div class="card">This month<b>${monthViews}</b></div>
</div>
<h2>Last 30 days</h2>
<table><tr><th>Date</th><th>Views</th></tr>${table(daily, (r) => `<tr><td>${escapeHtml(r.date)}</td><td>${r.views}</td></tr>`)}</table>
<h2>Top pages</h2>
<table><tr><th>Path</th><th>Views</th></tr>${table(topPages, (r) => `<tr><td>${escapeHtml(r.path)}</td><td>${r.views}</td></tr>`)}</table>
<h2>Top countries</h2>
<table><tr><th>Country</th><th>Views</th></tr>${table(topCountries, (r) => `<tr><td>${escapeHtml(r.country)}</td><td>${r.views}</td></tr>`)}</table>
</body>
</html>`;
}

export async function onRequestGet({ request, env }) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (await isLimited(env, 'STATS_LIMITER', `stats:${ip}`)) {
    return new Response('Too many requests', {
      status: 429,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' },
    });
  }

  const key = env.STATS_KEY;
  if (!key || key.length < MIN_KEY_LENGTH) {
    return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  const password = parseBasicPassword(request.headers.get('Authorization'));
  if (!(await safeEqual(password, key))) {
    await new Promise((resolve) => setTimeout(resolve, AUTH_FAILURE_DELAY_MS));
    return new Response('Unauthorized', { status: 401, headers: AUTH_HEADERS });
  }

  const db = env.DB;
  const today = todayInUtc7();

  const total = sum(await db.prepare('SELECT COALESCE(SUM(count), 0) AS total FROM pageviews').first(), 'total');
  const todayViews = sum(
    await db.prepare('SELECT COALESCE(SUM(count), 0) AS views FROM pageviews WHERE date = ?').bind(today).first(),
    'views'
  );
  const weekViews = sum(
    await db.prepare('SELECT COALESCE(SUM(count), 0) AS views FROM pageviews WHERE date >= ?').bind(weekStart(today)).first(),
    'views'
  );
  const monthViews = sum(
    await db.prepare('SELECT COALESCE(SUM(count), 0) AS views FROM pageviews WHERE date >= ?').bind(monthStart(today)).first(),
    'views'
  );
  const daily = (
    await db
      .prepare('SELECT date, SUM(count) AS views FROM pageviews WHERE date >= ? GROUP BY date ORDER BY date DESC')
      .bind(daysAgo(today, 29))
      .all()
  ).results ?? [];
  const topPages = (
    await db.prepare('SELECT path, SUM(count) AS views FROM pageviews GROUP BY path ORDER BY views DESC LIMIT 10').all()
  ).results ?? [];
  const topCountries = (
    await db.prepare('SELECT country, SUM(count) AS views FROM pageviews GROUP BY country ORDER BY views DESC LIMIT 10').all()
  ).results ?? [];

  return new Response(
    renderPage({ today, total, todayViews, weekViews, monthViews, daily, topPages, topCountries }),
    { status: 200, headers: PAGE_HEADERS }
  );
}
