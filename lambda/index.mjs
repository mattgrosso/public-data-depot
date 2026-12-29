// Public Data Depot's one Lambda (function URL).
//   nightly, from EventBridge: ask every source, keep the result, publish the files the site reads
//   POST /bug, GET /resolutions?reporter=, POST /resolutions/seen      the house bug button
//   POST /mcp                                                           the connector for AI apps (lib/tools.mjs)
//   worker token: GET /worker/bugs, POST /worker/bugs/resolve, POST /worker/check {only}, POST /worker/publish
// State (status, history, bug reports) is in the private bucket; the published
// files go to the site's bucket under v1/.
import { S3Client, GetObjectCommand, PutObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checkAll } from '../lib/check.mjs';
import { addDay, publishRows, summarize, standingsFile } from '../lib/catalog.mjs';
import { handleBody } from '../lib/mcp.mjs';
import { makeServer } from '../lib/tools.mjs';
import { reportPage } from '../lib/report.mjs';

const BUCKET = process.env.BUCKET;
const SITE_BUCKET = process.env.SITE_BUCKET;
const SITE_PREFIX = process.env.SITE_PREFIX || 'v1/';
const s3 = new S3Client({});
const SITE = process.env.SITE || 'https://publicdatadepot.com';
const bundled = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const VERSION = bundled('package.json').version;

// The connector reads what the site publishes, kept for five minutes.
let cached = null;
async function load() {
  if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.data;
  const r = await fetch(`${SITE}/v1/sources.json`);
  if (!r.ok) throw new Error('The directory could not be read just now. Try again in a minute.');
  cached = { at: Date.now(), data: await r.json() };
  return cached.data;
}
async function guide(id) {
  const r = await fetch(`${SITE}/guides/${id}.json`);
  if (!r.ok) throw new Error('That guide could not be read just now.');
  return r.json();
}
const mcp = makeServer({ load, guide, version: VERSION });

// How much the connector is used, counted in Workbench's Visitors tab beside the site's own visits
// (the house usage counter: a name and a count, nothing about who). Never holds up an answer for long.
const COUNTED = { initialize: 'connector-connected', find_data_sources: 'connector-search', get_source_guide: 'connector-guide-read', list_categories: 'connector-categories' };
async function count(message) {
  const names = (Array.isArray(message) ? message : [message]).map((m) => COUNTED[m?.method === 'tools/call' ? m.params?.name : m?.method]).filter(Boolean);
  if (!process.env.HIT_URL || !names.length) return;
  await Promise.all(names.map((event) => fetch(process.env.HIT_URL, { method: 'POST', headers: { 'content-type': 'text/plain', 'user-agent': `PublicDataDepot-Connector/${VERSION}` }, body: JSON.stringify({ app: 'data-index', event }), signal: AbortSignal.timeout(1500) }).catch(() => {})));
}

const sources = () => JSON.parse(readFileSync(new URL('../data/sources.json', import.meta.url), 'utf8'));

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };
const json = (statusCode, body) => ({ statusCode, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify(body) });
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const nowIso = () => new Date().toISOString();

async function getJson(key, bucket = BUCKET) {
  try { return JSON.parse(await (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body.transformToString()); } catch (e) { if (e?.name === 'NoSuchKey') return null; throw e; }
}
const putJson = (key, value, bucket = BUCKET, extra = {}) => s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: JSON.stringify(value), ContentType: 'application/json', ...extra }));
async function listKeys(prefix) {
  const keys = []; let token;
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }));
    for (const o of r.Contents || []) keys.push(o.Key);
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return keys;
}
const allBugs = async () => (await Promise.all((await listKeys('bugs/')).map((k) => getJson(k)))).filter(Boolean);
const BUG_ID = /^di-[a-z0-9]+$/;

/** Merge the catalog in this zip with the kept standings and write the public files. */
async function publish() {
  const status = (await getJson('state/status.json')) || { sources: {} };
  const history = (await getJson('state/history.json')) || {};
  const all = sources();
  const rows = publishRows(all, status, history);
  const summary = summarize(rows, status.checkedAt || null);
  const pub = { CacheControl: 'no-cache' };
  await putJson(`${SITE_PREFIX}sources.json`, { ...summary, sources: rows }, SITE_BUCKET, pub);
  await putJson(`${SITE_PREFIX}working.json`, { ...summary, sources: rows.filter((r) => r.standing === 'working') }, SITE_BUCKET, pub);
  await putJson(`${SITE_PREFIX}summary.json`, summary, SITE_BUCKET, pub);
  await putJson(`${SITE_PREFIX}standings.json`, standingsFile(all, status, history), SITE_BUCKET, pub);
  // The report page is rewritten whole from tonight's rows.
  if (status.checkedAt) await s3.send(new PutObjectCommand({ Bucket: SITE_BUCKET, Key: 'report/index.html', Body: reportPage(rows, status.checkedAt, bundled('data/findings.json'), VERSION), ContentType: 'text/html; charset=utf-8', CacheControl: 'no-cache' }));
  cached = null;
  return summary;
}

