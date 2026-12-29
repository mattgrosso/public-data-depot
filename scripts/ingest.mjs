// Builds data/sources.json: every source the index knows, one row each.
//   raw/public-apis.md, raw/public-api-lists.md  two community lists (MIT)
//   raw/apis-guru.json                           APIs.guru's directory (CC0), open-data entries only
//   data/curated.txt                             our own entries: checked by hand, most with a sample request
// A curated entry wins over a list entry for the same site. `yarn fetch-lists` refreshes raw/.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parseList, parseCurated, hostKey, slug, mergeSources, DATA_CATEGORIES } from '../lib/catalog.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const lists = [
  ...parseList(read('raw/public-apis.md'), 'public-apis'),
  ...parseList(read('raw/public-api-lists.md'), 'public-api-lists'),
].filter((r) => DATA_CATEGORIES[r.category]).map((r) => ({ ...r, category: DATA_CATEGORIES[r.category] }));

const guru = Object.entries(JSON.parse(read('raw/apis-guru.json')))
  .map(([key, v]) => ({ key, v: v.versions[v.preferred] }))
  .filter(({ key, v }) => (v.info['x-apisguru-categories'] || []).includes('open_data') && !key.startsWith('apisetu.gov.in') && key !== 'apis.guru')
  .map(({ key, v }) => ({
    name: v.info.title, url: v.info.contact?.url || v.link || v.swaggerUrl, description: String(v.info.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().split(/(?<=\.)\s/)[0].slice(0, 220),
    category: 'Open data', auth: 'unknown', spec: v.swaggerUrl, origin: 'apis-guru',
  })).filter((r) => r.url && r.name);

const curated = parseCurated(read('data/curated.txt'));
const found = existsSync(new URL('../data/found.txt', import.meta.url)) ? parseCurated(read('data/found.txt')).map((r) => ({ ...r, curated: false, origin: 'scout' })) : [];
const sources = mergeSources([...curated, ...found, ...lists, ...guru], { hostKey, slug }).map(withGuide);

/** A source with a guide (guides/<id>.json) takes its tested examples, its word on keys and terms, and, unless we wrote the entry by hand, its description. */
function withGuide(s) {
  const p = new URL(`../guides/${s.id}.json`, import.meta.url);
  if (!existsSync(p)) return s;
  const g = JSON.parse(readFileSync(p, 'utf8'));
  const tested = g.examples.filter((e) => e.tested).map(({ url, format, contains }) => ({ url, format, ...(contains ? { contains } : {}) }));
  const { sample, ...rest } = s;
  return { ...rest, guide: true, auth: g.access.key, use: g.terms.use, ...(s.curated ? {} : { description: firstSentences(g.summary) }), ...(tested.length ? { samples: tested } : sample ? { samples: [sample] } : {}) };
}
function firstSentences(text, max = 240) {
  let out = '';
  for (const part of text.split(/(?<=[.!?])\s+/)) { if (out && (out + part).length > max) break; out += (out ? ' ' : '') + part; }
  return out || text.slice(0, max);
}
writeFileSync(new URL('../data/sources.json', import.meta.url), `${JSON.stringify(sources, null, 1)}\n`);
const by = (f) => Object.entries(sources.reduce((a, s) => ({ ...a, [f(s)]: (a[f(s)] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ');
console.log(`${sources.length} sources (${sources.filter((s) => s.curated).length} reviewed, ${sources.filter((s) => s.guide).length} with a guide, ${sources.filter((s) => s.samples || s.sample).length} with a request to test, ${found.length} found by the scout)`);
console.log(`by category: ${by((s) => s.category)}`);
console.log(`by key needed: ${by((s) => s.auth)}`);
