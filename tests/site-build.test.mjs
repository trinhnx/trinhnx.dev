import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(import.meta.dirname, '../dist');

function walkHtmlFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkHtmlFiles(full));
    } else if (entry.name.endsWith('.html')) {
      results.push(full);
    }
  }
  return results;
}

test('homepage builds with TrinhNX identity and no chris-app-developer links across all HTML files', () => {
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.match(html, /<!DOCTYPE html>/i);
  assert.match(html, /TrinhNX/);
  assert.match(html, /https:\/\/github\.com\/trinhnx/);
  assert.match(html, /hi@trinhnx\.dev/);

  const allHtml = walkHtmlFiles(distDir);
  assert.ok(allHtml.length >= 11, `Expected at least 11 HTML files, found ${allHtml.length}`);
  for (const file of allHtml) {
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /chris-app-developer/, `Leaked chris-app-developer in ${file}`);
  }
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
    assert.match(html, /<title>Audiometer/i);
    assert.match(html, /href="\/apps\/audiometer"/);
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

test('cloudflare headers include a strict CSP and HSTS', () => {
  const headers = fs.readFileSync(path.join(distDir, '_headers'), 'utf8');
  assert.match(headers, /Content-Security-Policy: .*default-src 'self'/);
  assert.match(headers, /script-src 'self'/);
  assert.doesNotMatch(headers, /script-src[^;\n]*'unsafe-inline'/);
  assert.match(headers, /Strict-Transport-Security: max-age=\d+/);
});

test('every page renders the view counter slot and the bundled tracking script', () => {
  for (const file of walkHtmlFiles(distDir)) {
    const html = fs.readFileSync(file, 'utf8');
    assert.match(html, /data-view-count/, `Missing view counter slot in ${file}`);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `Inline script found in ${file}`);
  }

  const views = fs.readFileSync(path.join(distDir, 'views.js'), 'utf8');
  assert.match(views, /\/api\/track/);
});

test('apps showcase, blog, rss, sitemap, and cloudflare files exist and contain valid URLs', () => {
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

  const rssXml = fs.readFileSync(path.join(distDir, 'rss.xml'), 'utf8');
  assert.match(rssXml, /https:\/\/trinhnx\.dev\/blog\//);

  const sitemapZero = fs.readFileSync(path.join(distDir, 'sitemap-0.xml'), 'utf8');
  assert.match(sitemapZero, /https:\/\/trinhnx\.dev\/blog\//);
  assert.match(sitemapZero, /https:\/\/trinhnx\.dev\/apps\/audiometer\//);
});
