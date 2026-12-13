import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/track.js';

function fakeDb({ total = 0, dayRows = 0, existing = false, fail = false } = {}) {
  const writes = [];
  const reads = [];
  return {
    writes,
    reads,
    prepare(sql) {
      return {
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async run() {
          if (fail) throw new Error('boom');
          writes.push({ sql, args: this.args });
          if (/^UPDATE pageviews/.test(sql)) return { meta: { changes: existing ? 1 : 0 } };
          return { meta: { changes: 1 } };
        },
        async first() {
          if (fail) throw new Error('boom');
          reads.push(sql);
          return { total, rows: dayRows };
        },
      };
    },
    async batch(statements) {
      if (fail) throw new Error('boom');
      for (const statement of statements) await statement.run();
    },
  };
}

function limiter(allowed) {
  return { limit: async () => ({ success: allowed }) };
}

function makeRequest({ body, method = 'POST', country = 'VN', headers = {}, limiterBinding } = {}) {
  const request = new Request('https://trinhnx.dev/api/track', {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(country ? { 'CF-IPCountry': country } : {}),
      ...headers,
    },
    body: method === 'POST' ? body : undefined,
  });
  return request;
}

async function call({ db = fakeDb(), env = {}, body = JSON.stringify({ path: '/' }), ...rest } = {}) {
  const request = makeRequest({ body, ...rest });
  const res = await onRequestPost({ request, env: { DB: db, ...env } });
  return { res, db };
}

const pageviewWrites = (db) => db.writes.filter((w) => /pageviews/.test(w.sql));

test('rejects non-POST requests with 405', async () => {
  const { res } = await call({ method: 'GET' });
  assert.equal(res.status, 405);
});

test('rejects cross-origin posts with 403', async () => {
  const { res } = await call({ headers: { Origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
});

test('does not write when path is not a string, but still returns the total', async () => {
  const { res, db } = await call({ body: JSON.stringify({ path: 42 }) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { total: 0 });
  assert.equal(pageviewWrites(db).length, 0);
});

test('does not write when path is empty', async () => {
  const { db } = await call({ body: JSON.stringify({ path: '' }) });
  assert.equal(pageviewWrites(db).length, 0);
});

test('does not count the stats page', async () => {
  const { db } = await call({ body: JSON.stringify({ path: '/stats' }) });
  assert.equal(pageviewWrites(db).length, 0);
});

test('does not count the 404 page', async () => {
  const { db } = await call({ body: JSON.stringify({ path: '/404.html' }) });
  assert.equal(pageviewWrites(db).length, 0);
});

test('counts a new normalized path, bumps the total once, and returns it', async () => {
  const db = fakeDb({ total: 5, existing: false, dayRows: 0 });
  const { res } = await call({ db, body: JSON.stringify({ path: '/blog/' }), country: 'VN' });
  assert.deepEqual(await res.json(), { total: 5 });
  const insert = db.writes.find((w) => /^INSERT (OR IGNORE )?INTO pageviews/.test(w.sql));
  const [date, path, country] = insert.args;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(path, '/blog');
  assert.equal(country, 'VN');
  assert.equal(db.writes.filter((w) => /UPDATE totals/.test(w.sql)).length, 1);
});

test('counts an existing path with one update and no day scan', async () => {
  const db = fakeDb({ existing: true });
  await call({ db });
  assert.equal(db.writes.filter((w) => /^INSERT (OR IGNORE )?INTO pageviews/.test(w.sql)).length, 0);
  assert.equal(db.writes.filter((w) => /UPDATE totals/.test(w.sql)).length, 1);
  assert.equal(db.reads.filter((sql) => /COUNT/.test(sql)).length, 0);
});

test('stops creating new rows once a day has too many, but never stops counting known paths', async () => {
  const capped = fakeDb({ existing: false, dayRows: 100000 });
  await call({ db: capped });
  assert.equal(capped.writes.filter((w) => /^INSERT (OR IGNORE )?INTO pageviews/.test(w.sql)).length, 0);
  assert.equal(capped.writes.filter((w) => /UPDATE totals/.test(w.sql)).length, 0);
});

test('rejects a body over the size cap using its content-length', async () => {
  const { db } = await call({ body: JSON.stringify({ path: '/' + 'a'.repeat(8000) }) });
  assert.equal(pageviewWrites(db).length, 0);
});

test('rejects a streamed body over the size cap without content-length', async () => {
  const payload = JSON.stringify({ path: '/' + 'a'.repeat(6000) });
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(payload.slice(0, 2000)));
      controller.enqueue(new TextEncoder().encode(payload.slice(2000, 4000)));
      controller.enqueue(new TextEncoder().encode(payload.slice(4000)));
      controller.close();
    },
  });
  const request = new Request('https://trinhnx.dev/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: stream,
    duplex: 'half',
  });
  const db = fakeDb();
  const res = await onRequestPost({ request, env: { DB: db } });
  assert.equal(res.status, 200);
  assert.equal(pageviewWrites(db).length, 0);
});

test('does not count when the rate limiter denies the request', async () => {
  const db = fakeDb();
  const { res } = await call({ db, env: { TRACK_LIMITER: limiter(false) } });
  assert.equal(res.status, 200);
  assert.equal(pageviewWrites(db).length, 0);
});

test('counts when the rate limiter allows the request', async () => {
  const db = fakeDb({ existing: true });
  await call({ db, env: { TRACK_LIMITER: limiter(true) } });
  assert.equal(pageviewWrites(db).length, 1);
});

test('reads the public total from the totals table instead of scanning pageviews', async () => {
  const db = fakeDb({ total: 5 });
  await call({ db });
  assert.ok(db.reads.some((sql) => /FROM totals/.test(sql)));
  assert.ok(!db.reads.some((sql) => /SUM\(/.test(sql)));
});

test('falls back to XX for an invalid country header', async () => {
  const db = fakeDb();
  await call({ db, country: 'vietnam' });
  assert.equal(pageviewWrites(db)[0].args[2], 'XX');
});

test('fails open with 200 {} when D1 throws', async () => {
  const { res } = await call({ db: fakeDb({ fail: true }) });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {});
});
