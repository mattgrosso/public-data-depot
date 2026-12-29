// web/ -> dist/, with the build stamp and the Lambda's address written in.
// Also writes dist/v1/*.json from the laptop's own data/ so `yarn build` can be
// looked at locally; the deploy leaves v1/ to the Lambda.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { publishRows, summarize, standingsFile } from '../lib/catalog.mjs';
import { guidePage, guideJson, sitemap } from '../lib/pages.mjs';
import { reportPage } from '../lib/report.mjs';
const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const pkg = JSON.parse(read('package.json'));
const config = JSON.parse(readFileSync(`${homedir()}/.config/data-index/config.json`, 'utf8'));
const builtAt = new Date().toISOString();
const stamp = `${pkg.version}-${builtAt.replace(/\D/g, '').slice(0, 14)}`;
rmSync(new URL('dist', root), { recursive: true, force: true });
mkdirSync(new URL('dist/v1', root), { recursive: true });
for (const f of readdirSync(new URL('web', root))) {
  if (f.endsWith('.test.mjs')) continue;
  if (/\.(html|js|css|txt)$/.test(f)) writeFileSync(new URL(`dist/${f}`, root), read(`web/${f}`).replaceAll('__BUILD__', stamp).replaceAll('__API__', config.apiBase.replace(/\/$/, '')));
  else copyFileSync(new URL(`web/${f}`, root), new URL(`dist/${f}`, root));
}
writeFileSync(new URL('dist/build.json', root), JSON.stringify({ version: pkg.version, builtAt, stamp }));
// A page and a JSON file for every source that has a guide.
const catalog = JSON.parse(read('data/sources.json'));
const guided = catalog.filter((s) => s.guide);
mkdirSync(new URL('dist/guides', root), { recursive: true });
for (const s of guided) {
  const g = JSON.parse(read(`guides/${s.id}.json`));
  mkdirSync(new URL(`dist/sources/${s.id}`, root), { recursive: true });
  writeFileSync(new URL(`dist/sources/${s.id}/index.html`, root), guidePage(s, g, stamp));
  writeFileSync(new URL(`dist/guides/${s.id}.json`, root), JSON.stringify(guideJson(s, g)));
}
writeFileSync(new URL('dist/sitemap.xml', root), sitemap(guided.map((s) => s.id), builtAt.slice(0, 10)));
writeFileSync(new URL('dist/robots.txt', root), 'User-agent: *\nAllow: /\nSitemap: https://publicdatadepot.com/sitemap.xml\n');
if (existsSync(new URL('data/status.json', root))) {
  const status = JSON.parse(read('data/status.json'));
  const history = existsSync(new URL('data/history.json', root)) ? JSON.parse(read('data/history.json')) : {};
  const rows = publishRows(JSON.parse(read('data/sources.json')), status, history);
  const summary = summarize(rows, status.checkedAt);
  writeFileSync(new URL('dist/v1/sources.json', root), JSON.stringify({ ...summary, sources: rows }));
  writeFileSync(new URL('dist/v1/working.json', root), JSON.stringify({ ...summary, sources: rows.filter((r) => r.standing === 'working') }));
  writeFileSync(new URL('dist/v1/summary.json', root), JSON.stringify(summary));
  mkdirSync(new URL('dist/report', root), { recursive: true });
  writeFileSync(new URL('dist/report/index.html', root), reportPage(rows, status.checkedAt, JSON.parse(read('data/findings.json')), stamp));
  writeFileSync(new URL('dist/v1/standings.json', root), JSON.stringify(standingsFile(JSON.parse(read('data/sources.json')), status, history)));
}
console.log(`built ${stamp}: ${guided.length} guide pages`);
