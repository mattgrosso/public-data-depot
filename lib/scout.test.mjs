import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanFinds, foundLine, categoryFor } from './scout.mjs';
import { parseCurated } from './catalog.mjs';

test('finds we already have, and addresses that are not public, are left out', () => {
  const finds = cleanFinds({ found: [
    { name: 'Have It', docs: 'https://api.census.gov/data.html', key: 'none', description: 'x' },
    { name: 'New | One', docs: 'https://stats.example.org/api', key: 'none', description: 'Counts of things.\nBy year.', sample: 'https://stats.example.org/api/x.csv', format: 'csv', contains: 'year' },
    { name: 'Same Site Twice', docs: 'https://stats.example.org/other', key: 'key', description: 'y' },
    { name: 'Inside', docs: 'http://192.168.1.1/', key: 'none', description: 'z' },
    { name: 'Odd', docs: 'https://odd.example.com/docs', key: 'maybe', description: 'q', sample: 'http://localhost/x' },
  ] }, 'Health', ['api.census.gov']);
  assert.deepEqual(finds.map((f) => [f.name, f.key, f.sample]), [['New One', 'none', 'https://stats.example.org/api/x.csv'], ['Odd', 'key', '']]);
  const back = parseCurated(foundLine(finds[0], '2026-12-29'))[0];
  assert.deepEqual([back.name, back.category, back.auth, back.sample, back.description], ['New One', 'Health', 'none', { url: 'https://stats.example.org/api/x.csv', format: 'csv', contains: 'year' }, 'Counts of things. By year.']);
  assert.equal(parseCurated(foundLine(finds[1], '2026-12-29'))[0].sample, undefined);
});

test('each night takes the next category', () => {
  const c = ['A', 'B', 'C'];
  assert.notEqual(categoryFor(c, '2026-12-29'), categoryFor(c, '2026-12-30'));
  assert.equal(categoryFor(c, '2026-12-29'), categoryFor(c, '2027-01-01'));
});
