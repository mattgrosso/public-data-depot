import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './tools.mjs';
import { handleBody } from './mcp.mjs';
import { reportFacts, reportPage } from './report.mjs';

const rows = [
  { id: 'nws', name: 'National Weather Service', category: 'Weather', description: 'US forecasts and alerts', docs: 'https://w/docs', key: 'none', use: 'anything', standing: 'working', guide: true, sample: 'https://api.weather.gov/x', examples: 3, examplesOk: 3 },
  { id: 'paid-weather', name: 'Keyed Weather', category: 'Weather', description: 'Forecasts worldwide', docs: 'https://k/docs', key: 'key', standing: 'reachable' },
  { id: 'gone', name: 'Gone <b>Stats</b>', category: 'Government', description: 'Old numbers', docs: 'https://g', key: 'none', standing: 'dead', why: 'answers 404', since: 9, https: false },
  { id: 'wall', name: 'Walled', category: 'Government', description: 'Behind a bot wall', docs: 'https://x', key: 'none', standing: 'blocked', why: 'answers 403' },
];
const data = { checkedAt: '2026-12-29T08:00:00Z', total: 4, working: 1, reachable: 1, blocked: 1, broken: 0, dead: 1, noKey: 3, guides: 1, sources: rows };
const server = makeServer({ load: async () => data, guide: async (id) => ({ id, summary: 'Forecasts.', examples: [{ title: 'A point', url: 'https://api.weather.gov/x', tested: true }], forYourAi: 'paste', page: 'https://publicdatadepot.com/sources/nws/' }), version: '9.9.9' });
const call = async (name, args) => JSON.parse((await handleBody({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, server)).result.content[0].text);

test('the connector lists three read-only tools and answers the handshake', async () => {
  const init = await handleBody({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, server);
  assert.equal(init.result.serverInfo.name, 'public-data-depot');
  const list = await handleBody({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, server);
  assert.deepEqual(list.result.tools.map((t) => [t.name, t.annotations.readOnlyHint]), [['find_data_sources', true], ['get_source_guide', true], ['list_categories', true]]);
  assert.equal(await handleBody({ jsonrpc: '2.0', method: 'notifications/initialized' }, server), null);
});
test('finding sources: every word, guides first, and the filters', async () => {
  const all = await call('find_data_sources', { query: 'weather forecasts' });
  assert.deepEqual(all.sources.map((s) => s.id), ['nws', 'paid-weather']);
  assert.equal(all.sources[0].guidePage, 'https://publicdatadepot.com/sources/nws/');
  assert.equal(all.sources[1].documentation, 'https://k/docs');
  assert.deepEqual((await call('find_data_sources', { query: 'weather', working_only: true })).sources.map((s) => s.id), ['nws']);
  assert.deepEqual((await call('find_data_sources', { category: 'Government', no_key: true, limit: 1 })).showing, 1);
  assert.match((await call('find_data_sources', { query: 'unicorns' })).hint, /fewer or broader/);
});
test('a guide comes with last night’s result; a bad id is an error a model can read', async () => {
  const g = await call('get_source_guide', { id: 'nws' });
  assert.equal(g.lastCheck.examplesThatAnswered, '3 of 3');
  assert.equal(g.forYourAi, undefined);
  assert.equal((await call('get_source_guide', { id: 'gone' })).guide, null);
  const bad = await handleBody({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_source_guide', arguments: { id: '../etc' } } }, server);
  assert.equal(bad.result.isError, true);
  assert.equal((await call('list_categories', {})).categories.length, 2);
});
test('the report states the night’s numbers and escapes names', () => {
  const f = reportFacts(rows);
  assert.deepEqual([f.total, f.dead, f.blocked, f.working, f.guides, f.examples, f.examplesOk, f.noHttps], [4, 1, 1, 1, 1, 3, 3, 1]);
  assert.deepEqual(f.byCategory[0], { category: 'Government', total: 2, working: 0, blocked: 1, dead: 1, deadPct: 50 });
  assert.deepEqual(f.walls.map((r) => r.id), ['wall']);
  const html = reportPage(rows, data.checkedAt, [{ id: 'nws', headline: 'A <change>.', detail: 'Detail.', found: 'today' }], 'x');
  assert.match(html, /Gone &lt;b&gt;Stats&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Stats<\/b>/);
  assert.match(html, /A &lt;change&gt;\./);
  assert.match(html, /Last check: December 29, 2026/);
});
