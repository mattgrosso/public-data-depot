// yarn check [--only curated] : asks every source, writes data/status.json and adds today to data/history.json.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { checkAll } from '../lib/check.mjs';
import { addDay } from '../lib/catalog.mjs';
const at = (p) => new URL(`../${p}`, import.meta.url);
let sources = JSON.parse(readFileSync(at('data/sources.json'), 'utf8'));
if (process.argv.includes('--only')) sources = sources.filter((s) => s.curated);
const started = Date.now();
const results = await checkAll(sources, { onProgress: (n, of) => console.log(`${n} of ${of}`) });
const day = new Date().toISOString().slice(0, 10);
const prev = existsSync(at('data/status.json')) ? JSON.parse(readFileSync(at('data/status.json'), 'utf8')) : { sources: {} };
const status = { checkedAt: new Date().toISOString(), tookSeconds: Math.round((Date.now() - started) / 1000), sources: { ...(process.argv.includes('--only') ? prev.sources : {}), ...results } };
writeFileSync(at('data/status.json'), `${JSON.stringify(status)}\n`);
const history = existsSync(at('data/history.json')) ? JSON.parse(readFileSync(at('data/history.json'), 'utf8')) : {};
writeFileSync(at('data/history.json'), `${JSON.stringify(addDay(history, results, day))}\n`);
const tally = {}; for (const r of Object.values(results)) tally[r.standing] = (tally[r.standing] || 0) + 1;
console.log(`checked ${Object.keys(results).length} in ${status.tookSeconds}s:`, tally);
