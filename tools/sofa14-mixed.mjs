// SOFA-14 review: 4.5.2 and 5.0 as they are, mixed both ways — no version numbers changed. The 4.5.2 Mac app is
// built from a git archive of the 4.5.2 commit (into a temporary folder; nothing in the worktree changes) and serves
// its own 4.5.2 page; this worktree's build serves 5.0. Both run --dry-run on 127.0.0.1 with the same port and state
// folder, one after the other, the way an update or a downgrade replaces the Mac app under an open phone page.
//  1. a phone on the 4.5.2 Mac with rows it changed → the Mac becomes 5.0: the page reloads itself to 5.0 (follow),
//     stays paired, the row comes from the 4.5 data, which is left as it was
//  2. the Mac goes back to 4.5.2: the 5.0 page reloads to the Mac's page, 4.5.2 (the page follows the Mac, in both
//     directions), stays paired, finds its 4.5 rows as they were; 5.0's pkm.quick is left alone
//  3. at most two reloads for one Mac version: when the reload keeps bringing the same page, it stops and says so
//     (checked in tools/sofa12-follow.mjs, a cache that keeps answering; not repeated here)
// It is a dry-run test on 127.0.0.1: one URL, one port, the Mac app replaced under the open page; nothing is typed.
//   node tools/sofa14-mixed.mjs [--old <git ref, default 3718497>]
import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, IPHONE_UA, INSETS } from './test-server.mjs';

