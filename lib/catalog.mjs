// The pure half of the index: reading the community lists, deciding what is
// "data", folding duplicates, and judging a check's result. Tested.

/** The lists' sections we keep (facts you can look up), under our own names. Everything else is a service that does something. */
export const DATA_CATEGORIES = {
  Animals: 'Animals & nature', Anime: 'Film, TV & anime', 'Art & Design': 'Art & museums', Books: 'Books & words', Dictionaries: 'Books & words',
  Calendar: 'Calendar & holidays', Cryptocurrency: 'Money & markets', 'Currency Exchange': 'Money & markets', Finance: 'Money & markets',
  Disasters: 'Weather & environment', Environment: 'Weather & environment', Weather: 'Weather & environment',
  Education: 'Education', Entertainment: 'Film, TV & anime', Video: 'Film, TV & anime', Events: 'Events',
  'Food & Drink': 'Food & drink', 'Games & Comics': 'Games & comics', Geocoding: 'Maps & places', Government: 'Government',
  Health: 'Health', Jobs: 'Jobs', Music: 'Music', News: 'News', 'Open Data': 'Open data', Patent: 'Government',
  'Science & Math': 'Science & space', 'Sports & Fitness': 'Sports', Transportation: 'Transport', Vehicle: 'Transport',
};

