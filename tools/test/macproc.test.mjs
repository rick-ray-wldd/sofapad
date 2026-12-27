// node --test tools/test/macproc.test.mjs — tools/lib/macproc.mjs (SOFA-14 review 3, item 11). Each test has a time
// limit: the mixed tool's old stop waited for an `exit` event that an app which had already ended never sends again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, ready, stop } from '../lib/macproc.mjs';

const MACPROC = process.env.MACPROC_UNDER_TEST;   // another copy of the module (to show the old behaviour)
const mod = MACPROC ? await import(MACPROC) : { start, ready, stop };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('an app that already ended stops at once', { timeout: 5000 }, async () => {
  const p = mod.start('/bin/sh', ['-c', 'echo listening; exit 3']);
  await sleep(500);
  const r = await mod.stop(p);
  assert.equal(r.code, 3);
});

test('an app that ends at start: ready() says so instead of waiting', { timeout: 5000 }, async () => {
  const p = mod.start('/bin/sh', ['-c', 'echo boom; exit 1']);
  await assert.rejects(mod.ready(p, /listening/), /ended at start/);
});

test('an app that cannot start at all', { timeout: 5000 }, async () => {
  const p = mod.start('/nonexistent/pkm-server', []);
  await assert.rejects(mod.ready(p, /listening/), /ended at start/);
  await mod.stop(p);
});

test('an app that ignores SIGTERM is killed after the grace time', { timeout: 5000 }, async () => {
  const p = mod.start('/bin/sh', ['-c', 'trap "" TERM; echo listening; while :; do sleep 0.1; done']);
  await mod.ready(p, /listening/);
  const r = await mod.stop(p, { graceMs: 300 });
  assert.equal(r.signal, 'SIGKILL');
});
