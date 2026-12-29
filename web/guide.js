// A guide page: last night's result for this source and each example, and the copy buttons.
import { standingWord, STANDINGS } from './render.js';
import { trackUsage, trackEvent } from './usage.js';

const BUILD = '__BUILD__';
const $ = (s) => document.querySelector(s);
const id = document.body.dataset.id;
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2400); }

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy],[data-copy-from]'); if (!b) return;
  const text = b.dataset.copy ?? document.getElementById(b.dataset.copyFrom).textContent;
  try { await navigator.clipboard.writeText(text); toast('Copied'); trackEvent(b.dataset.copyFrom ? 'ai-paste-copied' : 'sample-copied'); } catch { toast('Select the text and copy it'); }
});

const ago = (iso) => { const h = (Date.now() - new Date(iso).getTime()) / 3600000; return h < 1 ? 'in the last hour' : h < 36 ? `${Math.round(h)} hours ago` : `${Math.round(h / 24)} days ago`; };
async function standing() {
  try {
    const all = await (await fetch('/v1/standings.json', { cache: 'no-cache' })).json();
    const mine = all.s[id]; if (!mine) return;
    const [state, days, examples] = mine;
    const b = $('#standing'); b.textContent = standingWord(state); b.className = `badge ${state}`; b.hidden = false;
    const line = $('#standingLine');
    line.textContent = `${(STANDINGS.find((x) => x[0] === state) || [])[2] || ''} Checked ${ago(all.checkedAt)}${days > 1 ? `; like this for ${days} days` : ''}.`;
    line.hidden = false;
    // The tested examples, in the order the nightly check ran them.
    const badges = [...document.querySelectorAll('[data-example-badge]')];
    badges.forEach((el, i) => {
      const s = examples.length === badges.length ? examples[i] : examples.length === badges.length + 1 ? examples[i + 1] : null;
      if (!s) return;
      el.textContent = s === 'ok' ? `Answered at the last check, ${ago(all.checkedAt)}` : s === 'blocked' ? 'Turned our check away at the last check' : 'Did not answer at the last check';
      el.className = `badge ${s === 'ok' ? 'working' : s === 'blocked' ? 'blocked' : 'dead'}`;
    });
  } catch { /* the page stands without it */ }
}

async function checkVersion() {
  try { const b = await (await fetch('/build.json', { cache: 'no-store' })).json(); if (b.stamp !== BUILD && !getSelection()?.toString()) location.reload(); } catch { /* offline */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkVersion(); standing(); } });
trackUsage('data-index');
trackEvent('guide-opened');
standing();
