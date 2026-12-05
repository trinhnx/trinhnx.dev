import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(import.meta.dirname, '../dist');

test('homepage builds with TrinhNX identity and no chris-app-developer links', () => {
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.match(html, /<!DOCTYPE html>/i);
  assert.match(html, /TrinhNX/);
  assert.match(html, /https:\/\/github\.com\/trinhnx/);
  assert.match(html, /hi@trinhnx\.dev/);
  assert.doesNotMatch(html, /chris-app-developer/);
});

test('both .html and directory legal URLs exist with full layout and sequential numbering', () => {
  for (const rel of [
    'apps/audiometer/privacy.html',
    'apps/audiometer/privacy/index.html',
    'apps/audiometer/terms.html',
    'apps/audiometer/terms/index.html',
  ]) {
    const file = path.join(distDir, rel);
    assert.equal(fs.existsSync(file), true, `Missing ${rel}`);
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /<!DOCTYPE html>/i);
    assert.match(html, /support@trinhnx\.dev/);
    assert.doesNotMatch(html, /chris-app-developer/);
  }

  const privacy = fs.readFileSync(path.join(distDir, 'apps/audiometer/privacy.html'), 'utf8');
  assert.match(privacy, /13\.\s*Contact Us/);
  assert.match(privacy, /14\.\s*Compliance/);

  const terms = fs.readFileSync(path.join(distDir, 'apps/audiometer/terms.html'), 'utf8');
  assert.match(terms, /19\.\s*Contact Us/);
  assert.match(terms, /20\.\s*Acknowledgment/);
  assert.match(terms, /href="\/apps\/audiometer\/privacy\.html"/);
});

test('apps showcase, blog, rss, sitemap, and cloudflare files exist in dist', () => {
  for (const rel of [
    'apps/index.html',
    'apps/audiometer/index.html',
    'apps/flexible-tab-bar/index.html',
    'apps/lan-printer-server/index.html',
    'blog/index.html',
    'rss.xml',
    'sitemap-index.xml',
    '_headers',
    '_redirects',
    'app-ads.txt',
  ]) {
    assert.equal(fs.existsSync(path.join(distDir, rel)), true, `Missing ${rel}`);
  }
});
