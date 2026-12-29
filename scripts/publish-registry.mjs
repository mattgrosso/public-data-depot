// Lists (or updates) the connector in the official MCP registry: node scripts/publish-registry.mjs [--check]
// Proof of ownership is the TXT record on publicdatadepot.com (v=MCPv1; k=ed25519; p=<public key>);
// the private half is ~/.config/data-index/registry-key.pem. --check validates server.json and stops.
// The registry wants a new version number for every publish, so server.json takes package.json's.
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { createPrivateKey, sign } from 'node:crypto';

const API = 'https://registry.modelcontextprotocol.io/v0.1';
const root = new URL('../', import.meta.url);
const server = JSON.parse(readFileSync(new URL('server.json', root), 'utf8'));
server.version = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version;
writeFileSync(new URL('server.json', root), `${JSON.stringify(server, null, 2)}\n`);
const post = async (path, body, token) => {
  const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 300) }; }
  return { status: r.status, json };
};
const v = await post('/validate', server);
console.log('validate:', v.status, JSON.stringify(v.json).slice(0, 300));
if (process.argv.includes('--check') || v.status >= 400 || v.json.valid === false) process.exit(v.status >= 400 || v.json.valid === false ? 1 : 0);
const timestamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const signed = sign(null, Buffer.from(timestamp), createPrivateKey(readFileSync(`${homedir()}/.config/data-index/registry-key.pem`))).toString('hex');
const auth = await post('/auth/dns', { domain: 'publicdatadepot.com', timestamp, signed_timestamp: signed });
if (!auth.json.registry_token) { console.log('sign-in refused:', auth.status, JSON.stringify(auth.json).slice(0, 300)); process.exit(1); }
const pub = await post('/publish', server, auth.json.registry_token);
console.log('publish:', pub.status, JSON.stringify(pub.json).slice(0, 400));
process.exit(pub.status < 300 ? 0 : 1);
