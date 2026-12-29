// "The state of public data": one page, rewritten after every nightly check
// from that night's results. Pure; tested.
import { esc } from './pages.mjs';

const pct = (n, of) => (of ? `${Math.round((n / of) * 100)}%` : '0%');
const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

/** The numbers the page states, worked out from the published rows. */
export function reportFacts(rows) {
  const count = (f) => rows.filter(f).length;
  const total = rows.length;
  const byCategory = [...new Set(rows.map((r) => r.category))].map((c) => {
    const mine = rows.filter((r) => r.category === c);
    const gone = mine.filter((r) => r.standing === 'dead').length;
    return { category: c, total: mine.length, working: mine.filter((r) => r.standing === 'working').length, blocked: mine.filter((r) => r.standing === 'blocked').length, dead: gone, deadPct: Math.round((gone / mine.length) * 100) };
  }).sort((a, b) => b.deadPct - a.deadPct || b.total - a.total);
  const guides = rows.filter((r) => r.guide);
  const examples = guides.reduce((n, r) => n + (r.examples || (r.sample ? 1 : 0)), 0);
  const examplesOk = guides.reduce((n, r) => n + (r.examples ? r.examplesOk || 0 : r.sample && r.standing === 'working' ? 1 : 0), 0);
  const use = {}; for (const r of guides) use[r.use || 'unclear'] = (use[r.use || 'unclear'] || 0) + 1;
  return {
    total, working: count((r) => r.standing === 'working'), reachable: count((r) => r.standing === 'reachable'), blocked: count((r) => r.standing === 'blocked'),
    broken: count((r) => r.standing === 'broken'), dead: count((r) => r.standing === 'dead'), noKey: count((r) => r.key === 'none'), needKey: count((r) => r.key === 'key' || r.key === 'oauth'),
    noHttps: count((r) => r.https === false), guides: guides.length, examples, examplesOk, use, byCategory,
    gone: rows.filter((r) => r.standing === 'dead').sort((a, b) => (b.since || 0) - (a.since || 0) || a.name.localeCompare(b.name)),
    walls: rows.filter((r) => r.standing === 'blocked' && r.key === 'none').sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function reportPage(rows, checkedAt, findings = [], stamp = '') {
  const f = reportFacts(rows);
  const li = (r) => `<li><b>${esc(r.name)}</b> <span class="muted">${esc(r.category)}${r.why ? ` · ${esc(r.why)}` : ''}</span></li>`;
  const u = (k) => f.use[k] || 0;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>The state of public data sources · Public Data Depot</title>
  <meta name="description" content="We ask ${f.total.toLocaleString('en-US')} public data sources every night whether they still answer. ${f.dead} do not, ${f.blocked} turn programs away.">
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)">
  <link rel="canonical" href="https://publicdatadepot.com/report/">
  <link rel="icon" href="/icon.svg">
  <link rel="stylesheet" href="/style.css?b=${esc(stamp)}">
</head>
<body class="guide report">
  <header class="top"><div class="wrap">
    <p class="crumb"><a href="/">Public Data Depot</a> · Report</p>
    <h1>The state of public data sources</h1>
    <p class="lede">Every night we ask ${f.total.toLocaleString('en-US')} places that publish public data whether they still answer. This page is rewritten after each check. Last check: ${esc(day(checkedAt))}.</p>
  </div></header>
  <main class="wrap">
    <dl class="facts big">
      <div><dt>Not answering at all</dt><dd>${f.dead} <span>${pct(f.dead, f.total)}</span></dd></div>
      <div><dt>Turn programs away</dt><dd>${f.blocked} <span>${pct(f.blocked, f.total)}</span></dd></div>
      <div><dt>Answered a real request for data</dt><dd>${f.working} <span>${pct(f.working, f.total)}</span></dd></div>
      <div><dt>Documentation loads, nothing tested yet</dt><dd>${f.reachable.toLocaleString('en-US')} <span>${pct(f.reachable, f.total)}</span></dd></div>
    </dl>
    <section><h2>What the numbers mean</h2>
      <p>The sources come from the best-known public lists of free APIs, plus ones we added ourselves. Those lists are maintained by hand, and nobody goes back to check. We do, with a program, every night.</p>
      <ul>
        <li><b>Not answering</b> means no reply, a missing page or a server error, after a second try.</li>
        <li><b>Turns programs away</b> means the site is up but refuses a plain request from a program: a bot wall, a login, or a rate limit. A person in a browser may still get in. A program, or an AI model working for you, may not.</li>
        <li><b>Answered a real request</b> means we asked for actual data and got it. So far we do that for the ${f.guides} sources that have a guide, and for list entries whose link is itself data. For the rest we only know the documentation is still there.</li>
      </ul>
    </section>
    ${findings.length ? `<section><h2>Changes we caught</h2><p>Things that still work the old way in most tutorials, and in what most AI models remember.</p><ul class="findings">${findings.map((x) => `<li><b>${esc(x.headline)}</b> ${esc(x.detail)} <span class="muted">Found ${esc(x.found)}.</span>${x.id ? ` <a href="/sources/${esc(x.id)}/">Guide</a>` : ''}</li>`).join('')}</ul></section>` : ''}
    <section><h2>The guides so far</h2>
      <p>${f.guides} sources have a guide with example requests. At the last check ${f.examplesOk} of their ${f.examples} runnable examples answered.</p>
      <p>What you are allowed to do with the data, across those ${f.guides}: ${u('anything')} can be used for anything, ${u('credit')} ask for credit, ${u('noncommercial')} allow only personal or non-commercial use, and for ${u('unclear')} we could not find clear terms.</p>
    </section>
    <section><h2>Keys</h2><p>${f.noKey.toLocaleString('en-US')} of the ${f.total.toLocaleString('en-US')} sources say they need no key (${pct(f.noKey, f.total)}); ${f.needKey} need a free key or a sign-in. ${f.noHttps ? `${f.noHttps} still do not offer a secure (https) address.` : ''}</p></section>
    <section><h2>By category</h2>
      <div class="tablewrap"><table><thead><tr><th>Category</th><th>Sources</th><th>Not answering</th><th>Turn programs away</th><th>Answered a request</th></tr></thead>
      <tbody>${f.byCategory.map((c) => `<tr><td>${esc(c.category)}</td><td>${c.total}</td><td>${c.dead} (${c.deadPct}%)</td><td>${c.blocked}</td><td>${c.working}</td></tr>`).join('')}</tbody></table></div>
    </section>
    <section><h2>Needs no key, but turns programs away (${f.walls.length})</h2><p>Listed as open, yet a plain request from a program is refused.</p><details><summary>Show all ${f.walls.length}</summary><ul>${f.walls.map(li).join('')}</ul></details></section>
    <section><h2>Not answering (${f.gone.length})</h2><details><summary>Show all ${f.gone.length}</summary><ul>${f.gone.map(li).join('')}</ul></details></section>
    <section class="foot"><p>The data behind this page is free to use: <a href="/v1/sources.json">sources.json</a>. Found a mistake? <a href="/?report=report">Tell us</a>.</p></section>
  </main>
  <script type="module">import { trackUsage, trackEvent } from '/usage.js'; trackUsage('data-index'); trackEvent('report-opened');</script>
</body>
</html>
`;
}
