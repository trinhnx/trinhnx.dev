import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/track.js';

function fakeDb({ total = 0, fail = false } = {}) {
  const writes = [];
  const reads = [];
  return {
    writes,
    reads,
    batched: 0,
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
        },
        async first() {
          if (fail) throw new Error('boom');
          reads.push(sql);
          return { total };
        },
      };
    },
    async batch(statements) {
      if (fail) throw new Error('boom');
      this.batched += statements.length;
      for (const statement of statements) await statement.run();
    },
  };
}

function post(body, { db = fakeDb(), country = 'VN', method = 'POST' } = {}) {
  const request = new Request('https://trinhnx.dev/api/track', {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(country ? { 'CF-IPCountry': country } : {}),
    },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
  return { request, env: { DB: db }, db };
}

test('rejects non-POST requests with 405', async () => {
  const { request, env } = post({}, { method: 'GET' });
  const res = await onRequestPost({ request, env });
  assert.equal(res.status, 405);
});

test('rejects cross-origin posts with 403', async () => {
  const request = new Request('https://trinhnx.dev/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ path: '/' }),
  });
  const res = await onRequestPost({ request, env: { DB: fakeDb() } });
  assert.equal(res.status, 403);
});

test('does not write when path is not a string, but still returns the total', async () => {
  const { request, env, db } = post({ path: 42 });
  const res = await onRequestPost({ request, env });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { total: 0 });
  assert.equal(db.writes.length, 0);
});

test('does not write when path is empty', async () => {
  const { request, env, db } = post({ path: '' });
  await onRequestPost({ request, env });
  assert.equal(db.writes.length, 0);
});

test('does not count the stats page', async () => {
  const { request, env, db } = post({ path: '/stats' });
  await onRequestPost({ request, env });
  assert.equal(db.writes.length, 0);
});

test('does not count the 404 page', async () => {
  const { request, env, db } = post({ path: '/404.html' });
  await onRequestPost({ request, env });
  assert.equal(db.writes.length, 0);
});

test('counts a normalized path with a valid country and returns the summed total', async () => {
  const db = fakeDb({ total: 5 });
  const { request, env } = post({ path: '/blog/' }, { db, country: 'VN' });
  const res = await onRequestPost({ request, env });
  assert.deepEqual(await res.json(), { total: 5 });
  const [date, path, country] = db.writes[0].args;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(path, '/blog');
  assert.equal(country, 'VN');
});

test('increments the totals row in the same batch as the pageview upsert', async () => {
  const db = fakeDb();
  const { request, env } = post({ path: '/blog' }, { db });
  await onRequestPost({ request, env });
  assert.equal(db.batched, 2);
  assert.match(db.writes[0].sql, /INSERT INTO pageviews/);
  assert.match(db.writes[1].sql, /UPDATE totals/);
});

test('reads the public total from the totals table instead of scanning pageviews', async () => {
  const db = fakeDb({ total: 5 });
  const { request, env } = post({ path: '/' }, { db });
  await onRequestPost({ request, env });
  assert.ok(db.reads.some((sql) => /FROM totals/.test(sql)));
  assert.ok(!db.reads.some((sql) => /SUM\(/.test(sql)));
});

test('falls back to XX for an invalid country header', async () => {
  const db = fakeDb();
  const { request, env } = post({ path: '/' }, { db, country: 'vietnam' });
  await onRequestPost({ request, env });
  assert.equal(db.writes[0].args[2], 'XX');
});

test('fails open with 200 {} when D1 throws', async () => {
  const { request, env } = post({ path: '/' }, { db: fakeDb({ fail: true }) });
  const res = await onRequestPost({ request, env });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {});
});
