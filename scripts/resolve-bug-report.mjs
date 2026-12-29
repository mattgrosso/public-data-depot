// yarn resolve-bug-report <id> --understood "..." --fixed "..."   (shown in the app once)
// yarn resolve-bug-report <id> --silent                           (no notice)
import { workerApi } from './bugApi.mjs';

const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith('--') && !['--understood', '--fixed'].includes(args[args.indexOf(a) - 1]));
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const silent = args.includes('--silent');
const understood = flag('--understood');
const fixed = flag('--fixed');

if (!id) { console.error('Usage: resolve-bug-report <id> (--understood "..." --fixed "..." | --silent)'); process.exit(1); }
if (!silent && !(understood && fixed)) { console.error('Choose: --understood and --fixed (tells the reporter what happened), or --silent.'); process.exit(1); }
await workerApi('/worker/bugs/resolve', { method: 'POST', body: JSON.stringify({ id, silent, understood, fixed }) });
console.log(`Resolved ${id}${silent ? ' (silent)' : ''}.`);
