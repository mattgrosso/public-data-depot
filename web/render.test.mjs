import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterSources, categoriesOf, sinceWords, troubleLine, whenWords, esc, standingWord } from './render.js';

const rows = [
  { id: 'a', name: 'Zed Weather', description: 'Forecasts by coordinate', category: 'Weather', key: 'none', standing: 'working' },
  { id: 'b', name: 'Alpha Weather', description: 'Storms', category: 'Weather', key: 'key', standing: 'reachable', reviewed: true },
  { id: 'c', name: 'Café Finder', description: 'Places to eat', category: 'Food', key: 'none', standing: 'dead', why: 'answers 404', since: 3, daysWatched: 9 },
];
test('search is every word, anywhere, accents ignored; reviewed first, then working', () => {
  assert.deepEqual(filterSources(rows).map((r) => r.id), ['b', 'a', 'c']);
  assert.deepEqual(filterSources(rows, { q: 'weather forecasts' }).map((r) => r.id), ['a']);
  assert.deepEqual(filterSources(rows, { q: 'cafe' }).map((r) => r.id), ['c']);
  assert.deepEqual(filterSources(rows, { noKey: true }).map((r) => r.id), ['a', 'c']);
  assert.deepEqual(filterSources(rows, { proven: true }).map((r) => r.id), ['a']);
  assert.deepEqual(filterSources(rows, { category: 'Weather', standing: 'reachable' }).map((r) => r.id), ['b']);
  assert.deepEqual(categoriesOf(rows), [['Food', 1], ['Weather', 2]]);
});
test('the words for trouble and time', () => {
  assert.equal(troubleLine(rows[2]), 'Did not answer: answers 404, for 3 days.');
  assert.equal(troubleLine(rows[0]), '');
  assert.equal(sinceWords({ since: 1, daysWatched: 1 }), '');
  assert.equal(sinceWords({ since: 4, daysWatched: 4 }), 'every day we have checked (4)');
  assert.equal(sinceWords({ since: 1, daysWatched: 5 }), 'since the last check');
  assert.equal(whenWords('2026-12-29T06:00:00Z', Date.parse('2026-12-29T14:00:00Z')), '8 hours ago');
  assert.equal(standingWord('blocked'), 'Blocks scripts');
  assert.equal(esc('<b>&"'), '&lt;b&gt;&amp;&quot;');
});
