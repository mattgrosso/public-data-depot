// Asks every source whether it still answers. No dependencies: runs the same
// on the laptop (scripts/check.mjs) and in the nightly Lambda.
import { judge, standing, isData, publicUrl, sampleOf } from './catalog.mjs';

export const AGENT = 'PublicDataDepot/0.2 (a nightly availability check; https://publicdatadepot.com/)';

export async function ask(url, { kind, expect, timeoutMs = 15000, cap = 400000, keep = false }) {
  const started = Date.now();
  if (!publicUrl(url)) return { ...judge({ error: 'not a public web address' }), ms: 0 };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': AGENT, accept: kind === 'sample' ? 'application/json, text/csv, application/xml, */*' : 'text/html, */*' } });
    let body = '';
    if (kind === 'sample' && res.ok) {
      // Read only the start: enough to tell data from an error page.
      const reader = res.body.getReader(); const dec = new TextDecoder(); let n = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; body += dec.decode(value, { stream: true }); if (n > cap) { ctl.abort(); break; } }
      if (n > cap) {
        // A long answer cut short can't be parsed whole: judge its opening and the word it should mention.
        const html = /^\s*<(!doctype|html)/i.test(body) && (expect?.format || 'json') !== 'xml';
        const missing = expect?.contains && !body.includes(expect.contains);
        return { state: html || missing ? 'broken' : 'ok', why: html ? 'answered with a web page, not data' : missing ? `answer no longer mentions “${expect.contains}”` : '', status: res.status, ms: Date.now() - started };
      }
    } else { try { await res.body?.cancel(); } catch { /* nothing to free */ } }
    return { ...judge({ kind, status: res.status, body, expect }), status: res.status, ms: Date.now() - started, type: (res.headers.get('content-type') || '').split(';')[0].trim(), ...(keep ? { body } : {}) };
  } catch (e) {
    const why = e.name === 'AbortError' ? `no answer in ${timeoutMs / 1000} seconds` : (e.cause?.code || e.cause?.message || e.message || 'failed').toString().slice(0, 80);
    return { ...judge({ error: why }), ms: Date.now() - started };
  } finally { clearTimeout(timer); }
}

/** One retry for a dead answer, a moment later: a single dropped connection shouldn't mark a source dead. */
async function askTwice(url, opts) {
  const first = await ask(url, opts);
  if (first.state !== 'dead') return first;
  await new Promise((r) => setTimeout(r, 2500));
  return ask(url, opts);
}

/**
 * Check every source. One request at a time per host (lists hold many APIs on
 * one site), `concurrency` hosts at once.
 * @returns { [id]: { standing, page: {state, why, status, ms}, sample?: {...} } }
 */
export async function checkAll(sources, { concurrency = 30, onProgress } = {}) {
  const byHost = new Map();
  const host = (u) => { try { return new URL(u).hostname; } catch { return u; } };
  for (const s of sources) { const h = host(s.samples?.[0]?.url || s.sample?.url || s.url); if (!byHost.has(h)) byHost.set(h, []); byHost.get(h).push(s); }
  const queues = [...byHost.values()]; const out = {}; let done = 0;
  async function worker() {
    for (;;) {
      const q = queues.pop(); if (!q) return;
      for (const s of q) {
        // Every example on the source's guide is asked; any that answers proves the source.
        const list = s.samples || (s.sample ? [s.sample] : []);
        const samples = [];
        for (const ex of list) { samples.push(await askTwice(ex.url, { kind: 'sample', expect: ex })); if (list.length > 1) await new Promise((r) => setTimeout(r, 400)); }
        const sample = sampleOf(samples);
        // A working sample proves the source; the documentation page is still worth a look for link rot.
        const page = await askTwice(s.url, { kind: 'page' });
        // A list's link that itself answers with data (random.dog/woof.json) is a keyless request that worked.
        const direct = !sample && page.state === 'ok' && isData(page.type);
        out[s.id] = { standing: direct ? 'working' : standing(page, sample), page, ...(sample ? { sample } : {}), ...(samples.length > 1 ? { samples } : {}), ...(direct ? { direct: true } : {}) };
        done++; if (onProgress && done % 100 === 0) onProgress(done, sources.length);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return out;
}
