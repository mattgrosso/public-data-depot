import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseList, parseCurated, authOf, hostKey, mergeSources, judge, standing, record, addDay, isData, publishRows, summarize } from './catalog.mjs';

test('a list row becomes a source; sponsor tables and non-tables are skipped', () => {
  const md = ['### Animals', '| API | Description | Auth | HTTPS | CORS |', '|---|---|---|---|---|',
    '| [RandomDog](https://random.dog/woof.json) | Random pictures of dogs | No | Yes | Yes |',
    '|   [Petfinder](https://www.petfinder.com/developers/?utm_source=x)   | Adoption | `apiKey` | Yes | Unknown |',
    '### Sponsors', '| [Ad](https://ad.example) | Buy this | [button](https://x) |'].join('\n');
  const rows = parseList(md, 'list');
  assert.deepEqual(rows.map((r) => [r.name, r.category, r.auth, r.https, r.cors]), [['RandomDog', 'Animals', 'none', true, true], ['Petfinder', 'Animals', 'key', true, null]]);
  assert.equal(rows[1].url, 'https://www.petfinder.com/developers/');
  assert.deepEqual(['No', '`OAuth`', '`X-Mashape-Key`', 'apiKey', '`User-Agent`', ''].map(authOf), ['none', 'oauth', 'key', 'key', 'key', 'none']);
});

test('our own entries: a sample is optional, and xml: / csv: say what it answers with', () => {
  const rows = parseCurated(['# note', 'A | https://a.gov/docs | Government | none | https://a.gov/x.json | word | What it is. | A note.',
    'B | https://b.org | Music | key | | | Needs a key. | Free key.', 'C | https://c.org | Science & space | none | xml:https://c.org/q | <entry> | Papers. |'].join('\n'));
  assert.deepEqual(rows[0].sample, { url: 'https://a.gov/x.json', format: 'json', contains: 'word' });
  assert.equal(rows[1].sample, undefined);
  assert.equal(rows[1].description, 'Needs a key.');
  assert.equal(rows[1].notes, 'Free key.');
  assert.deepEqual(rows[2].sample, { url: 'https://c.org/q', format: 'xml', contains: '<entry>' });
});

test('the same API from two lists is one source, and ours wins', () => {
  assert.equal(hostKey('https://www.Example.com/api/'), 'example.com/api');
  const out = mergeSources([
    { name: 'Open Library', url: 'https://openlibrary.org/developers/api', category: 'Books & words', description: 'ours', origin: 'curated', curated: true },
    { name: 'Open Library', url: 'https://openlibrary.org/developers', category: 'Books & words', description: 'theirs', origin: 'public-apis' },
    { name: 'Other', url: 'https://openlibrary.org/developers/api/', category: 'Open data', description: 'same page', origin: 'public-api-lists' },
    { name: 'Cats', url: 'https://cats.example', category: 'Animals & nature', origin: 'public-apis' },
    { name: 'Cats', url: 'https://othercats.example', category: 'Games & comics', origin: 'public-apis' },
    { name: 'No link', url: 'ftp://x', category: 'Open data', origin: 'public-apis' },
  ]);
  assert.deepEqual(out.map((s) => [s.id, s.description, s.origins]), [['open-library', 'ours', ['curated', 'public-apis', 'public-api-lists']], ['cats', undefined, ['public-apis']], ['cats-2', undefined, ['public-apis']]]);
});

test('what one answer means', () => {
  assert.equal(judge({ status: 200 }).state, 'ok');
  assert.equal(judge({ status: 403 }).state, 'blocked');
  assert.equal(judge({ status: 429 }).state, 'blocked');
  assert.equal(judge({ status: 404 }).state, 'dead');
  assert.equal(judge({ status: 503 }).state, 'dead');
  assert.equal(judge({ error: 'ENOTFOUND' }).why, 'ENOTFOUND');
  const s = (body, expect) => judge({ kind: 'sample', status: 200, body, expect });
  assert.equal(s('{"results":[1]}', { format: 'json', contains: 'results' }).state, 'ok');
  assert.equal(s('<!doctype html><title>Just a moment</title>', { format: 'json' }).why, 'answered with a web page, not data');
  assert.equal(s('{"success":false}', { format: 'json', contains: 'Washington' }).why, 'answer no longer mentions “Washington”');
  assert.equal(s('', { format: 'json' }).state, 'broken');
  assert.equal(s('<?xml version="1.0"?><feed><entry/></feed>', { format: 'xml', contains: '<entry' }).state, 'ok');
  assert.equal(s('Entity,Code,Year\nUSA,USA,2020', { format: 'csv', contains: 'Entity' }).state, 'ok');
  assert.equal(s('<html>nope</html>', { format: 'csv' }).state, 'broken');
});