const arg = (name, d) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : d; };
const OLD_REF = arg('--old', '3718497');
const DEV = { ...process.env, DEVELOPER_DIR: process.env.DEVELOPER_DIR || '/Applications/Xcode.app/Contents/Developer' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: ok ? undefined : detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : '  → ' + String(detail).slice(0, 300)}`);
}

// ---- the 4.5.2 Mac app and page, from git
// the ref is resolved by git itself (a commit, or the run stops) and no shell is involved: git archive | tar, as
// argument lists joined by a pipe
if (OLD_REF.startsWith('-')) throw new Error(`--old: not a git ref: ${OLD_REF}`);
let OLD_SHA = '';
try { OLD_SHA = execFileSync('git', ['-C', ROOT, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${OLD_REF}^{commit}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* below */ }
if (!/^[0-9a-f]{40}$/.test(OLD_SHA)) throw new Error(`--old: not a commit: ${OLD_REF}`);
const oldDir = mkdtempSync(join(tmpdir(), 'sofapad-old-'));
await new Promise((res, rej) => {
  const git = spawn('git', ['-C', ROOT, 'archive', OLD_SHA, 'mac', 'web'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const tar = spawn('tar', ['-x', '-C', oldDir], { stdio: ['pipe', 'inherit', 'inherit'] });
  git.stdout.pipe(tar.stdin);
  let left = 2;
  const done = (name) => (code) => { if (code !== 0) rej(new Error(`${name} exited ${code}`)); else if (--left === 0) res(); };
  git.on('exit', done('git archive'));
  tar.on('exit', done('tar'));
});
console.log(`building the ${OLD_REF} Mac app in ${oldDir} …`);
execFileSync('swift', ['build', '--package-path', join(oldDir, 'mac'), '--product', 'pkm-server'], { env: DEV, stdio: ['ignore', 'ignore', 'inherit'] });
const OLD = { bin: join(oldDir, 'mac/.build/debug/pkm-server'), web: join(oldDir, 'web') };
const NEW = { bin: join(ROOT, 'mac/.build/debug/pkm-server'), web: join(ROOT, 'web') };
if (!existsSync(NEW.bin)) throw new Error('build this worktree first: swift build --package-path mac');

const port = 30000 + Math.floor(Math.random() * 10000);
const state = mkdtempSync(join(tmpdir(), 'sofapad-mixed-'));
let proc = null;
let log = '';
async function mac(which) {
  if (proc) {
    // the timer belongs to this process, and goes when it exits: it can never kill the next one
    const old = proc;
    proc = null;
    await new Promise((r) => {
      const timer = setTimeout(() => old.kill('SIGKILL'), 3000);
      old.once('exit', () => { clearTimeout(timer); r(); });
      old.kill('SIGTERM');
    });
  }
  log = '';
  proc = spawn(which.bin, ['--dry-run', '--no-ui', '--bind', '127.0.0.1', '--port', String(port), '--state-dir', state, '--web-root', which.web], { stdio: ['ignore', 'pipe', 'pipe'] });
  const on = (d) => { log += d; };
  proc.stdout.on('data', on);
  proc.stderr.on('data', on);
  for (let i = 0; i < 80 && !/配對碼|listening|http:\/\//.test(log); i++) await sleep(100);
  await sleep(300);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const changedLayout = JSON.stringify({ version: 2, input: ['k:enter', 'x:caret'], keys: ['k:escape', 'c:cmd+c', 'k:left'], side: ['c:cmd+v'] });
try {
  await mac(OLD);
  const code = /配對碼：(\d{6})/.exec(log)?.[1];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'zh-TW', userAgent: IPHONE_UA });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS.portrait });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const navs = [];
  // real reloads only: the page then takes the ?follow= mark out of the address (history.replaceState, no load)
  page.on('load', () => navs.push(page.url()));
  const look = () => page.evaluate(async () => ({
    version: (await import('./js/version.js')).VERSION,
    ready: document.getElementById('dot')?.classList.contains('ready'),
    paired: !!localStorage.getItem('pkm.token'),
    layout: localStorage.getItem('pkm.layout'),
    quick: localStorage.getItem('pkm.quick'),
    pairSheet: !!document.querySelector('#pairSheet:not([hidden])'),
  })).catch(() => null);
  const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await sleep(250); } return null; };

  await page.goto(`http://127.0.0.1:${port}/#pair=${code}`);
  await until(async () => (await look())?.ready, 10000);
  await page.evaluate((l) => localStorage.setItem('pkm.layout', l), changedLayout);   // rows changed on 4.5.2
  let s = await look();
  check(`1 開始：4.5.2 的 Mac、4.5.2 的頁面，已配對`, s && s.version === '4.5.2' && s.ready && s.paired, JSON.stringify(s));

  // ---- 1. the Mac app becomes 5.0
  const n0 = navs.length;
  await mac(NEW);
  s = await until(async () => { const v = await look(); return v && v.version === '5.0.0' && v.ready ? v : null; }, 20000);
  check('1 Mac 換成 5.0 → 頁面自己重新載入成 5.0、連上，不用重新配對', s && !s.pairSheet, JSON.stringify(s));
  check('1 只重新載入一次', navs.length - n0 === 1, JSON.stringify(navs.slice(n0)));
  const quick = s && s.quick ? JSON.parse(s.quick) : null;
  const row = quick ? quick.items.map((x) => (x.kind === 'cell' ? x.cell : `${x.key}/${(x.mods || []).join('+')}`)) : [];
  check('1 新的快捷鍵列由 4.5 的列轉來，逐項、照順序：⏎、游標板、esc、⌘C、←、⌘V',
    JSON.stringify(row) === JSON.stringify(['enter/', 'x:caret', 'escape/', 'c/cmd', 'left/', 'v/cmd']), JSON.stringify(row));
  check('1 4.5 的 pkm.layout 原樣保留', s && s.layout === changedLayout);
  const quick5 = s && s.quick;

  // ---- 2. back to the 4.5.2 Mac app
  const n1 = navs.length;
  await mac(OLD);
  s = await until(async () => { const v = await look(); return v && v.version === '4.5.2' && v.ready ? v : null; }, 20000);
  check('2 Mac 退回 4.5.2 → 5.0 的頁面重新載入成 Mac 給的 4.5.2 頁面（跟著 Mac，不是跟著較新的）、連上', s && !s.pairSheet, JSON.stringify(s));
  check('2 只重新載入一次', navs.length - n1 === 1, JSON.stringify(navs.slice(n1)));
  check('2 4.5 的列還在、原樣', s && s.layout === changedLayout);
  check('2 5.0 的 pkm.quick 留著沒被動（再升級時還在）', s && s.quick === quick5);
  await sleep(3000);
  check('2 之後不再重新載入（沒有來回跳）', navs.length - n1 === 1, JSON.stringify(navs.slice(n1)));
  s = await look();
  check('2 最後仍是 4.5.2、已配對、在線（綠點）', s && s.version === '4.5.2' && s.paired && s.ready && !s.pairSheet, JSON.stringify(s));
  check('沒有頁面錯誤', !errors.length, errors.join(' | '));
  await ctx.close();
} finally {
  await browser.close();
  if (proc) proc.kill('SIGTERM');
}
const pass = results.filter((r) => r.ok).length;
mkdirSync(join(ROOT, 'design/evidence'), { recursive: true });
writeFileSync(join(ROOT, 'design/evidence/sofa14-mixed.json'), JSON.stringify({ old: OLD_REF, oldCommit: OLD_SHA, pass, total: results.length, results }, null, 1));
console.log(`${pass}/${results.length} ${pass === results.length ? 'PASS' : 'FAIL'}`);
process.exit(pass === results.length ? 0 : 1);
