import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanGuide, gradeGuide, needsKey, preview, aiPaste } from './guide.mjs';
import { guidePage, guideJson, sitemap } from './pages.mjs';
import { publicUrl, sampleOf, standingsFile } from './catalog.mjs';

const raw = {
  summary: 'Forecasts for any US point.  From NOAA.', goodFor: ['A forecast', 'Alerts'], access: { key: 'none', how: 'No key. Send a `User-Agent`.', signupUrl: 'http://localhost/steal' },
  terms: { use: 'anything', line: 'Public domain.', termsUrl: 'https://www.weather.gov/disclaimer' }, limits: 'Not published.', baseUrl: 'https://api.weather.gov',
  examples: [
    { title: 'A point', url: 'https://api.weather.gov/points/38.9,-77.0', format: 'json', contains: 'forecast', returns: 'The grid.' },
    { title: 'Inside the network', url: 'http://169.254.169.254/latest/meta-data/', format: 'json', contains: 'x', returns: 'x' },
    { title: 'Alerts', url: 'https://api.weather.gov/alerts/active?area=DC', format: 'yaml', contains: 'features', returns: 'Alerts.' },
  ], gotchas: ['Two steps.', ''],
};
test('only public addresses are ever kept or asked', () => {
  for (const u of ['http://localhost/x', 'http://127.0.0.1/', 'http://10.0.0.5/', 'http://192.168.4.166/admin', 'http://169.254.169.254/latest', 'http://[::1]/', 'http://printer.local/', 'file:///etc/passwd', 'https://user:pw@example.com/', 'http://intranet/', 'ftp://example.com/']) assert.equal(publicUrl(u), false, u);
  for (const u of ['https://api.weather.gov/points/1,2', 'http://universities.hipolabs.com/search']) assert.equal(publicUrl(u), true, u);
});
test('Claude’s answer is trimmed, and an address that isn’t public is dropped', () => {
  const g = cleanGuide(raw);
  assert.equal(g.summary, 'Forecasts for any US point. From NOAA.');
  assert.deepEqual(g.examples.map((e) => [e.title, e.format]), [['A point', 'json'], ['Alerts', 'json']]);
  assert.equal(g.access.signupUrl, undefined);
  assert.deepEqual(g.gotchas, ['Two steps.']);
  assert.equal(cleanGuide({ nope: 1 }), null);
  assert.equal(cleanGuide({ ...raw, terms: { use: 'whatever', line: 'x' } }).terms.use, 'unclear');
});
test('a guide keeps only what answered; a keyless source with nothing proven is not published', () => {
  const g = cleanGuide(raw);
  const ok = gradeGuide(g, [{ state: 'ok', preview: '{}' }, { state: 'dead', why: '404' }], { today: '2026-12-29' });
  assert.equal(ok.publish, true);
  assert.deepEqual(ok.guide.examples.map((e) => [e.title, e.tested]), [['A point', true]]);
  assert.equal(ok.guide.proven, 1);
  assert.equal(gradeGuide(g, [{ state: 'dead' }, { state: 'blocked' }], { today: 'x' }).publish, false);
  const keyed = { ...g, access: { key: 'key', how: 'Sign up.' }, examples: [{ ...g.examples[0], url: 'https://api.example.com/v1/x?api_key=YOUR_KEY' }] };
  const k = gradeGuide(keyed, [null], { today: 'x' });
  assert.equal(k.publish, true);
  assert.equal(k.guide.examples[0].tested, false);
  const header = gradeGuide({ ...g, access: { key: 'key', how: 'Send the X-API-Key header.' } }, [{ state: 'blocked', why: 'answers 401' }, { state: 'broken', why: 'answered with a web page' }], { today: 'x' });
  assert.deepEqual(header.guide.examples.map((e) => [e.title, e.tested]), [['A point', false]]);
  assert.equal(needsKey('https://a.com/?key=YOUR_API_KEY'), true);
  assert.equal(needsKey('https://a.com/?api_key=DEMO_KEY'), false);
});
test('a preview is the answer’s shape, not the whole answer', () => {
  const p = preview(JSON.stringify({ '@context': ['x'], results: [1, 2, 3, 4, 5], name: 'a'.repeat(200), deep: { a: { b: { c: { d: { e: 1 } } } } } }));
  assert.match(p, /"… 3 more"/);
  assert.doesNotMatch(p, /@context/);
  assert.ok(p.length < 950 && !p.includes('a'.repeat(80)));
  assert.equal(preview('a,b\n1,2', 'csv'), 'a,b\n1,2');
});
test('the page escapes everything from the guide and marks what was run', () => {
  const g = gradeGuide(cleanGuide({ ...raw, summary: 'Has <script>alert(1)</script> & `code`.' }), [{ state: 'ok', preview: '{"a":"<b>"}' }, { state: 'ok' }], { today: '2026-12-29' }).guide;
  const src = { id: 'nws', name: 'Weather <Service>', category: 'Weather', url: 'https://www.weather.gov/documentation' };
  const html = guidePage(src, g, 'stamp1');
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; <code>code<\/code>/);
  assert.match(html, /Weather &lt;Service&gt;: how to use it/);
  assert.match(html, /We ran 2 of its examples ourselves/);
  assert.match(html, /&quot;&lt;b&gt;&quot;/);
  assert.match(aiPaste(src, g), /- A point: GET https:\/\/api\.weather\.gov\/points\/38\.9,-77\.0/);
  assert.equal(guideJson(src, g).examples[0].preview, undefined);
  assert.match(sitemap(['nws'], '2026-12-29'), /sources\/nws\//);
});
test('several examples count as one result, and the small file for guide pages lists each', () => {
  assert.equal(sampleOf([{ state: 'dead' }, { state: 'ok' }]).state, 'ok');
  assert.equal(sampleOf([{ state: 'blocked' }, { state: 'dead' }]).state, 'blocked');
  assert.equal(sampleOf([]), undefined);
  const f = standingsFile([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { checkedAt: 't', sources: { a: { standing: 'working', samples: [{ state: 'ok' }, { state: 'dead' }] }, b: { standing: 'reachable' } } }, { a: [{ d: 1, s: 'working' }, { d: 2, s: 'working' }] });
  assert.deepEqual(f, { checkedAt: 't', s: { a: ['working', 2, ['ok', 'dead']], b: ['reachable', 0, []] } });
});