/** Ask every source (or only the reviewed ones), keep today's standings, publish. */
async function check({ only = false } = {}) {
  const all = sources();
  const started = Date.now();
  const results = await checkAll(only ? all.filter((s) => s.curated) : all, { concurrency: 40 });
  const prev = (await getJson('state/status.json')) || { sources: {} };
  // Standings for sources no longer in the catalog are dropped.
  const keep = Object.fromEntries(Object.entries({ ...prev.sources, ...results }).filter(([id]) => all.some((s) => s.id === id)));
  await putJson('state/status.json', { checkedAt: nowIso(), tookSeconds: Math.round((Date.now() - started) / 1000), sources: keep });
  await putJson('state/history.json', addDay((await getJson('state/history.json')) || {}, results, nowIso().slice(0, 10)));
  return publish();
}

async function route(event, method, path, body) {
  if (path === '/health') return { ok: true, version: VERSION };
  if (path === '/bug' && method === 'POST') {
    const text = clean(body.text, 8000);
    if (!text) fail(400, 'Empty report');
    const id = `di-${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
    await putJson(`bugs/${id}.json`, { id, text, appState: body.appState || null, reporter: clean(body.reporter, 40), userAgent: clean(event.headers?.['user-agent'], 400), createdAt: nowIso(), resolved: false });
    return { ok: true, id };
  }
  if (path === '/resolutions' && method === 'GET') {
    const reporter = clean(event.queryStringParameters?.reporter, 40);
    if (!reporter) return { resolutions: [] };
    const bugs = (await allBugs()).filter((b) => b.reporter === reporter && b.resolved && !b.seen && !b.silent);
    return { resolutions: bugs.map(({ id, text, understood, fixed, resolvedAt }) => ({ id, reportSnippet: text.slice(0, 140), understood, fixed, resolvedAt })) };
  }
  if (path === '/resolutions/seen' && method === 'POST') {
    if (BUG_ID.test(String(body.id || ''))) {
      const have = await getJson(`bugs/${body.id}.json`);
      if (have && have.reporter === body.reporter) await putJson(`bugs/${body.id}.json`, { ...have, seen: true });
    }
    return { ok: true };
  }
  if (path.startsWith('/worker/')) {
    const token = (event.headers?.authorization || '').replace(/^Bearer /, '');
    const want = process.env.WORKER_TOKEN || '';
    if (!want || token.length !== want.length || !timingSafeEqual(Buffer.from(token), Buffer.from(want))) fail(401, 'unauthorized');
    if (path === '/worker/bugs' && method === 'GET') {
      const all = (await allBugs()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { bugs: event.queryStringParameters?.all ? all : all.filter((b) => !b.resolved) };
    }
    if (path === '/worker/bugs/resolve' && method === 'POST') {
      const id = clean(body.id, 60);
      if (!BUG_ID.test(id)) fail(400, 'bad id');
      const have = await getJson(`bugs/${id}.json`);
      if (!have) fail(404, 'no such report');
      await putJson(`bugs/${id}.json`, { ...have, resolved: true, resolvedAt: nowIso(), silent: Boolean(body.silent), understood: clean(body.understood, 2000), fixed: clean(body.fixed, 2000), seen: Boolean(body.silent) });
      return { ok: true };
    }
    if (path === '/worker/publish' && method === 'POST') return publish();
  }
  fail(404, 'Not found');
}

export const handler = async (event) => {
  if (event?.source === 'aws.events' || event?.job === 'check') return check({ only: Boolean(event.only) });
  if (event?.job === 'publish') return publish();
  const method = event.requestContext?.http?.method || 'GET';
  const path = event.rawPath || '/';
  // The connector: one JSON-RPC message in, one out. Open to anyone, read-only.
  if (path === '/mcp' || path === '/mcp/') {
    if (method !== 'POST') return { statusCode: 405, headers: { allow: 'POST', 'content-type': 'application/json' }, body: JSON.stringify({ error: 'POST only. This is an MCP server: add this address to an AI app as a connector.' }) };
    let message;
    try { message = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || ''); } catch { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    if (Array.isArray(message) && message.length > 20) return json(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Too many messages in one request' } });
    const [answer] = await Promise.all([handleBody(message, mcp), count(message)]);
    return answer === null ? { statusCode: 202, body: '' } : json(200, answer);
  }
  let body = {};
  if (event.body) { try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body); } catch { return json(400, { error: 'Bad JSON' }); } }
  try { return json(200, await route(event, method, path, body)); } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error(method, path, e);
    return json(500, { error: 'Something went wrong' });
  }
};
