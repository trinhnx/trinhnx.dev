import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePath, todayInUtc7, weekStart, monthStart } from '../src/lib/pageviews.js';

test('normalizePath keeps the root path', () => {
  assert.equal(normalizePath('/'), '/');
});

test('normalizePath strips a trailing slash', () => {
  assert.equal(normalizePath('/blog/'), '/blog');
});

test('normalizePath strips .html', () => {
  assert.equal(normalizePath('/apps/x/privacy.html'), '/apps/x/privacy');
});

test('normalizePath maps index.html to the directory path', () => {
  assert.equal(normalizePath('/apps/x/privacy/index.html'), '/apps/x/privacy');
});

test('normalizePath strips query and hash', () => {
  assert.equal(normalizePath('/blog?x=1#frag'), '/blog');
});

test('normalizePath caps the path at 300 characters', () => {
  assert.equal(normalizePath('/' + 'a'.repeat(400)).length, 300);
});

test('normalizePath always returns a leading slash', () => {
  assert.equal(normalizePath('blog'), '/blog');
});

test('todayInUtc7 uses the Hanoi day, not the UTC day', () => {
  assert.equal(todayInUtc7(new Date('2026-12-12T16:30:00Z')), '2026-12-12'); // 23:30 Hanoi
  assert.equal(todayInUtc7(new Date('2026-12-12T17:30:00Z')), '2026-12-13'); // 00:30 Hanoi
});

test('weekStart returns the Monday of the week', () => {
  assert.equal(weekStart('2026-12-12'), '2026-12-07'); // Saturday -> Monday
  assert.equal(weekStart('2026-12-07'), '2026-12-07'); // Monday -> itself
});

test('monthStart returns the first day of the month', () => {
  assert.equal(monthStart('2026-12-12'), '2026-12-01');
});
