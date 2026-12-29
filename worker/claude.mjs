// Runs Claude Code headless for one structured answer. It may read the web
// and nothing else: no files, no commands, no connectors.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';

const SCRATCH = `${homedir()}/Library/Caches/data-index/claude`; // an empty folder: no project notes for it to pick up
export function askClaude(prompt, schema, { model = 'sonnet', timeoutMs = 6 * 60 * 1000, name = 'depot' } = {}) {
  mkdirSync(SCRATCH, { recursive: true });
  const args = ['-p', '--model', model, '--output-format', 'json', '--json-schema', JSON.stringify(schema), '-n', name, '--strict-mcp-config', '--permission-mode', 'dontAsk', '--allowedTools', 'WebFetch', 'WebSearch', '--no-session-persistence'];
  return new Promise((resolve) => {
    const child = spawn(process.env.CLAUDE_PATH || `${homedir()}/.local/bin/claude`, args, { cwd: SCRATCH, env: { ...process.env, FORCE_COLOR: '0' }, stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', () => {});
    const timer = setTimeout(() => { try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill('SIGTERM'); } }, timeoutMs);
    child.on('close', () => {
      clearTimeout(timer);
      let parsed = null; try { parsed = JSON.parse(out); } catch { /* cut off */ }
      resolve({ answer: parsed && !parsed.is_error ? parsed.structured_output || null : null, cost: parsed?.total_cost_usd || 0, seconds: Math.round((parsed?.duration_ms || 0) / 1000), error: parsed ? (parsed.is_error ? String(parsed.result || 'error').slice(0, 200) : '') : 'no answer (timed out or cut off)' });
    });
    child.stdin.end(prompt);
  });
}
