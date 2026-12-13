import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, parseBasicPassword, onRequestGet } from '../functions/stats.js';

const KEY = 'k'.repeat(32);

test('parseBasicPassword extracts the password after the first colon', () => {
  assert.equal(parseBasicPassword('Basic ' + btoa('admin:s3cret')), 's3cret');
  assert.equal(parseBasicPassword('Basic ' + btoa('admin:p:q')), 'p:q');
});

test('parseBasicPassword rejects malformed headers', () => {
  assert.equal(parseBasicPassword(null), null);
  assert.equal(parseBasicPassword('Bearer token'), null);
  assert.equal(parseBasicPassword('Basic not-base64!!'), null);
  assert.equal(parseBasicPassword('Basic ' + btoa('nocolon')), null);
});

test('escapeHtml neutralizes HTML metacharacters', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.equal(escapeHtml("a & b 'c'"), 'a &amp; b &#39;c&#39;');
});

function fakeDb() {
  return {
    prepare() {
      return {
        bind() {
          return this;
        },
        async first() {
          return { total: 0, views: 0 };
        },
        async all() {
          return { results: [] };
        },
      };
    },
  };
}

function request(headers = {}) {
  return new Request('https://trinhnx.dev/stats', { headers });
}

test('stats returns 401 with a challenge when credentials are missing', async () => {
  const res = await onRequestGet({ request: request(), env: { DB: fakeDb(), STATS_KEY: KEY } });
  assert.equal(res.status, 401);
  assert.match(res.headers.get('WWW-Authenticate'), /^Basic /);
});

test('stats returns 401 for a wrong password', async () => {
  const res = await onRequestGet({
    request: request({ Authorization: 'Basic ' + btoa('admin:wrong') }),
    env: { DB: fakeDb(), STATS_KEY: KEY },
  });
  assert.equal(res.status, 401);
});

test('stats fails closed with 404 when STATS_KEY is not configured', async () => {
  const res = await onRequestGet({
    request: request({ Authorization: 'Basic ' + btoa('admin:' + KEY) }),
    env: { DB: fakeDb() },
  });
  assert.equal(res.status, 404);
});

test('stats fails closed with 404 when STATS_KEY is too short to be safe', async () => {
  const res = await onRequestGet({
    request: request({ Authorization: 'Basic ' + btoa('admin:short') }),
    env: { DB: fakeDb(), STATS_KEY: 'short' },
  });
  assert.equal(res.status, 404);
});

test('stats returns 429 when the rate limiter denies the request', async () => {
  const res = await onRequestGet({
    request: request({ Authorization: 'Basic ' + btoa('admin:' + KEY) }),
    env: {
      DB: fakeDb(),
      STATS_KEY: KEY,
      STATS_LIMITER: { limit: async () => ({ success: false }) },
    },
  });
  assert.equal(res.status, 429);
});

test('stats renders escaped data for the right password', async () => {
  const db = {
    prepare() {
      return {
        bind() {
          return this;
        },
        async first() {
          return { total: 3, views: 2 };
        },
        async all() {
          return { results: [{ path: '/<img src=x onerror=alert(1)>', views: 2 }] };
        },
      };
    },
  };
  const res = await onRequestGet({
    request: request({ Authorization: 'Basic ' + btoa('admin:' + KEY) }),
    env: { DB: db, STATS_KEY: KEY },
  });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /<a href="\/">/);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
});
