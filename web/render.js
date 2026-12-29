// The pure pieces of the page: which sources match, and the words for each.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const STANDINGS = [
  ['working', 'Working', 'Answered a real request for data at the last check.'],
  ['reachable', 'Page loads', 'Its documentation page loads. Not yet tested with a real request.'],
  ['blocked', 'Blocks scripts', 'The site is there but turned our check away (a bot wall, a login, or a rate limit).'],
  ['broken', 'Changed', 'It answers, but not with the data it used to.'],
  ['dead', 'Not answering', 'No answer, a missing page, or a server error.'],
];
export const standingWord = (s) => (STANDINGS.find((x) => x[0] === s) || [s, 'Not checked yet'])[1];
export const USE_WORDS = { anything: 'Use for anything', credit: 'Credit required', noncommercial: 'Non-commercial only', unclear: 'Terms unclear' };
export const KEY_WORDS = { none: 'No key needed', key: 'Free key needed', oauth: 'Sign-in needed', unknown: 'Key: not known' };

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const RANK = { working: 0, reachable: 1, blocked: 2, broken: 3, dead: 4, unchecked: 5 };

/** The sources that match what is typed and ticked: reviewed and working ones first, then by name. */
export function filterSources(rows, { q = '', category = '', standing = '', noKey = false, proven = false, guided = false } = {}) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (category && r.category !== category) return false;
    if (standing && r.standing !== standing) return false;
    if (noKey && r.key !== 'none') return false;
    if (proven && r.standing !== 'working') return false;
    if (guided && !r.guide) return false;
    if (!words.length) return true;
    const hay = fold(`${r.name} ${r.description} ${r.category} ${r.notes || ''}`);
    return words.every((w) => hay.includes(w));
  }).sort((a, b) => (b.guide ? 1 : 0) - (a.guide ? 1 : 0) || (b.reviewed ? 1 : 0) - (a.reviewed ? 1 : 0) || RANK[a.standing] - RANK[b.standing] || a.name.localeCompare(b.name));
}

export function categoriesOf(rows) {
  const n = {};
  for (const r of rows) n[r.category] = (n[r.category] || 0) + 1;
  return Object.entries(n).sort((a, b) => a[0].localeCompare(b[0]));
}

/** "for 3 days", "since last night's check"; nothing until there are two days to compare. */
export function sinceWords(r) {
  if (!r.since || r.daysWatched < 2) return '';
  return r.since >= r.daysWatched ? `every day we have checked (${r.daysWatched})` : r.since === 1 ? 'since the last check' : `for ${r.since} days`;
}

/** The line under a failing source: what happened, in a sentence. */
export function troubleLine(r) {
  if (r.standing === 'working' || r.standing === 'reachable' || r.standing === 'unchecked') return '';
  const what = r.standing === 'blocked' ? 'Turned our check away' : r.standing === 'broken' ? 'The sample request stopped working' : 'Did not answer';
  return `${what}${r.why ? `: ${r.why}` : ''}${sinceWords(r) ? `, ${sinceWords(r)}` : ''}.`;
}

export function whenWords(iso, now = Date.now()) {
  if (!iso) return 'not yet';
  const h = (now - new Date(iso).getTime()) / 3600000;
  if (h < 1) return 'in the last hour';
  if (h < 36) return `${Math.round(h)} hours ago`;
  return `${Math.round(h / 24)} days ago`;
}
