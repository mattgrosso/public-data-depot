// Look for sources we don't have: node worker/scout.mjs [--category "Health"]
// Claude searches the web for one category a night. A find is kept only if its
// documentation answers; its sample request is kept only if it returns data.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { ask } from '../lib/check.mjs';
import { hostKey } from '../lib/catalog.mjs';
import { SCOUT_SCHEMA, scoutPrompt, cleanFinds, foundLine, categoryFor } from '../lib/scout.mjs';
import { askClaude } from './claude.mjs';

const root = new URL('../', import.meta.url);
const sources = JSON.parse(readFileSync(new URL('data/sources.json', root), 'utf8'));
const day = new Date().toISOString().slice(0, 10);
const i = process.argv.indexOf('--category');
const category = i >= 0 ? process.argv[i + 1] : categoryFor([...new Set(sources.map((s) => s.category))].sort(), day);
const have = sources.filter((s) => s.category === category).map((s) => s.name);
const r = await askClaude(scoutPrompt(category, have), SCOUT_SCHEMA, { name: `depot-scout-${day}`, timeoutMs: 10 * 60 * 1000 });
const keys = sources.flatMap((s) => [hostKey(s.url), hostKey(s.url).split('/')[0]]);
const finds = cleanFinds(r.answer, category, keys);
let kept = 0;
if (!existsSync(new URL('data/found.txt', root))) appendFileSync(new URL('data/found.txt', root), '# Sources the nightly scout found and checked. Same shape as curated.txt. Not hand-reviewed.\n');
for (const f of finds) {
  const page = await ask(f.docs, { kind: 'page' });
  if (page.state === 'dead') { console.log(`dropped ${f.name}: documentation ${page.why}`); continue; }
  if (f.sample) {
    const s = await ask(f.sample, { kind: 'sample', expect: { format: f.format, contains: f.contains } });
    if (s.state !== 'ok') { console.log(`${f.name}: sample dropped (${s.why})`); f.sample = ''; }
  }
  appendFileSync(new URL('data/found.txt', root), `${foundLine(f, day)}\n`);
  kept++; console.log(`found ${f.name} (${f.key}${f.sample ? ', sample works' : ''})`);
}
console.log(`scout: ${category}: ${kept} new of ${r.answer?.found?.length ?? 0} suggested${r.error ? ` (${r.error})` : ''}; ${r.seconds}s, list price $${r.cost.toFixed(2)}`);
