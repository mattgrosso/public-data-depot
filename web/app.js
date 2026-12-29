import { esc, STANDINGS, standingWord, KEY_WORDS, USE_WORDS, filterSources, categoriesOf, troubleLine, whenWords } from './render.js';
import { trackUsage, trackEvent } from './usage.js';

const BUILD = '__BUILD__';
const API = '__API__';
const $ = (s) => document.querySelector(s);
const PAGE = 60;
let data = null; let shown = PAGE;
const view = { q: '', category: '', standing: '', noKey: false, proven: false, guided: false };

const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
const reporter = () => { let id = store.get('pdi.reporter'); if (!id) { id = Math.random().toString(36).slice(2, 12); store.set('pdi.reporter', id); } return id; };
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }

function rowHtml(r) {
  const trouble = troubleLine(r);
  const meta = [esc(r.category), KEY_WORDS[r.key] || '', USE_WORDS[r.use] || '', r.https === false ? 'No HTTPS' : ''].filter(Boolean).join(' · ');
  const href = r.guide ? `sources/${esc(r.id)}/` : esc(r.docs);
  return `<li>
    <div class="row-head"><h3><a href="${href}"${r.guide ? '' : ' rel="noopener nofollow" target="_blank"'}>${esc(r.name)}</a></h3>
      <span class="badge ${esc(r.standing)}">${esc(standingWord(r.standing))}</span>${r.guide ? `<a class="guidelink" href="${href}">How to use it →</a>` : ''}</div>
    <p class="desc">${esc(r.description)}</p>
    <p class="meta">${meta}${r.notes ? ` · ${esc(r.notes)}` : ''}</p>
    ${trouble ? `<p class="trouble ${r.standing === 'dead' ? 'dead' : ''}">${esc(trouble)}</p>` : ''}
    ${r.sample ? `<div class="sample"><code>${esc(r.sample)}</code><button type="button" data-copy="${esc(r.sample)}">Copy</button></div>` : ''}
  </li>`;
}

function draw() {
  if (!data) return;
  const rows = filterSources(data.sources, view);
  $('#count').textContent = `${rows.length.toLocaleString()} of ${data.total.toLocaleString()} sources`;
  $('#list').innerHTML = rows.length ? rows.slice(0, shown).map(rowHtml).join('') : '<li class="empty">Nothing matches. Try fewer words, or clear a filter.</li>';
  $('#more').hidden = rows.length <= shown;
  $('#more').textContent = `Show ${Math.min(PAGE, rows.length - shown)} more`;
  for (const b of document.querySelectorAll('#tally button')) b.setAttribute('aria-pressed', String(b.dataset.standing === view.standing));
}

function drawTop() {
  $('#lede').textContent = `${data.total.toLocaleString()} places to get public data${data.guides ? `, ${data.guides.toLocaleString()} with a guide to using them` : ''}. Every one was checked ${whenWords(data.checkedAt)}.`;
  $('#tally').innerHTML = STANDINGS.filter(([k]) => data[k]).map(([k, word, title]) => `<button type="button" data-standing="${k}" title="${esc(title)}" aria-pressed="false"><b>${data[k].toLocaleString()}</b> ${esc(word.toLowerCase())}</button>`).join('');
  $('#category').innerHTML = `<option value="">Every category</option>${categoriesOf(data.sources).map(([c, n]) => `<option value="${esc(c)}">${esc(c)} (${n})</option>`).join('')}`;
}

