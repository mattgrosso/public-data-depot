// Shared by the fetch/resolve scripts: talks to the Lambda as the worker.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const config = JSON.parse(readFileSync(`${homedir()}/.config/data-index/config.json`, 'utf8'));

export async function workerApi(path, opts = {}) {
  const r = await fetch(config.apiBase.replace(/\/$/, '') + path, { ...opts, headers: { 'content-type': 'application/json', authorization: `Bearer ${config.workerToken}` } });
  if (!r.ok) throw new Error(`${path} → ${r.status} ${await r.text()}`);
  return r.json();
}