const cell = (s) => s.replace(/`/g, '').trim();
const yes = (s) => (/^yes$/i.test(cell(s)) ? true : /^no$/i.test(cell(s)) ? false : null);
/** What a list says about keys, in our three words. */
export function authOf(s) {
  const a = cell(s || '').toLowerCase();
  if (!a || a === 'no') return 'none';
  if (a.includes('oauth')) return 'oauth';
  if (a.includes('key') || a.includes('token') || a.includes('agent')) return 'key';
  return 'unknown';
}

/** Rows of a public-apis style README: `### Category` then `| [Name](url) | description | auth | https | cors |`. */
export function parseList(md, origin) {
  const out = []; let category = null;
  for (const line of md.split('\n')) {
    const h = line.match(/^#{2,3}\s+(.*)$/);
    if (h) { category = h[1].replace(/[^\w &]/g, '').trim(); continue; }
    const m = line.match(/^\|\s*\[([^\]]+)\]\(([^)\s]+)\)\s*\|(.*)\|\s*$/);
    if (!m || !category) continue;
    const cols = m[3].split('|');
    if (cols.length < 4) continue; // the sponsor tables have no auth/https/cors columns
    const [description, auth, https, cors] = [cols.slice(0, cols.length - 3).join('|'), ...cols.slice(-3)];
    out.push({ name: m[1].trim(), url: m[2].replace(/[?&]utm_[^#]*$/, ''), description: cell(description), category, auth: authOf(auth), https: yes(https), cors: yes(cors), origin });
  }
  return out;
}

/** Our own entries (data/curated.txt): `name | docs | category | key | sample | contains | what it is | notes`. */
export function parseCurated(text) {
  return text.split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((line) => {
    const [name, url, category, auth, sampleRaw = '', contains = '', description = '', notes = ''] = line.split('|').map((x) => x.trim());
    const fmt = sampleRaw.match(/^(xml|csv):/);
    const sample = sampleRaw ? { url: sampleRaw.replace(/^(xml|csv):/, ''), format: fmt ? fmt[1] : 'json', ...(contains ? { contains } : {}) } : undefined;
    return { name, url, description, category, auth, ...(notes ? { notes } : {}), ...(sample ? { sample } : {}), origin: 'curated', curated: true };
  });
}

/** One key per site-and-path, so the same API from two lists folds together. */
export function hostKey(url) {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch { return String(url).toLowerCase(); }
}
export const slug = (name) => String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Fold duplicates (same site-and-path, or the same name in the same category):
 * the first one in wins, so pass curated entries first. Later ones add their
 * origin. Ids are unique slugs.
 */
export function mergeSources(rows, { hostKey: hk = hostKey, slug: sl = slug } = {}) {
  const byKey = new Map(); const out = []; const ids = new Set();
  for (const r of rows) {
    if (!r.url || !/^https?:\/\//.test(r.url)) continue;
    const keys = [hk(r.url), `${sl(r.name)}|${r.category}`];
    const had = keys.map((k) => byKey.get(k)).find(Boolean);
    if (had) { if (!had.origins.includes(r.origin)) had.origins.push(r.origin); for (const k of keys) byKey.set(k, had); continue; }
    let id = sl(r.name) || 'source'; for (let n = 2; ids.has(id); n++) id = `${sl(r.name)}-${n}`;
    ids.add(id);
    const { origin, ...rest } = r;
    const row = { id, ...rest, origins: [origin] };
    out.push(row); for (const k of keys) byKey.set(k, row);
  }
  return out;
}

/**
 * What one request tells us. `kind`: 'page' (the documentation) or 'sample' (a real request for data).
 *   ok       answered as it should
 *   blocked  the site is there but turns scripts away (401/403/429, or a bot wall): a person can still open it
 *   broken   answered, but not with what was expected (a sample that isn't the data any more)
 *   dead     no answer, no such host, 404/410, or a server error
 */
export function judge({ kind = 'page', status, error, body = '', expect } = {}) {
  if (error) return { state: 'dead', why: error };
  if ([401, 403, 405, 406, 429, 451].includes(status) || status === 999) return { state: 'blocked', why: `answers ${status}` };
  if (status === 404 || status === 410) return { state: 'dead', why: `answers ${status}` };
  if (status >= 500) return { state: 'dead', why: `server error ${status}` };
  if (!(status >= 200 && status < 300)) return { state: 'dead', why: `answers ${status}` };
  if (kind !== 'sample') return { state: 'ok', why: '' };
  const text = String(body).trim();
  if (!text) return { state: 'broken', why: 'answered with nothing' };
  const want = expect?.format || 'json';
  if (want === 'json') { try { JSON.parse(text); } catch { return { state: 'broken', why: /^</.test(text) ? 'answered with a web page, not data' : 'answer is not JSON' }; } }
  if (want === 'xml' && !/^<\?xml|^<[a-zA-Z]/.test(text)) return { state: 'broken', why: 'answer is not XML' };
  if (want === 'csv' && (/^<(!doctype|html)/i.test(text) || !/[,;\t]/.test(text.split('\n')[0]))) return { state: 'broken', why: 'answer is not a table' };
  if (expect?.contains && !text.includes(expect.contains)) return { state: 'broken', why: `answer no longer mentions “${expect.contains}”` };
  return { state: 'ok', why: '' };
}

/** Is this content type data (JSON, CSV, XML feeds), not a web page? */
export const isData = (type) => /json|csv|geo\+|^(application|text)\/xml$|rss|atom/.test(String(type || '')) && !/html/.test(String(type || ''));

/** A source's standing from its two checks: the sample decides when there is one. */
export function standing(page, sample) {
  if (sample) return sample.state === 'ok' ? 'working' : sample.state === 'blocked' ? 'blocked' : page?.state === 'dead' ? 'dead' : 'broken';
  return page?.state === 'ok' ? 'reachable' : page?.state === 'blocked' ? 'blocked' : 'dead';
}

/** Days in a row a source has been in its present standing, and how often it worked, from the kept history (newest last). */
export function record(history) {
  const good = (s) => s === 'working' || s === 'reachable';
  const last = history.at(-1);
  let streak = 0; for (let i = history.length - 1; i >= 0 && history[i].s === last?.s; i--) streak++;
  return { days: history.length, streak, upPct: history.length ? Math.round((history.filter((h) => good(h.s)).length / history.length) * 100) : null };
}

/** Add one day's standings to the kept history ({ id: [{ d, s }] }, newest last, one entry a day, `keep` days). */
export function addDay(history, results, day, keep = 90) {
  const out = { ...history };
  for (const [id, r] of Object.entries(results)) {
    const h = (out[id] || []).filter((x) => x.d !== day);
    h.push({ d: day, s: r.standing });
    out[id] = h.slice(-keep);
  }
  return out;
}

const WORDS = {
  working: 'Working', reachable: 'Page loads', blocked: 'Blocks scripts', broken: 'Changed', dead: 'Not answering',
};
/** The standing in the page's words. */
export const standingWord = (s) => WORDS[s] || s;

/**
 * What the site and other programs read: every source with its standing.
 * `since` = days in a row in this standing (as far back as the kept history goes).
 */
export function publishRows(sources, status, history = {}) {
  return sources.map((s) => {
    const r = status.sources?.[s.id];
    const rec = record(history[s.id] || []);
    const failing = r && (r.sample && r.sample.state !== 'ok' ? r.sample : r.page.state !== 'ok' ? r.page : null);
    return {
      id: s.id, name: s.name, category: s.category, description: s.description, docs: s.url, key: s.auth,
      ...(s.notes ? { notes: s.notes } : {}), ...(s.curated ? { reviewed: true } : {}),
      ...(s.sample ? { sample: s.sample.url, sampleFormat: s.sample.format } : r?.direct ? { sample: s.url, sampleFormat: 'json' } : {}),
      standing: r?.standing || 'unchecked', ...(failing ? { why: failing.why } : {}),
      ...(r ? { ms: (r.sample || r.page).ms } : {}), ...(rec.days ? { since: rec.streak, daysWatched: rec.days, upPct: rec.upPct } : {}),
      ...(s.https === false ? { https: false } : {}), ...(s.cors != null ? { cors: s.cors } : {}),
    };
  });
}
export function summarize(rows, checkedAt) {
  const count = (f) => rows.filter(f).length;
  return {
    checkedAt, total: rows.length,
    working: count((r) => r.standing === 'working'), reachable: count((r) => r.standing === 'reachable'),
    blocked: count((r) => r.standing === 'blocked'), broken: count((r) => r.standing === 'broken'), dead: count((r) => r.standing === 'dead'),
    noKey: count((r) => r.key === 'none'), reviewed: count((r) => r.reviewed),
  };
}
