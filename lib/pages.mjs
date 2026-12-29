// A source's guide as a page of plain HTML (built at deploy; guide.js adds last night's result).
import { USES, aiPaste, needsKey } from './guide.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = { none: 'No key needed', key: 'Free key needed', oauth: 'Sign-in needed' };
/** `code` in the model's sentences becomes <code>; everything else is escaped text. */
const prose = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

export function guidePage(source, guide, stamp) {
  const paste = aiPaste(source, guide);
  const examples = guide.examples.map((e, i) => `
      <li class="example" data-example="${i}">
        <h3>${esc(e.title)}</h3>
        <div class="sample"><code>${esc(e.url)}</code><button type="button" data-copy="${esc(e.url)}">Copy</button></div>
        <p class="returns">${prose(e.returns)}</p>
        <p class="tested">${e.tested ? `<span class="badge working" data-example-badge>Answered when this guide was written</span>` : `<span class="badge reachable">Needs your key, so we can’t run it</span>`}</p>
        ${e.preview ? `<details><summary>What came back</summary><pre>${esc(e.preview)}</pre></details>` : ''}
      </li>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(source.name)}: how to use it · Public Data Depot</title>
  <meta name="description" content="${esc(guide.summary.slice(0, 180))}">
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)">
  <link rel="canonical" href="https://publicdatadepot.com/sources/${esc(source.id)}/">
  <link rel="alternate" type="application/json" href="/guides/${esc(source.id)}.json">
  <link rel="icon" href="/icon.svg?b=${stamp}">
  <link rel="stylesheet" href="/style.css?b=${stamp}">
</head>
<body class="guide" data-id="${esc(source.id)}">
  <header class="top"><div class="wrap">
    <p class="crumb"><a href="/">Public Data Depot</a> · ${esc(source.category)}</p>
    <div class="row-head"><h1>${esc(source.name)}</h1><span id="standing" class="badge" hidden></span></div>
    <p id="standingLine" class="meta" hidden></p>
    <p class="lede">${prose(guide.summary)}</p>
  </div></header>
  <main class="wrap">
    <dl class="facts">
      <div><dt>Key</dt><dd>${esc(KEY[guide.access.key])}</dd></div>
      <div><dt>What you may do</dt><dd>${esc(USES[guide.terms.use])}</dd></div>
      <div class="wide"><dt>Limits</dt><dd>${prose(guide.limits || 'None published.')}</dd></div>
    </dl>
    ${guide.goodFor.length ? `<section><h2>Good for</h2><ul>${guide.goodFor.map((x) => `<li>${prose(x)}</li>`).join('')}</ul></section>` : ''}
    <section><h2>Getting in</h2><p>${prose(guide.access.how)}</p>${guide.access.signupUrl ? `<p><a href="${esc(guide.access.signupUrl)}" rel="noopener nofollow">Get a key</a></p>` : ''}</section>
    <section><h2>Requests that work</h2><ol class="examples">${examples}</ol></section>
    ${guide.gotchas.length ? `<section><h2>Watch out for</h2><ul>${guide.gotchas.map((x) => `<li>${prose(x)}</li>`).join('')}</ul></section>` : ''}
    <section><h2>What you may do with it</h2><p>${prose(guide.terms.line)}</p>${guide.terms.termsUrl ? `<p><a href="${esc(guide.terms.termsUrl)}" rel="noopener nofollow">Their terms</a></p>` : ''}</section>
    <section><h2>Give this to your AI</h2>
      <p class="muted">Paste this into Claude or any other model and it will know how to use this source.</p>
      <pre id="paste" class="paste">${esc(paste)}</pre>
      <button type="button" class="primary" data-copy-from="paste">Copy for your AI</button>
    </section>
    <section class="foot">
      <p><a href="${esc(source.url)}" rel="noopener nofollow">${esc(source.name)}’s own documentation</a></p>
      <p>This guide was written on ${esc(guide.writtenAt)} by Claude from the source’s documentation. ${guide.proven ? `We ran ${guide.proven === 1 ? 'its example' : `${guide.proven} of its examples`} ourselves and run ${guide.proven === 1 ? 'it' : 'them'} again every night.` : 'Its examples need a key, so we have not run them; we check each night that the documentation is still there.'} <a href="/?report=${esc(source.id)}">Something wrong on this page?</a></p>
      <p class="muted">Also as <a href="/guides/${esc(source.id)}.json">JSON</a>.</p>
    </section>
  </main>
  <div id="toast" class="toast" hidden></div>
  <script type="module" src="/guide.js?b=${stamp}"></script>
</body>
</html>
`;
}

/** The guide as a program reads it: the guide plus the source's own fields and the paste. */
export const guideJson = (source, guide) => ({ id: source.id, name: source.name, category: source.category, docs: source.url, page: `https://publicdatadepot.com/sources/${source.id}/`, ...guide, examples: guide.examples.map(({ preview, ...e }) => ({ ...e, needsKey: needsKey(e.url) })), forYourAi: aiPaste(source, guide) });

export function sitemap(ids, day) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>https://publicdatadepot.com/</loc><lastmod>${day}</lastmod></url>\n<url><loc>https://publicdatadepot.com/report/</loc><lastmod>${day}</lastmod></url>\n${ids.map((id) => `<url><loc>https://publicdatadepot.com/sources/${id}/</loc></url>`).join('\n')}\n</urlset>\n`;
}
