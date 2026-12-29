// The nightly loop on the MacBook (launchd com.mattgrosso.data-index, 1:15am or the next time the Mac wakes):
//   1. refresh the community lists (weekly)       -> new entries arrive by themselves
//   2. the scout looks for sources we don't have  -> data/found.txt
//   3. Claude writes guides for the next batch    -> guides/<id>.json, each tested from here
//   4. commit, push, and publish the catalog and pages
// The cloud check at 3am then tests everything, new examples included.
// Once a day at most (--force to run again). Skips itself if the repo has someone's work in progress.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';

const root = new URL('../', import.meta.url).pathname;
const CONFIG = `${homedir()}/.config/data-index/config.json`;
const STATE = `${homedir()}/.config/data-index/state.json`;
const config = JSON.parse(readFileSync(CONFIG, 'utf8'));
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
const day = new Date().toLocaleDateString('en-CA'); // the local date
const log = (...a) => console.log(new Date().toISOString(), ...a);
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 3 * 60 * 60 * 1000, ...opts });
const step = (name, fn) => { try { const out = fn(); if (out) log(`${name}: ${String(out).trim().split('\n').slice(-3).join(' / ')}`); return true; } catch (e) { log(`${name} FAILED: ${String(e.stderr || e.message).trim().split('\n').slice(-3).join(' / ')}`); return false; } };

if (state.lastRun === day && !process.argv.includes('--force')) { log('already ran today'); process.exit(0); }
if (config.paused) { log('paused in config.json'); process.exit(0); }
// Only generated files may differ from the last commit; anything else is work in progress, not ours to commit.
const dirty = sh('git', ['status', '--porcelain']).split('\n').filter(Boolean).filter((l) => !/^.. (guides\/|data\/(found\.txt|sources\.json|guide-tries\.json)|raw\/)/.test(l));
if (dirty.length) { log(`skipping tonight: the repo has uncommitted work (${dirty.length} files)`); process.exit(0); }

log(`nightly ${day}: start`);
step('pull', () => sh('git', ['pull', '--ff-only', '--quiet']));
const listAge = (Date.now() - statSync(`${root}raw/public-apis.md`).mtimeMs) / 86400000;
if (listAge > 7) step('lists', () => sh('sh', ['scripts/fetch-lists.sh']));
step('ingest', () => sh('node', ['scripts/ingest.mjs']));
if (config.scout !== false) { step('scout', () => sh('node', ['worker/scout.mjs'])); step('ingest', () => sh('node', ['scripts/ingest.mjs'])); }
const n = Number(config.guidesPerNight ?? 25);
if (n > 0) step('guides', () => sh('node', ['worker/guides.mjs', '--n', String(n), '--parallel', '3']));
step('ingest', () => sh('node', ['scripts/ingest.mjs']));

// Publish only what passes the tests.
if (step('test', () => { sh('node', ['--test', 'lib/', 'web/']); return 'pass'; })) {
  const changed = sh('git', ['status', '--porcelain', 'guides', 'data/found.txt', 'data/sources.json', 'data/guide-tries.json', 'raw']).trim();
  if (changed) {
    const guides = changed.split('\n').filter((l) => /guides\//.test(l)).length;
    step('commit', () => { sh('git', ['add', 'guides', 'data/sources.json', 'data/guide-tries.json', 'raw/public-apis.md', 'raw/public-api-lists.md', ...(existsSync(`${root}data/found.txt`) ? ['data/found.txt'] : [])]); sh('git', ['commit', '-q', '-m', `Nightly ${day}: ${guides} new guides\n\nWritten and tested by the nightly worker.`]); return sh('git', ['push', '--quiet']) || 'pushed'; });
    step('build', () => sh('node', ['scripts/build.mjs']));
    step('deploy', () => { sh('sh', ['scripts/deploy-lambda.sh']); return sh('sh', ['scripts/deploy-site.sh']); });
  } else log('nothing new tonight');
}
writeFileSync(STATE, JSON.stringify({ ...state, lastRun: day, lastRunAt: new Date().toISOString() }, null, 1), { mode: 0o600 });
log(`nightly ${day}: done`);
