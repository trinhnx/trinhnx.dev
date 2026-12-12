// Pure helpers shared by the tracking function, the stats page, and tests.

const MAX_PATH_LENGTH = 300;

/**
 * Canonical form of a request path used as the analytics key:
 * query/hash stripped, leading slash guaranteed, duplicate slashes
 * collapsed, trailing slash removed, `.html`/`index.html` folded into
 * the directory path, capped at 300 characters.
 */
export function normalizePath(pathname) {
  let p = String(pathname || '')
    .split('#')[0]
    .split('?')[0]
    .trim();

  if (!p.startsWith('/')) p = '/' + p;
  p = p.replace(/\/{2,}/g, '/');
  p = p.replace(/\/index\.html?$/i, '/');
  p = p.replace(/\.html?$/i, '');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  if (p === '') p = '/';

  return p.slice(0, MAX_PATH_LENGTH);
}

/** Today's date (`YYYY-MM-DD`) in UTC+7 (Hanoi), regardless of server TZ. */
export function todayInUtc7(now = new Date()) {
  const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** Monday of the week containing `date` (`YYYY-MM-DD`). */
export function weekStart(date) {
  const d = new Date(`${date}T00:00:00Z`);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - daysSinceMonday);
  return d.toISOString().slice(0, 10);
}

/** First day of the month containing `date` (`YYYY-MM-DD`). */
export function monthStart(date) {
  return `${date.slice(0, 7)}-01`;
}
