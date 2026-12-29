// Write guides: node worker/guides.mjs [--n 10] [--ids a,b,c] [--parallel 3] [--redo]
// For each source without a guide (reviewed ones first, then working keyless
// ones), Claude reads the documentation and writes the guide; every example
// that can be run is run from here; only what answered is kept.
import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs';
import { ask } from '../lib/check.mjs';
import { GUIDE_SCHEMA, guidePrompt, cleanGuide, gradeGuide, needsKey, preview } from '../lib/guide.mjs';
import { askClaude } from './claude.mjs';

const root = new URL('../', import.meta.url);
const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const sources = JSON.parse(readFileSync(new URL('data/sources.json', root), 'utf8'));
// Who is worth a guide comes from last night's cloud check; the laptop's own last check is the fallback.
let status = existsSync(new URL('data/status.json', root)) ? JSON.parse(readFileSync(new URL('data/status.json', root), 'utf8')).sources : {};
try { const live = await (await fetch('https://publicdatadepot.com/v1/standings.json')).json(); status = Object.fromEntries(Object.entries(live.s).map(([id, v]) => [id, { standing: v[0] }])); } catch { /* offline: use the local one */ }
const tried = existsSync(new URL('data/guide-tries.json', root)) ? JSON.parse(readFileSync(new URL('data/guide-tries.json', root), 'utf8')) : {};
const has = (id) => existsSync(new URL(`guides/${id}.json`, root));
const today = new Date().toISOString().slice(0, 10);
const LOG = new URL('data/guide-log.txt', root);

/** Who is next: reviewed first, then sources already proven, then ones whose page loads; never the dead, and not ones that failed in the last two weeks. */
export function queue(all, st, triedMap, now = Date.now()) {
  const rank = (s) => (s.curated ? 0 : 0) + ({ working: 1, reachable: 2, blocked: 3 }[st[s.id]?.standing] ?? 9) + (s.curated ? -1 : 0) + (s.auth === 'none' ? 0 : 0.5);
  return all.filter((s) => !has(s.id) && rank(s) < 4 && !(triedMap[s.id] && now - new Date(triedMap[s.id].at).getTime() < 14 * 86400000)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

async function one(source) {
  const r = await askClaude(guidePrompt(source), GUIDE_SCHEMA, { name: `depot-guide-${source.id}` });
  const guide = cleanGuide(r.answer);
  if (!guide) return { id: source.id, ok: false, reason: r.error || 'answer was not a guide', cost: r.cost, seconds: r.seconds };
  const results = [];
  for (const e of guide.examples) {
    if (needsKey(e.url)) { results.push(null); continue; }
    const res = await ask(e.url, { kind: 'sample', expect: e, keep: true });
    results.push({ state: res.state, why: res.why, preview: res.state === 'ok' ? preview(res.body, e.format) : '' });
    await new Promise((x) => setTimeout(x, 1200));
  }
  const graded = gradeGuide(guide, results, { today });
  if (!graded.publish) return { id: source.id, ok: false, reason: `${graded.reason}${results.filter(Boolean).map((x) => ` [${x.state} ${x.why}]`).join('')}`, cost: r.cost, seconds: r.seconds };
  writeFileSync(new URL(`guides/${source.id}.json`, root), `${JSON.stringify({ id: source.id, ...graded.guide }, null, 1)}\n`);
  return { id: source.id, ok: true, proven: graded.guide.proven, examples: graded.guide.examples.length, cost: r.cost, seconds: r.seconds };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(new URL('guides', root), { recursive: true });
  const ids = arg('--ids');
  const list = ids ? ids.split(',').map((id) => sources.find((s) => s.id === id)).filter(Boolean).filter((s) => process.argv.includes('--redo') || !has(s.id)) : queue(sources, status, tried).slice(0, Number(arg('--n', 10)));
  const parallel = Number(arg('--parallel', 3));
  let cost = 0; let wrote = 0; const pending = [...list];
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (;;) {
      const s = pending.shift(); if (!s) return;
      const r = await one(s).catch((e) => ({ id: s.id, ok: false, reason: String(e.message || e).slice(0, 200), cost: 0, seconds: 0 }));
      cost += r.cost || 0; if (r.ok) wrote++; else tried[s.id] = { at: new Date().toISOString(), reason: r.reason };
      const line = `${new Date().toISOString()} ${r.ok ? 'wrote ' : 'failed'} ${r.id} ${r.ok ? `${r.proven}/${r.examples} examples proven` : r.reason} (${r.seconds}s, $${(r.cost || 0).toFixed(2)} list price)`;
      console.log(line); appendFileSync(LOG, `${line}\n`);
      writeFileSync(new URL('data/guide-tries.json', root), `${JSON.stringify(tried, null, 1)}\n`);
    }
  }));
  console.log(`guides: wrote ${wrote} of ${list.length}; list price $${cost.toFixed(2)} (counts against the plan's allowance, not a charge)`);
}