async function load() {
  try {
    const r = await fetch('v1/sources.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    data = await r.json();
    drawTop(); draw();
  } catch { $('#list').innerHTML = '<li class="empty">The list didn’t load. Check your connection and reload.</li>'; }
}

let typing;
let searched = false;
$('#q').addEventListener('input', (e) => { clearTimeout(typing); typing = setTimeout(() => { view.q = e.target.value; shown = PAGE; draw(); if (!searched && view.q.length > 2) { searched = true; trackEvent('searched'); } }, 120); });
$('#category').addEventListener('change', (e) => { view.category = e.target.value; shown = PAGE; draw(); });
$('#noKey').addEventListener('change', (e) => { view.noKey = e.target.checked; shown = PAGE; draw(); });
$('#proven').addEventListener('change', (e) => { view.proven = e.target.checked; shown = PAGE; draw(); });
$('#guided').addEventListener('change', (e) => { view.guided = e.target.checked; shown = PAGE; draw(); });
$('#tally').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; view.standing = view.standing === b.dataset.standing ? '' : b.dataset.standing; shown = PAGE; draw(); });
$('#more').addEventListener('click', () => { shown += PAGE; draw(); });
$('#list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]'); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); toast('Copied'); trackEvent('sample-copied'); } catch { toast('Select the address and copy it'); }
});

// Sheets
const sheets = ['#aboutSheet', '#bugSheet'];
const sheetOpen = () => sheets.some((s) => !$(s).hidden);
for (const s of sheets) $(s).addEventListener('click', (e) => { if (e.target === $(s)) $(s).hidden = true; });
$('#aboutBtn').onclick = () => { $('#aboutSheet').hidden = false; trackEvent('for-ai-opened'); };
$('#aboutClose').onclick = () => { $('#aboutSheet').hidden = true; };
$('#bugBtn').onclick = () => { $('#bugSheet').hidden = false; $('#bugText').focus(); };
$('#bugCancel').onclick = () => { $('#bugSheet').hidden = true; };
$('#bugSend').onclick = async () => {
  const text = $('#bugText').value.trim(); if (!text) return;
  $('#bugSend').disabled = true;
  try {
    const r = await fetch(`${API}/bug`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, reporter: reporter(), appState: { build: BUILD, view: { ...view, q: view.q ? '(typed)' : '' }, checkedAt: data?.checkedAt, width: innerWidth } }) });
    if (!r.ok) throw new Error(String(r.status));
    $('#bugText').value = ''; $('#bugSheet').hidden = true; toast('Sent. Thank you.'); trackEvent('report-sent');
  } catch { toast('That didn’t send. Try again in a moment.'); }
  $('#bugSend').disabled = false;
};

// "A problem you reported is fixed"
async function showResolutions() {
  if (!store.get('pdi.reporter')) return;
  try {
    const { resolutions } = await (await fetch(`${API}/resolutions?reporter=${encodeURIComponent(reporter())}`)).json();
    const n = resolutions[0];
    if (!n) { $('#notices').innerHTML = ''; return; }
    $('#notices').innerHTML = `<div class="notice"><b>Something you reported is fixed.</b><br>You said: “${esc(n.reportSnippet)}”<br>${esc(n.understood)}<br>${esc(n.fixed)}<br><button id="seen" type="button">Got it</button></div>`;
    $('#seen').onclick = async () => { $('#notices').innerHTML = ''; await fetch(`${API}/resolutions/seen`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: n.id, reporter: reporter() }) }).catch(() => {}); showResolutions(); };
  } catch { /* quiet */ }
}

// Build stamp (tap reloads) and the new-version reload.
$('#stamp').onclick = () => location.reload();
async function checkVersion() {
  try {
    const b = await (await fetch('build.json', { cache: 'no-store' })).json();
    if (b.stamp === BUILD) $('#stamp').textContent = `v${b.version} · built ${new Date(b.builtAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
    else if (!sheetOpen() && !view.q) location.reload();
  } catch { /* offline */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkVersion(); load(); } });
setInterval(checkVersion, 5 * 60 * 1000);

// A guide page's "Something wrong on this page?" lands here with the source named.
const about = new URLSearchParams(location.search).get('report');
if (about && /^[a-z0-9-]{1,80}$/.test(about)) { $('#bugSheet').hidden = false; $('#bugText').value = `About the ${about} guide: `; $('#bugText').focus(); }

trackUsage('data-index');
load(); checkVersion(); showResolutions();
