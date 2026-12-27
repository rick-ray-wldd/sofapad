// The Mac app as a child process, for tools/sofa14-mixed.mjs (SOFA-14 review 3). `exited` is set up when the process
// is started, so an app that ended early (or never started) is known at once: stopping it never waits for an `exit`
// event that already went by, and a start that fails says so instead of hanging.
import { spawn } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts `bin`. `p.log`: its output so far; `p.exited`: resolves once it ended or could not start; `p.ended`: that. */
export function start(bin, args) {
  const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  p.log = '';
  p.ended = null;
  p.exited = new Promise((r) => {
    p.once('exit', (code, signal) => r({ code, signal }));
    p.once('error', (error) => r({ error: error.message }));
  }).then((x) => { p.ended = x; return x; });
  const on = (d) => { p.log += d; };
  p.stdout.on('data', on);
  p.stderr.on('data', on);
  return p;
}

/** Waits for `re` in its output; throws if it ended first, or after `ms`. */
export async function ready(p, re, ms = 8000) {
  const t0 = Date.now();
  while (!re.test(p.log)) {
    if (p.ended) throw new Error(`the Mac app ended at start (${JSON.stringify(p.ended)}): ${p.log.slice(-300)}`);
    if (Date.now() - t0 > ms) throw new Error(`the Mac app did not start in ${ms} ms`);
    await sleep(50);
  }
}

/** Stops it: nothing to do if it already ended; else SIGTERM, SIGKILL after `graceMs`, and an error after `giveUpMs`. */
export async function stop(p, { graceMs = 3000, giveUpMs = 6000 } = {}) {
  if (p.ended) return p.ended;
  p.kill('SIGTERM');
  const timer = setTimeout(() => { if (!p.ended) p.kill('SIGKILL'); }, graceMs);
  const r = await Promise.race([p.exited, sleep(giveUpMs).then(() => null)]);
  clearTimeout(timer);
  if (!r) throw new Error(`the Mac app (pid ${p.pid}) did not stop in ${giveUpMs} ms`);
  return r;
}
