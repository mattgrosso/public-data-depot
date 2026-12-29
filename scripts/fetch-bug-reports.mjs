// Prints the Public Data Index's own unresolved bug reports (from its bug button), newest
// first, in the shape the house sweep (and Claude) reads.
// --all includes resolved ones.
import { workerApi } from './bugApi.mjs';

const all = process.argv.includes('--all');
const { bugs } = await workerApi(`/worker/bugs${all ? '?all=1' : ''}`);
if (!bugs.length) {
  console.log(all ? 'No bug reports yet.' : 'No unresolved bug reports (rerun with --all to see resolved ones).');
} else {
  for (const b of bugs) {
    console.log('='.repeat(72));
    console.log(`report ${b.id} - ${b.createdAt}${b.resolved ? ' [RESOLVED]' : ''}`);
    console.log(`reporter: ${b.reporter || 'Matt'}`);
    console.log(`userAgent: ${b.userAgent || 'unknown'}`);
    console.log('---');
    console.log(b.text);
    if (b.appState) console.log(`--- app state at time of report ---\n${JSON.stringify(b.appState, null, 2)}`);
  }
}