test('a source’s standing: the real request decides when there is one', () => {
  const ok = { state: 'ok' }; const dead = { state: 'dead' }; const blocked = { state: 'blocked' }; const broken = { state: 'broken' };
  assert.equal(standing(ok, ok), 'working');
  assert.equal(standing(dead, ok), 'working'); // the documentation moved; the data still answers
  assert.equal(standing(ok, broken), 'broken');
  assert.equal(standing(ok, dead), 'broken'); // the site is there, the request no longer works
  assert.equal(standing(dead, dead), 'dead');
  assert.equal(standing(ok, blocked), 'blocked');
  assert.equal(standing(ok), 'reachable');
  assert.equal(standing(blocked), 'blocked');
  assert.equal(standing(dead), 'dead');
  assert.equal(isData('application/json'), true);
  assert.equal(isData('application/geo+json'), true);
  assert.equal(isData('text/html'), false);
  assert.equal(isData('application/xhtml+xml'), false);
});

test('history: one entry a day, and how long a source has been as it is', () => {
  let h = addDay({}, { a: { standing: 'working' } }, '2026-12-01');
  h = addDay(h, { a: { standing: 'dead' } }, '2026-12-02');
  h = addDay(h, { a: { standing: 'dead' } }, '2026-12-02'); // a second run the same day replaces the first
  h = addDay(h, { a: { standing: 'dead' }, b: { standing: 'reachable' } }, '2026-12-03');
  assert.deepEqual(h.a.map((x) => x.s), ['working', 'dead', 'dead']);
  assert.deepEqual(record(h.a), { days: 3, streak: 2, upPct: 33 });
  assert.deepEqual(record([]), { days: 0, streak: 0, upPct: null });
  assert.equal(addDay({ a: Array.from({ length: 95 }, (_, i) => ({ d: `x${i}`, s: 'working' })) }, { a: { standing: 'working' } }, 'today').a.length, 90);
});

test('the published rows say why something is failing and give the request to copy', () => {
  const sources = [
    { id: 'a', name: 'A', url: 'https://a/docs', category: 'Open data', description: 'd', auth: 'none', curated: true, notes: 'n', sample: { url: 'https://a/x', format: 'json' } },
    { id: 'b', name: 'B', url: 'https://b/dog.json', category: 'Animals & nature', description: 'd', auth: 'none', cors: true },
    { id: 'c', name: 'C', url: 'https://c', category: 'Music', description: 'd', auth: 'key' },
  ];
  const status = { sources: { a: { standing: 'broken', page: { state: 'ok', ms: 5 }, sample: { state: 'dead', why: 'answers 404', ms: 9 } }, b: { standing: 'working', direct: true, page: { state: 'ok', ms: 7 } } } };
  const rows = publishRows(sources, status, { a: [{ d: '1', s: 'working' }, { d: '2', s: 'broken' }] });
  assert.deepEqual(rows[0], { id: 'a', name: 'A', category: 'Open data', description: 'd', docs: 'https://a/docs', key: 'none', notes: 'n', reviewed: true, sample: 'https://a/x', sampleFormat: 'json', standing: 'broken', why: 'answers 404', ms: 9, since: 1, daysWatched: 2, upPct: 50 });
  assert.equal(rows[1].sample, 'https://b/dog.json');
  assert.equal(rows[2].standing, 'unchecked');
  assert.deepEqual(summarize(rows, 'now'), { checkedAt: 'now', total: 3, working: 1, reachable: 0, blocked: 0, broken: 1, dead: 0, noKey: 2, reviewed: 1, guides: 0 });
});
