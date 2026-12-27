// SOFA-14 review round 1: what a code review found in 5.0's page, each checked in a real page (headless Chrome,
// iPhone size, touch through CDP) against pkm-server --dry-run on 127.0.0.1 — nothing reaches the Mac. The
// connection between page and Mac is routed through the test (Playwright routeWebSocket), so the Mac can be made to
// refuse a text, answer late, or the connection can drop at a chosen moment.
//  A. a text + ⏎ shortcut: ⏎ only after the Mac acked the text, on the same connection; refused or dropped: no ⏎,
//     no "sent"; the Mac's own log has the text, then Enter
//  B. Live mode, 注音 still composing, a text shortcut tapped: the chosen characters go first, then the shortcut
//  C. a damaged 4.5 layout ('constructor' in it): the page starts, the row is there, the old data is untouched
//  D. pkm.quick damaged: the editor says so, nothing is overwritten until「改用這一列」(a copy is kept); storage that
//     refuses a write: the editor says so and a reload shows what the editor shows
//  E. a Batch draft put back in the box (dropped connection, or the reload that follows the Mac): 送出 is on screen
//     and takes the tap with the keyboard down
//  F. drag lock on, then typing (portrait, landscape, landscape keyboard): 放開 is there and releases the button;
//     the Mac's name (reconnect) and ⌄ are there too
// Review round 2:
//  G. two text + ⏎ shortcuts tapped quickly while the Mac answers late: A text, A ⏎, B text, B ⏎ (page and Mac log)
//  H. typing, or a tap on the pad, between a text and its ⏎: the ⏎ is dropped, and a shortcut still waiting too
//  J. 注音 composing, a text shortcut waits, the connection drops: after the reconnect it is not sent
//  K. a pkm.quick v1 saved with a bad entry (a Tab, enter "false"): shown off, never sent, the saved value kept
//  L. the Mac could not send a text on (negative ack 'inject'): no ⏎, and the page says it in words
//   node tools/sofa14-review.mjs [--web DIR]      (--web: another copy of web/, e.g. the page before the fixes)
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startServer, ROOT, IPHONE_UA, INSETS } from './test-server.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const webRoot = arg('--web') ? resolve(arg('--web')) : join(ROOT, 'web');
const label = arg('--label') || (arg('--web') ? 'other' : 'after');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: ok ? undefined : detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : '  → ' + String(detail).slice(0, 400)}`);
}

const recordSends = () => {
  window.__sent = [];
  const orig = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    try { const m = JSON.parse(data); if (m.t !== 'auth' && m.t !== 'ping') window.__sent.push({ ...m, _t: performance.now() }); } catch { /* binary */ }
    return orig.call(this, data);
  };
};
const fakeVisualViewport = () => {
  const listeners = {};
  const vv = { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1,
    addEventListener(t, f) { (listeners[t] ||= []).push(f); }, removeEventListener() {} };
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  window.__keyboard = 0;
  window.__setKeyboard = (h) => {
    window.__keyboard = h;
    vv.width = innerWidth;
    vv.height = innerHeight - h;
    for (const f of listeners.resize || []) f({ type: 'resize' });
  };
  addEventListener('resize', () => window.__setKeyboard(window.__keyboard));
};
// typing the way the iOS keyboard does it, and 注音 composing (as tools/sofa6-commit.mjs)
const typingHelpers = () => {
  const el = () => document.getElementById('input');
  const ev = (type, init) => el().dispatchEvent(new InputEvent(type, { bubbles: true, cancelable: true, ...init }));
  window.__type = (s) => { for (const ch of s) { const e = el(); e.setRangeText(ch, e.selectionStart, e.selectionEnd, 'end'); ev('input', { inputType: 'insertText', data: ch }); } };
  window.__composeStart = (marked) => {
    const e = el();
    e.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
    e.setRangeText(marked, e.selectionStart, e.selectionEnd, 'select');
    ev('input', { inputType: 'insertCompositionText', data: marked, isComposing: true });
  };
  window.__composeEnd = (marked, chosen) => {
    const e = el();
    let p = e.value.lastIndexOf(marked);
    if (p < 0) { p = e.selectionStart; marked = ''; }
    e.setRangeText(chosen, p, p + marked.length, 'end');
    ev('input', { inputType: 'insertCompositionText', data: chosen, isComposing: true });
    e.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: chosen }));
  };
};

const server = await startServer({ webRoot });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let token = null;

/**
 * A phone. `route`: the test sits between page and Mac; `wsMode.fn(dir, msg, api)` may hold, drop or answer a message
 * (dir 'up' = page → Mac). api: {toPage(obj), toMac(raw), close()}.
 */
async function phone({ stored = null, session = null, route = false, landscape = false, query = '' } = {}) {
  const ctx = await browser.newContext({ viewport: landscape ? { width: 844, height: 390 } : { width: 390, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, locale: 'zh-TW', colorScheme: 'dark', userAgent: IPHONE_UA });
  await ctx.addInitScript(recordSends);
  await ctx.addInitScript(fakeVisualViewport);
  await ctx.addInitScript(typingHelpers);
  if (token) await ctx.addInitScript((t) => { if (!localStorage.getItem('pkm.token')) localStorage.setItem('pkm.token', t); }, token);
  if (stored || session) {
    await ctx.addInitScript(([s, ss]) => {
      if (sessionStorage.getItem('__seeded')) return;
      for (const [k, v] of Object.entries(s || {})) localStorage.setItem('pkm.' + k, v);
      for (const [k, v] of Object.entries(ss || {})) sessionStorage.setItem(k, v);
      sessionStorage.setItem('__seeded', '1');
    }, [stored, session]);
  }
  const wsMode = { fn: null, sockets: [], up: [] };   // up: every message the page sent (seen by the route)
  const page = await ctx.newPage();
  page.__routed = route;
  if (route) {
    await page.routeWebSocket(/.*/, (ws) => {
      const mac = ws.connectToServer();
      const api = { toPage: (o) => ws.send(JSON.stringify(o)), toMac: (raw) => mac.send(raw), close: () => { ws.close(); mac.close(); } };
      wsMode.sockets.push(api);
      ws.onMessage((raw) => {
        let m = null;
        try { m = JSON.parse(raw); } catch { /* binary */ }
        if (m && m.t !== 'auth' && m.t !== 'ping') wsMode.up.push(m);
        if (wsMode.fn && m && wsMode.fn('up', m, api, raw) === 'handled') return;
        mac.send(raw);
      });
      mac.onMessage((raw) => {
        let m = null;
        try { m = JSON.parse(raw); } catch { /* binary */ }
        if (wsMode.fn && m && wsMode.fn('down', m, api, raw) === 'handled') return;
        ws.send(raw);
      });
    });
  }
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGE ERROR ' + e.message); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: landscape ? INSETS.landscape : INSETS.portrait });
  await page.goto(server.url + query + (token ? '' : '#pair=' + server.code));
  const ready = await page.waitForFunction(() => document.getElementById('dot')?.classList.contains('ready'), null, { timeout: 15000 }).then(() => true, () => false);
  if (ready) token ||= await page.evaluate(() => localStorage.getItem('pkm.token'));
  await sleep(300);
  return { ctx, page, cdp, errors, wsMode, ready };
}
// with a routed connection Playwright swaps the page's WebSocket, so what it sent is read at the route
const sent = (page, wsMode = null) => (wsMode && wsMode.fn !== undefined && page.__routed ? Promise.resolve(wsMode.up.splice(0)) : page.evaluate(() => window.__sent.splice(0)));
const ls = (page, k) => page.evaluate((key) => localStorage.getItem('pkm.' + key), k);
/** On screen and the element a finger at its centre would hit (above the keyboard stand-in). */
const tappable = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return { ok: false, why: 'missing' };
  const r = el.getBoundingClientRect();
  const vh = window.visualViewport ? visualViewport.height : innerHeight;
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  if (!(r.width > 4 && r.height > 4) || y > vh || y < 0 || x < 0 || x > innerWidth) return { ok: false, why: 'off screen', r: [r.left, r.top, r.width, r.height], vh };
  const hit = document.elementFromPoint(x, y);
  return { ok: !!hit && (hit === el || el.contains(hit)), why: hit ? (hit.id || hit.className || hit.tagName) : 'nothing' };
}, sel);
const quickBtn = (name) => `#keyStrip .q-item[aria-label^="${name}"]`;
async function tapQuick(page, name) {
  await page.evaluate((s) => document.querySelector(s).scrollIntoView({ inline: 'nearest', block: 'nearest' }), quickBtn(name));
  await page.tap(quickBtn(name));
}
const want = (k) => !process.env.SECTIONS || process.env.SECTIONS.includes(k);
const macLog = () => [...server.log().matchAll(/\[dry-run\] (.*)/g)].map((m) => m[1]);

try {
  // ---------------- A. text + ⏎: the ⏎ waits for the text's ack ----------------
  if (want('A')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true });
    // the Mac answers the text 600 ms late: no ⏎ may leave the phone before that answer
    let textId = null;
    wsMode.fn = (dir, m, api, raw) => {
      if (dir === 'up' && m.t === 'text' && m.s === '繼續') textId = m.id;
      if (dir === 'down' && m.t === 'ack' && m.id === textId && textId != null) { setTimeout(() => api.toPage(m), 600); return 'handled'; }
      return null;
    };
    await sent(page, wsMode);
    const logBefore = macLog().length;
    await tapQuick(page, '繼續');
    await sleep(300);
    let m = await sent(page, wsMode);
    check('A1 繼續：Mac 還沒確認文字時，手機沒有送出 Enter', m.some((x) => x.t === 'text' && x.s === '繼續') && !m.some((x) => x.t === 'key'), JSON.stringify(m));
    check('A1 也還沒顯示「已送出」', !/已送出/.test(await page.textContent('#toast')));
    await sleep(700);
    m = await sent(page, wsMode);
    check('A1 Mac 確認文字之後才送 Enter', m.filter((x) => x.t === 'key' && x.k === 'enter').length === 1, JSON.stringify(m));
    await sleep(300);
    check('A1 兩步都確認了才顯示「已送出」', /已送出「繼續」/.test(await page.textContent('#toast')), await page.textContent('#toast'));
    const log = macLog().slice(logBefore).filter((l) => /^(type|key) /.test(l));
    const iText = log.findIndex((l) => l.startsWith('type') && l.includes('繼續'));
    const iEnter = log.findIndex((l, i) => i > iText && /^key 36 /.test(l));   // 36 = Return
    check('A1 Mac 的 log：先打「繼續」，再按 Enter', iText >= 0 && iEnter > iText, JSON.stringify(log));

    // the Mac refuses the text: no ⏎, and the page says why
    wsMode.fn = (dir, m2, api) => {
      if (dir === 'up' && m2.t === 'text' && m2.s === '繼續') { api.toPage({ t: 'ack', id: m2.id, ok: false, err: 'refused' }); return 'handled'; }
      return null;
    };
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await tapQuick(page, '繼續');
    await sleep(800);
    m = await sent(page, wsMode);
    check('A2 Mac 拒絕文字（負 ACK）→ 沒有送 Enter', m.some((x) => x.t === 'text') && !m.some((x) => x.t === 'key'), JSON.stringify(m));
    check('A2 不顯示「已送出」，並說明沒有按 Enter', !/已送出/.test(await page.textContent('#toast')) && /沒有按 Enter/.test(await page.textContent('#banner')),
      JSON.stringify({ toast: await page.textContent('#toast'), banner: await page.textContent('#banner') }));

    // the connection drops before the text's ack: no ⏎, now or after the reconnect
    wsMode.fn = (dir, m2, api) => {
      if (dir === 'up' && m2.t === 'text' && m2.s === '繼續') { setTimeout(() => api.close(), 100); return 'handled'; }
      return null;
    };
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
    await tapQuick(page, '繼續');
    await sleep(300);
    wsMode.fn = null;
    await page.waitForFunction(() => document.getElementById('dot').classList.contains('ready'), null, { timeout: 15000 });
    await sleep(800);
    m = await sent(page, wsMode);
    check('A3 文字確認前斷線 → 斷線前後都沒有送 Enter', m.some((x) => x.t === 'text' && x.s === '繼續') && !m.some((x) => x.t === 'key' && x.k === 'enter'), JSON.stringify(m));
    check('A3 不顯示「已送出」', !/已送出/.test(await page.textContent('#toast')));
    check('A 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- B. 注音 composing, then a text shortcut ----------------
  if (want('B')) {
    const { ctx, page, errors } = await phone();
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await sent(page);
    await page.evaluate(() => window.__composeStart('ㄋㄧˇ'));
    await sleep(200);
    await tapQuick(page, '/指令');
    await sleep(300);
    await page.evaluate(() => window.__composeEnd('ㄋㄧˇ', '你'));
    await sleep(1200);
    const m = (await sent(page)).filter((x) => x.t === 'text');
    const order = m.map((x) => x.s);
    const iNi = order.findIndex((s) => s.includes('你'));
    const iSlash = order.indexOf('/');
    check('B 注音還在組字時點「/指令」→ 先送選好的「你」，再送「/」', iNi >= 0 && iSlash > iNi, JSON.stringify(order));
    check('B 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- C. a damaged 4.5 layout ----------------
  if (want('C')) {
    const layout = JSON.stringify({ version: 2, input: ['constructor', 'k:enter'], keys: ['__proto__', 'k:escape', 'c:cmd+c'], side: ['toString'] });
    const shortcuts = JSON.stringify({ version: 1, items: [{ id: 'aa', label: '我的', key: 'k', mods: ['cmd'] }] });
    const { ctx, page, errors, ready } = await phone({ stored: { layout, shortcuts } });
    const n = await page.$$eval('#keyStrip .q-item', (els) => els.length).catch(() => 0);
    check('C 壞掉的 4.5 版面（含 constructor）：頁面照常開、連上、有快捷鍵列', ready && n > 0 && !errors.length, JSON.stringify({ ready, n, errors }));
    check('C 4.5 的資料原樣保留', (await ls(page, 'layout')) === layout && (await ls(page, 'shortcuts')) === shortcuts);
    await ctx.close();
  }

  // ---------------- D. pkm.quick damaged; storage that refuses ----------------
  if (want('D')) {
    const raw = '{"version":1,"items":[{"kind":"text",';
    const { ctx, page, errors } = await phone({ stored: { quick: raw } });
    check('D1 存著的快捷鍵壞掉：開頁後原值沒被覆寫', (await ls(page, 'quick')) === raw);
    await page.tap('#quickEditBtn');
    await sleep(200);
    const banner = await page.evaluate(() => { const d = document.getElementById('quickDamaged'); return d && !d.hidden ? d.textContent : null; });
    check('D1 編輯器說明讀不懂、原資料沒動，並有「改用這一列」', banner && /讀不懂/.test(banner) && /改用這一列/.test(banner), String(banner));
    await page.evaluate(() => document.querySelector('[data-add-all="edit"]')?.click());
    await sleep(200);
    check('D1 沒按「改用這一列」前，修改不會寫入', (await ls(page, 'quick')) === raw);
    await page.evaluate(() => document.getElementById('quickAdopt')?.click());
    await sleep(200);
    check('D1 按「改用這一列」→ 原值另存一份（pkm.quick.bak），之後才存新的一排', (await ls(page, 'quick.bak')) === raw && JSON.parse(await ls(page, 'quick')).version === 1);
    check('D1 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  if (want('D')) {
    const { ctx, page, errors } = await phone();
    const before = await ls(page, 'quick');
    await page.evaluate(() => {   // the phone's storage is full from now on
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'pkm.quick') throw new DOMException('full', 'QuotaExceededError'); return orig.call(this, k, v); };
    });
    await page.tap('#quickEditBtn');
    await sleep(200);
    const n0 = await page.$$eval('#quickList li[data-id]', (els) => els.length);
    await page.evaluate(() => document.querySelector('[data-add-all="edit"]')?.click());
    await sleep(200);
    const msg = await page.textContent('#quickMsg');
    const n1 = await page.$$eval('#quickList li[data-id]', (els) => els.length);
    check('D2 存不進去（空間滿）：編輯器說「存不起來」，清單沒有假裝加上去', /存不起來/.test(msg) && n1 === n0, JSON.stringify({ msg, n0, n1 }));
    await page.evaluate(() => document.querySelector('#quickList li[data-id] .del')?.click());
    await sleep(200);
    const n2 = await page.$$eval('#quickList li[data-id]', (els) => els.length);
    check('D2 刪除也一樣：存不進去就不刪', n2 === n0 && /存不起來/.test(await page.textContent('#quickMsg')), JSON.stringify({ n0, n2 }));
    check('D2 存著的一排沒變（重開看到的就是編輯器顯示的）', (await ls(page, 'quick')) === before);
    check('D2 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- E. a Batch draft put back: 送出 on screen ----------------
  if (want('E')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { settings: JSON.stringify({ mode: 'buffer' }) } });
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await page.evaluate(() => window.__type('草稿一'));
    await sleep(200);
    // 送出: the text leaves, and the connection drops before the Mac gets it — the page puts it back in the box
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && m.t === 'text' && m.s === '草稿一') { setTimeout(() => api.close(), 50); return 'handled'; }
      return null;
    };
    await page.tap('#sendBtn');
    await sleep(200);
    wsMode.fn = null;
    await page.evaluate(() => { document.getElementById('input').blur(); window.__setKeyboard(0); });
    await page.waitForFunction(() => document.getElementById('dot').classList.contains('ready'), null, { timeout: 15000 });
    await sleep(800);
    const box = await page.inputValue('#input');
    const hit = await tappable(page, '#sendBtn');
    check('E1 斷線沒送到的草稿放回框裡，鍵盤收著時「送出」在畫面上、點得到', box === '草稿一' && hit.ok, JSON.stringify({ box, hit }));
    check('E1 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  if (want('E')) {
    const probe = await phone();
    const macVer = await probe.page.evaluate(() => window.pkmLink.mac && window.pkmLink.mac.ver);
    await probe.ctx.close();
    // the page as it comes back from following the Mac: the mark in the address, the draft kept in sessionStorage
    const { ctx, page, errors } = await phone({ query: `?follow=1~${encodeURIComponent(macVer)}`, stored: { settings: JSON.stringify({ mode: 'buffer' }) }, session: { 'pkm.followDraft': '跟著 Mac 重新載入前的草稿' } });
    const box = await page.inputValue('#input');
    const hit = await tappable(page, '#sendBtn');
    check('E2 跟著 Mac 重新載入後，草稿回到框裡，鍵盤收著時「送出」在畫面上、點得到', box === '跟著 Mac 重新載入前的草稿' && hit.ok, JSON.stringify({ box, hit }));
    check('E2 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- F. drag lock while typing; reconnect and ⌄ while typing ----------------
  for (const [name, landscape, kb] of !want('F') ? [] : [['直拿＋鍵盤', false, 330], ['橫拿打字（鍵盤收著）', true, 0], ['橫拿＋鍵盤', true, 180]]) {
    const { ctx, page, errors } = await phone({ landscape });
    await page.tap('#btnLock');
    await sleep(150);
    await page.tap('#btnKeyboard');
    await page.evaluate((h) => window.__setKeyboard(h), kb);
    await sleep(300);
    await sent(page);
    const lock = await tappable(page, '#lockChip');
    const status = await tappable(page, '#statusBtn');
    const close = await tappable(page, '#kbdClose');
    check(`F ${name}：拖曳鎖定中打字，「放開」看得到、點得到`, lock.ok, JSON.stringify(lock));
    check(`F ${name}：Mac 名稱（點一下重新連線）看得到、點得到`, status.ok, JSON.stringify(status));
    check(`F ${name}：⌄（收鍵盤）看得到、點得到`, close.ok, JSON.stringify(close));
    if (lock.ok) {
      await page.tap('#lockChip');
      await sleep(200);
      const m = await sent(page);
      check(`F ${name}：點「放開」→ 送出左鍵放開，鎖定解除`, m.some((x) => x.t === 'up' && x.b === 'left') && (await page.getAttribute('#btnLock', 'aria-pressed')) === 'false', JSON.stringify(m));
    }
    check(`F ${name}：沒有頁面錯誤`, !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ================= REVIEW2: the second code review =================
  const twoTexts = JSON.stringify({ version: 1, items: [
    { id: 'g1', kind: 'text', label: '甲', text: 'aaa', enter: true },
    { id: 'g2', kind: 'text', label: '乙', text: 'bbb', enter: true },
    { id: 'g3', kind: 'text', label: '/指令', text: '/', enter: false },
  ] });
  // the Mac answers every text `ms` late
  const slowTextAcks = (wsMode, ms) => {
    const ids = new Set();
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && m.t === 'text') ids.add(m.id);
      if (dir === 'down' && m.t === 'ack' && ids.has(m.id)) { setTimeout(() => api.toPage(m), ms); return 'handled'; }
      return null;
    };
  };
  const steps = (m) => m.filter((x) => x.t === 'text' || x.t === 'key' || x.t === 'click').map((x) => (x.t === 'text' ? `text ${x.s}` : x.t === 'key' ? `key ${x.k}` : 'click'));

  // ---------------- G. two text + ⏎ shortcuts tapped quickly, slow acks: one after the other ----------------
  if (want('G')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts } });
    slowTextAcks(wsMode, 500);
    await sent(page, wsMode);
    const logBefore = macLog().length;
    await tapQuick(page, '甲');
    await sleep(100);
    await tapQuick(page, '乙');
    await sleep(2500);
    const got = steps(await sent(page, wsMode));
    check('G 慢 ACK 下連點「甲」「乙」→ 甲文字、甲 Enter、乙文字、乙 Enter（不交錯）',
      JSON.stringify(got) === JSON.stringify(['text aaa', 'key enter', 'text bbb', 'key enter']), JSON.stringify(got));
    const log = macLog().slice(logBefore).filter((l) => /^(type|key) /.test(l)).map((l) => l.replace(/ mods.*/, ''));
    check('G Mac 的 log 也是這個順序', JSON.stringify(log) === JSON.stringify(['type "aaa"', 'key 36', 'type "bbb"', 'key 36']), JSON.stringify(log));
    check('G 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- H. typing / a tap on the pad between a text and its ⏎: the ⏎ is dropped ----------------
  if (want('H')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts } });
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    slowTextAcks(wsMode, 600);
    await sent(page, wsMode);
    await tapQuick(page, '甲');
    await sleep(100);
    await tapQuick(page, '乙');                 // waits its turn
    await sleep(100);
    await page.evaluate(() => window.__type('x'));   // live typing before 甲's text is acked
    await sleep(2000);
    let got = steps(await sent(page, wsMode));
    check('H 等 ACK 時即時打字 →「甲」的 Enter 取消', got.includes('text aaa') && !got.includes('key enter'), JSON.stringify(got));
    check('H 排在後面的「乙」也不送（它是在打字之前點的）', !got.includes('text bbb'), JSON.stringify(got));
    check('H 畫面說明沒有送出／沒有按 Enter', /沒有按 Enter|沒有送出/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    // a tap on the pad (a click: may change the window in front)
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.evaluate(() => window.__setKeyboard(0));
    await sleep(300);
    await sent(page, wsMode);
    await tapQuick(page, '甲');
    await sleep(150);
    await page.tap('#pad');
    await sleep(1500);
    got = steps(await sent(page, wsMode));
    check('H 等 ACK 時點觸控板（左鍵，可能切窗）→ 不按 Enter', got.includes('text aaa') && got.includes('click') && !got.includes('key enter'), JSON.stringify(got));
    check('H 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- J. 注音 composing, a shortcut waits, the connection drops: the wait is dropped ----------------
  if (want('J')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts } });
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await page.evaluate(() => window.__composeStart('ㄋㄧˇ'));
    await sleep(200);
    await tapQuick(page, '/指令');
    await sleep(200);
    wsMode.sockets.at(-1).close();               // the connection drops while 注音 is still composing
    await sleep(300);
    const bannerAtDrop = await page.textContent('#banner');
    await page.waitForFunction(() => document.getElementById('dot').classList.contains('ready'), null, { timeout: 15000 });
    await sleep(500);
    const bannerBack = await page.textContent('#banner');
    await sent(page, wsMode);
    await page.evaluate(() => window.__composeEnd('ㄋㄧˇ', '你'));
    await sleep(1200);
    const got = (await sent(page, wsMode)).filter((x) => x.t === 'text').map((x) => x.s);
    check('J 組字中排隊的「/指令」，斷線重連後才選好字 → 不送「/」', !got.includes('/'), JSON.stringify(got));
    // while offline the offline banner has the line; once back, the dropped shortcut is said (not hidden by "reconnected")
    check('J 重新連上後，畫面說明排隊的「/指令」沒有送出', /\/指令.*沒有送出/.test(bannerBack), JSON.stringify({ bannerAtDrop, bannerBack }));
    check('J 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- K. a pkm.quick v1 saved by a 5.0 candidate with a bad entry: off, never sent, kept ----------------
  if (want('K')) {
    const saved = JSON.stringify({ version: 1, items: [
      { id: 'k1', kind: 'text', label: '壞的', text: 'a\tb', enter: 'false' },
      { id: 'k2', kind: 'text', label: '好的', text: 'ok', enter: false },
    ] });
    const { ctx, page, errors } = await phone({ stored: { quick: saved } });
    await sent(page);
    const sel = '#keyStrip .q-item[data-id="k1"]';
    const off = await page.evaluate((s) => { const b = document.querySelector(s); return b ? { off: b.classList.contains('off'), text: b.textContent } : null; }, sel);
    check('K 不合規的項目（Tab、enter:"false"）顯示成停用（⚠）', off && off.off && /⚠/.test(off.text), JSON.stringify(off));
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ inline: 'nearest' }), sel);
    await page.tap(sel, { force: true });   // aria-disabled: Playwright would wait, a finger does not
    await sleep(500);
    const m = await sent(page);
    check('K 點它不送任何東西（沒有 Tab、沒有多的 Enter）', !m.some((x) => x.t === 'text' || x.t === 'key'), JSON.stringify(m));
    check('K 畫面說明停用的原因', /停用/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    check('K 原本存的值沒動', (await ls(page, 'quick')) === saved);
    await tapQuick(page, '好的');
    await sleep(400);
    check('K 其他項目照常', (await sent(page)).some((x) => x.t === 'text' && x.s === 'ok'));
    check('K 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- L. the Mac could not send it on: a negative ack in words, no ⏎ ----------------
  if (want('L')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true });
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && m.t === 'text' && m.s === '繼續') { api.toPage({ t: 'ack', id: m.id, ok: false, err: 'inject', why: 'clipboard' }); return 'handled'; }
      return null;
    };
    await sent(page, wsMode);
    await tapQuick(page, '繼續');
    await sleep(700);
    const m = await sent(page, wsMode);
    check('L Mac 回「注入失敗」（負 ACK）→ 沒有送 Enter', m.some((x) => x.t === 'text') && !m.some((x) => x.t === 'key'), JSON.stringify(m));
    check('L 畫面用話說明 Mac 沒能送出', /沒能把它送出去/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    check('L 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ================= review 3 =================
  // ---------------- M. while 甲's text waits for its ack: composing, a typed text still waiting, a drag let go ----
  if (want('M')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts } });
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    slowTextAcks(wsMode, 600);
    await sent(page, wsMode);
    await tapQuick(page, '甲');
    await sleep(150);
    await page.evaluate(() => window.__composeStart('ㄋㄧˇ'));   // nothing sent yet: the characters are not chosen
    await sleep(1200);
    let got = steps(await sent(page, wsMode));
    check('M 等 ACK 時開始注音組字 →「甲」不按 Enter（選好的字不會跑到 Enter 後面）', got.includes('text aaa') && !got.includes('key enter'), JSON.stringify(got));
    check('M 畫面說明沒有按 Enter', /沒有按 Enter/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    await page.evaluate(() => window.__composeEnd('ㄋㄧˇ', '你'));
    await sleep(800);
    // a multi-character insert (QuickType, dictation) during the wait: live mode holds it 0.7 s before sending, so it
    // is still on the phone when 甲's ack (0.6 s) comes back
    await sent(page, wsMode);
    await tapQuick(page, '甲');
    await sleep(150);
    await page.evaluate(() => {
      const e = document.getElementById('input');
      e.setRangeText('你好嗎', e.selectionStart, e.selectionEnd, 'end');
      e.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: '你好嗎' }));
    });
    await sleep(1500);
    got = steps(await sent(page, wsMode));
    check('M 等 ACK 時插入多字文字（頁面還沒送出）→「甲」不按 Enter（文字不會落到 Enter 後面）', got.includes('text aaa') && !got.includes('key enter'), JSON.stringify(got));
    await page.evaluate(() => { document.getElementById('input').blur(); window.__setKeyboard(0); });
    await sleep(300);
    // drag lock on, 甲 tapped, the lock let go while its text waits: the mouse-up may change the window in front
    await page.tap('#btnLock');
    await sleep(200);
    await sent(page, wsMode);
    await tapQuick(page, '甲');
    await sleep(150);
    await page.tap('#btnLock');
    await sleep(1200);
    got = (await sent(page, wsMode)).filter((x) => ['text', 'key', 'up'].includes(x.t)).map((x) => (x.t === 'up' ? 'up' : x.t === 'text' ? `text ${x.s}` : `key ${x.k}`));
    check('M 等 ACK 時放開拖曳鎖定（左鍵放開）→ 不按 Enter', got.includes('text aaa') && got.includes('up') && !got.includes('key enter'), JSON.stringify(got));
    check('M 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- N. Batch with "Enter after sending": Enter only after the text's ack; a failed text comes back --
  if (want('N')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { settings: JSON.stringify({ mode: 'buffer', enterAfter: true }) } });
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await page.evaluate(() => window.__type('草稿甲'));
    await sleep(150);
    let order = [];
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && (m.t === 'text' || m.t === 'key')) order.push(`${m.t} ${m.s || m.k}`);
      if (dir === 'up' && m.t === 'text') { setTimeout(() => { order.push('ack'); api.toPage({ t: 'ack', id: m.id, ok: true, via: 'paste' }); }, 500); return 'handled'; }
      return null;
    };
    await page.tap('#sendBtn');
    await sleep(1200);
    check('N 整段送出＋自動 Enter：Mac 回文字的 ACK 之後才送 Enter', JSON.stringify(order) === JSON.stringify(['text 草稿甲', 'ack', 'key enter']), JSON.stringify(order));
    // the Mac could not write its clipboard: no Enter, the draft back in the box (送出 closed the keyboard: open it)
    await page.evaluate(() => window.__setKeyboard(0));
    await sleep(200);
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await page.evaluate(() => window.__type('草稿乙'));
    await sleep(150);
    order = [];
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && (m.t === 'text' || m.t === 'key')) order.push(`${m.t} ${m.s || m.k}`);
      if (dir === 'up' && m.t === 'text') { api.toPage({ t: 'ack', id: m.id, ok: false, err: 'inject', why: 'clipboard' }); return 'handled'; }
      return null;
    };
    await page.tap('#sendBtn');
    await sleep(800);
    check('N Mac 回「沒送出」→ 不按 Enter', JSON.stringify(order) === JSON.stringify(['text 草稿乙']), JSON.stringify(order));
    check('N 草稿放回框裡', (await page.inputValue('#input')) === '草稿乙', await page.inputValue('#input'));
    check('N 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- O. the Mac never answers a text: the wait ends, no Enter, the next shortcut still works ---------
  if (want('O')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts, 'dev.ackms': '1500' } });
    wsMode.fn = (dir, m) => (dir === 'up' && m.t === 'text' && m.s === 'aaa' ? 'handled' : null);   // swallowed, never acked
    await sent(page, wsMode);
    await tapQuick(page, '甲');
    await sleep(100);
    await tapQuick(page, '乙');
    await sleep(3500);
    const got = steps(await sent(page, wsMode));
    check('O Mac 沒有回應「甲」→ 等候逾時，不按 Enter', got[0] === 'text aaa' && got[1] !== 'key enter', JSON.stringify(got));
    check('O 畫面說明 Mac 沒有回應、沒有按 Enter', /沒有回應/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    // review 4: 甲 may have been typed — 乙, tapped before that was known, is not sent (it could make "aaabbb" ⏎)
    check('O 在那之前點的「乙」不送（「甲」可能已經打進去了）', !got.includes('text bbb'), JSON.stringify(got));
    wsMode.fn = null;
    await tapQuick(page, '乙');
    await sleep(800);
    const again = steps(await sent(page, wsMode));
    check('O 佇列沒有卡住：之後再點「乙」照常送出（文字＋Enter）', JSON.stringify(again) === JSON.stringify(['text bbb', 'key enter']), JSON.stringify(again));
    check('O 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- P. a saved row with a field of the wrong type: the page still starts ----------------
  if (want('P')) {
    const evil = JSON.stringify({ version: 1, items: [
      { id: 'p1', kind: { toString: 0 }, label: '壞的' },
      { id: 'p2', kind: 'keys', key: { toString: 0 } },
      { id: 'p3', kind: 'text', text: 'ok', label: '好的', enter: false },
    ] });
    const { ctx, page, errors } = await phone({ stored: { quick: evil } });
    const n = await page.$$eval('#keyStrip .q-item', (els) => els.length).catch(() => -1);
    check('P 存著的一列有 {"toString":0} 這種欄位 → 頁面照常啟動、連上', n === 3 && (await page.evaluate(() => document.getElementById('dot').classList.contains('ready'))), String(n));
    check('P 那兩項停用（⚠），好的那項照常', (await page.$$eval('#keyStrip .q-item.off', (els) => els.length)) === 2);
    check('P 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- Q. an import with many bad entries: every reason is shown ----------------
  if (want('Q')) {
    const { ctx, page, errors } = await phone();
    await page.tap('#quickEditBtn');
    await page.click('.io summary');
    const bad = JSON.stringify({ app: 'sofapad', type: 'quick', version: 1, items: [
      { kind: 'keys', key: 'nope1' }, { kind: 'keys', key: 'nope2' }, { kind: 'keys', key: 'nope3' },
      { kind: 'keys', key: 'nope4' }, { kind: 'keys', key: 'nope5' }, { kind: { toString: 0 } },
    ] });
    await page.fill('#ioText', bad);
    await page.click('#importAppend');
    const msg = await page.textContent('#ioMsg');
    check('Q 六個項目都不能用 → 六個原因都列出來（不是只有前三個）', [1, 2, 3, 4, 5, 6].every((i) => msg.includes(`第 ${i} 個`)) && !/ …$/.test(msg.trim()), msg);
    check('Q 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ================= review 4 =================
  // ---------------- R. Batch: while the text waits, 送出 waits too; the Enter is what was asked when sending -------
  if (want('R')) {
    let { ctx, page, errors, wsMode } = await phone({ route: true, stored: { settings: JSON.stringify({ mode: 'buffer', enterAfter: true }) } });
    const order = [];
    const slow = (ms, ok = true) => (dir, m, api) => {
      if (dir === 'up' && (m.t === 'text' || m.t === 'key')) order.push(`${m.t} ${m.s || m.k}`);
      if (dir === 'up' && m.t === 'text') { setTimeout(() => { order.push('ack'); api.toPage({ t: 'ack', id: m.id, ok, ...(ok ? { via: 'paste' } : { err: 'inject', why: 'clipboard' }) }); }, ms); return 'handled'; }
      return null;
    };
    const enterKey = () => page.evaluate(() => document.getElementById('input').dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertLineBreak' })));
    const openKb = async () => { await page.evaluate(() => window.__setKeyboard(0)); await sleep(150); await page.tap('#btnKeyboard'); await page.evaluate(() => window.__setKeyboard(330)); await sleep(200); };
    await openKb();
    await page.evaluate(() => window.__type('草稿甲'));
    wsMode.fn = slow(800, false);   // refused, slowly
    await page.tap('#sendBtn');
    await sleep(150);
    await openKb();
    await enterKey();               // keyboard 送出 on the now empty box, while 草稿甲 waits
    await sleep(100);
    const said = await page.textContent('#banner');
    await sleep(1200);
    check('R 等待文字結果時，空框再按送出 → 不會單獨送 Enter（文字被拒，Mac 的舊草稿不會被送出）', JSON.stringify(order) === JSON.stringify(['text 草稿甲', 'ack']), JSON.stringify(order));
    check('R 畫面說明上一段還在等 Mac', /還在等 Mac/.test(said), said);
    check('R 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
    // sent with "Enter after sending" off, turned on while the text waits: no Enter for that text
    ({ ctx, page, errors, wsMode } = await phone({ route: true, stored: { settings: JSON.stringify({ mode: 'buffer', enterAfter: false }) } }));
    order.length = 0;
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await page.evaluate(() => window.__type('草稿乙'));
    wsMode.fn = slow(1500);
    await page.tap('#sendBtn');
    await sleep(150);
    await page.evaluate(() => window.__setKeyboard(0));
    await sleep(200);
    await page.tap('#settingsBtn');
    await page.click('#enterAfter');
    await sleep(2000);
    check('R 送出時沒開自動 Enter、等待中才打開 → 這一段不追加 Enter', JSON.stringify(order) === JSON.stringify(['text 草稿乙', 'ack']), JSON.stringify(order));
    check('R 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- S. 甲 typed on the Mac, only its ack lost: 乙 (queued) does not follow ----------------
  if (want('S')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts, 'dev.ackms': '1500' } });
    let aaa = null;
    wsMode.fn = (dir, m) => {
      if (dir === 'up' && m.t === 'text' && m.s === 'aaa') aaa = m.id;
      if (dir === 'down' && m.t === 'ack' && m.id === aaa) return 'handled';   // the Mac typed it; the ack is lost
      return null;
    };
    await sent(page, wsMode);
    const logBefore = macLog().length;
    await tapQuick(page, '甲');
    await sleep(100);
    await tapQuick(page, '乙');
    await sleep(3500);
    const log = macLog().slice(logBefore).filter((l) => /^(type|key) /.test(l)).map((l) => l.replace(/ mods.*/, ''));
    check('S Mac 打了「aaa」（文字到了，只是 ACK 丟了）', log.includes('type "aaa"'), JSON.stringify(log));
    check('S 沒有按 Enter、也沒有接著打「bbb」（不會變成 aaabbb 再按 Enter）', !log.includes('key 36') && !log.includes('type "bbb"'), JSON.stringify(log));
    check('S 畫面說明「乙」沒有送出，因為不確定「甲」有沒有打進去', /乙.*沒有送出.*不確定/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    check('S 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- T. a refused Batch text while a new draft is in the box: kept whole, and put back on demand -------
  if (want('T')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { settings: JSON.stringify({ mode: 'buffer' }), 'dev.ackms': '1500' } });
    const long = '第一段很長的草稿，超過二十四個字的內容，一定要完整取回才行喔，一個字都不能少！';
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await page.evaluate((s) => window.__type(s), long);
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && m.t === 'text' && m.s === long) { setTimeout(() => api.toPage({ t: 'ack', id: m.id, ok: false, err: 'inject', why: 'clipboard' }), 600); return 'handled'; }
      if (dir === 'up' && m.t === 'text' && m.s === '第二段') return 'handled';   // never answered
      return null;
    };
    await page.tap('#sendBtn');
    await sleep(100);
    await page.evaluate(() => window.__setKeyboard(0));
    await sleep(150);
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(150);
    await page.evaluate(() => window.__type('新的'));
    await sleep(1000);
    check('T 被拒時框裡已有新草稿 → 新草稿不動，出現「取回草稿」', (await page.inputValue('#input')) === '新的' && (await page.isVisible('#draftBack')), await page.inputValue('#input'));
    check('T 畫面說明沒送到、草稿存起來了', /沒有送到.*存起來/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    if (await page.isVisible('#draftBack').catch(() => false)) await page.tap('#draftBack');   // (no such button before)
    await sleep(200);
    check('T 按「取回草稿」→ 完整草稿（不只前 24 字）放回框的最前面，沒有送出', (await page.inputValue('#input')) === long + '新的' && !(await page.isVisible('#draftBack')), await page.inputValue('#input'));
    // no answer at all (timeout): kept too, and said as unsure, not as refused
    await page.evaluate(() => { const e = document.getElementById('input'); e.value = ''; e.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' })); });
    await page.evaluate(() => window.__type('第二段'));
    await page.tap('#sendBtn');
    await sleep(100);
    await page.evaluate(() => window.__setKeyboard(0));
    await sleep(150);
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(150);
    await page.evaluate(() => window.__type('又一段'));
    await sleep(2200);
    check('T Mac 沒有回應（逾時）→ 也存起來，並說「不確定有沒有打進去」（和被拒分開說）', (await page.isVisible('#draftBack')) && /不確定/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    check('T 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- U. drag lock on, the page goes to the background while a text waits: no Enter ----------------
  if (want('U')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts } });
    await page.tap('#btnLock');
    await sleep(200);
    slowTextAcks(wsMode, 600);
    await sent(page, wsMode);
    await tapQuick(page, '甲');
    await sleep(150);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(1200);
    const got = (await sent(page, wsMode)).filter((x) => ['text', 'key', 'release_all'].includes(x.t)).map((x) => (x.t === 'text' ? `text ${x.s}` : x.t === 'key' ? `key ${x.k}` : x.t));
    check('U 鎖定拖曳時切到背景（Mac 放開所有按鈕）→ 等候中的「甲」不按 Enter', got.includes('text aaa') && got.includes('release_all') && !got.includes('key enter'), JSON.stringify(got));
    check('U 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ================= review 5 =================
  // ---------------- V. 甲 typed, its ack lost; 乙 tapped meanwhile waits for 注音: still dropped after the timeout ----
  if (want('V')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { quick: twoTexts, 'dev.ackms': '1500' } });
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    let aaa = null;
    wsMode.fn = (dir, m) => {
      if (dir === 'up' && m.t === 'text' && m.s === 'aaa') aaa = m.id;
      if (dir === 'down' && m.t === 'ack' && m.id === aaa) return 'handled';   // typed on the Mac; the ack is lost
      return null;
    };
    const logBefore = macLog().length;
    await tapQuick(page, '甲');
    await sleep(150);
    await page.evaluate(() => window.__composeStart('ㄋㄧˇ'));
    await sleep(100);
    await tapQuick(page, '乙');                 // waits for the composition (a queue of its own)
    await sleep(2300);                         // 甲's ack times out meanwhile
    await page.evaluate(() => window.__composeEnd('ㄋㄧˇ', '你'));
    await sleep(1000);
    const log = macLog().slice(logBefore).filter((l) => /^(type|key) /.test(l)).map((l) => l.replace(/ mods.*/, ''));
    check('V 「甲」ACK 逾時前點的「乙」在等組字 → 組字結束後也不送（不會 aaa、bbb、Enter）', log.includes('type "aaa"') && !log.includes('type "bbb"') && !log.includes('key 36'), JSON.stringify(log));
    check('V 畫面說明「乙」沒有送出、不確定「甲」', /乙.*沒有送出.*不確定/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    check('V 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- W. Batch drafts by message id: a 'late' refusal recovered once; several kept, back in order ----
  if (want('W')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { settings: JSON.stringify({ mode: 'buffer' }), 'dev.ackms': '3000' } });
    const openKb = async () => { await page.evaluate(() => { document.activeElement?.blur(); window.__setKeyboard(0); }); await sleep(150); await page.tap('#btnKeyboard'); await page.evaluate(() => window.__setKeyboard(330)); await sleep(200); };
    const refuse = (match, err, ms) => (dir, m, api) => {
      if (dir === 'up' && m.t === 'text' && match.includes(m.s)) {
        setTimeout(() => api.toPage({ t: 'ack', id: m.id, ok: false, err, ...(err === 'late' ? { late: 900 } : { why: 'clipboard' }) }), ms);
        return 'handled';
      }
      return null;
    };
    await openKb();
    await page.evaluate(() => window.__type('草稿A1'));
    wsMode.fn = refuse(['草稿A1'], 'late', 100);   // the link reports a 'late' ack as undelivered too
    await page.tap('#sendBtn');
    await sleep(800);
    const visible1 = await page.isVisible('#draftBack');
    check('W 「太晚、沒打」的拒絕只復原一次：草稿放回空框，不會另外存一份（取回後不會變成 A1A1）', (await page.inputValue('#input')) === '草稿A1' && !visible1, JSON.stringify({ box: await page.inputValue('#input'), visible1 }));
    // two drafts kept while new text is in the box: back in the order they were written, before the box's text
    await page.fill('#input', '');
    if (visible1) { await page.tap('#draftBack'); await page.fill('#input', ''); }
    await openKb();
    await page.evaluate(() => window.__type('A'));
    wsMode.fn = refuse(['A', 'B'], 'inject', 1500);
    await page.tap('#sendBtn');
    await sleep(100);
    await openKb();
    await page.evaluate(() => window.__type('B'));
    await sleep(1800);                         // A refused: kept (the box has B)
    await page.tap('#sendBtn');
    await sleep(100);
    await openKb();
    await page.evaluate(() => window.__type('C'));
    await sleep(1800);                         // B refused: kept (the box has C)
    if (await page.isVisible('#draftBack')) await page.tap('#draftBack');
    await sleep(200);
    check('W 兩份草稿 A、B 存著、框裡是 C → 取回後是 ABC（照原本的順序）', (await page.inputValue('#input')) === 'ABC', await page.inputValue('#input'));
    // a timeout puts D back; the reconnect then reports D as not typed: not recovered a second time
    await page.fill('#input', '');
    await openKb();
    await page.evaluate(() => window.__type('D'));
    wsMode.fn = (dir, m) => (dir === 'up' && m.t === 'text' && m.s === 'D' ? 'handled' : null);   // the Mac never gets it
    await page.tap('#sendBtn');
    await sleep(3500);                         // no ack: timeout, D back in the empty box
    const afterTimeout = await page.inputValue('#input');
    wsMode.fn = null;
    wsMode.sockets.at(-1).close();
    await sleep(4500);                         // reconnected: the Mac's last id is before D, so the page reports D
    check('W 逾時已放回的草稿，重連時又被回報沒打 → 不再復原第二次（框裡只有一個 D、沒有「取回草稿」）', afterTimeout === 'D' && (await page.inputValue('#input')) === 'D' && !(await page.isVisible('#draftBack')), JSON.stringify({ afterTimeout, box: await page.inputValue('#input'), back: await page.isVisible('#draftBack'), banner: await page.textContent('#banner') }));
    check('W 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- X. the Mac could not write its clipboard nor put it back: the clipboard warning ----------------
  if (want('X')) {
    const { ctx, page, errors, wsMode } = await phone({ route: true });
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && m.t === 'text' && m.s === '繼續') { api.toPage({ t: 'ack', id: m.id, ok: false, err: 'inject', why: 'clipboard-lost' }); return 'handled'; }
      return null;
    };
    await tapQuick(page, '繼續');
    await sleep(600);
    check('X 寫入和還原都失敗（clipboard-lost）→ 畫面也警告剪貼簿沒能放回', /剪貼簿也沒能放回/.test(await page.textContent('#banner')), await page.textContent('#banner'));
    check('X 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }
  if (want('X')) {
    // review 6: the same for a Batch text — the draft's own note keeps the clipboard warning
    const { ctx, page, errors, wsMode } = await phone({ route: true, stored: { settings: JSON.stringify({ mode: 'buffer' }) } });
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && m.t === 'text' && m.s === '整段草稿') { setTimeout(() => api.toPage({ t: 'ack', id: m.id, ok: false, err: 'inject', why: 'clipboard-lost' }), 300); return 'handled'; }
      return null;
    };
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(330));
    await sleep(200);
    await page.evaluate(() => window.__type('整段草稿'));
    await page.tap('#sendBtn');
    await sleep(900);
    const banner = await page.textContent('#banner');
    check('X 整段送出：寫入和還原都失敗 → 草稿放回框裡，提示也警告剪貼簿沒能放回', (await page.inputValue('#input')) === '整段草稿' && /放回框裡/.test(banner) && /剪貼簿也沒能放回/.test(banner), JSON.stringify({ box: await page.inputValue('#input'), banner }));
    check('X 整段：沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ================= review 6 =================
  const batchPhone = (extra = {}) => phone({ route: true, stored: { quick: twoTexts, settings: JSON.stringify({ mode: 'buffer' }), 'dev.ackms': '20000', ...extra } });
  const openKbOn = async (page) => { await page.evaluate(() => { document.activeElement?.blur(); window.__setKeyboard(0); }); await sleep(150); await page.tap('#btnKeyboard'); await page.evaluate(() => window.__setKeyboard(330)); await sleep(200); };

  // ---------------- Y. the reconnect reports a shortcut's text A, then a Batch draft B: kept as "AB", in that order ----
  if (want('Y')) {
    const { ctx, page, errors, wsMode } = await batchPhone();
    wsMode.fn = (dir, m) => (dir === 'up' && m.t === 'text' ? 'handled' : null);   // the Mac gets neither
    await openKbOn(page);
    await tapQuick(page, '甲');                // aaa: waits for its ack
    await sleep(200);
    await page.evaluate(() => window.__type('B'));
    await page.tap('#sendBtn');               // B: waits for its ack
    await sleep(200);
    await openKbOn(page);
    await page.evaluate(() => window.__type('C'));
    wsMode.fn = null;
    wsMode.sockets.at(-1).close();
    await sleep(4500);                         // reconnected: aaa and B were not typed
    if (await page.isVisible('#draftBack')) await page.tap('#draftBack');
    await sleep(200);
    check('Y 重連回報「aaa」（快捷鍵）再「B」（整段草稿），框裡是 C → 取回後是 aaaBC（照原本的順序）', (await page.inputValue('#input')) === 'aaaBC', await page.inputValue('#input'));
    check('Y 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- Z. 送出 while the socket is closing (the dot still green): B stays; A is still reported ----------
  if (want('Z')) {
    const { ctx, page, errors, wsMode } = await batchPhone();
    wsMode.fn = (dir, m) => (dir === 'up' && m.t === 'text' ? 'handled' : null);
    await openKbOn(page);
    await page.evaluate(() => {   // the page's socket, caught at its next send
      const orig = WebSocket.prototype.send;
      WebSocket.prototype.send = function (d) { window.__ws = this; return orig.call(this, d); };
    });
    await tapQuick(page, '甲');                // aaa: sent, no ack yet
    await sleep(200);
    await page.evaluate(() => window.__type('B'));
    const sentBefore = wsMode.up.filter((m) => m.t === 'text').length;
    await page.evaluate(() => {
      const ws = window.__ws;
      const own = Object.getOwnPropertyDescriptor(ws, 'readyState');
      window.__restoreWs = () => { delete ws.readyState; if (own) Object.defineProperty(ws, 'readyState', own); };
      Object.defineProperty(ws, 'readyState', { configurable: true, get() { return 2; }, set() {} });   // CLOSING
    });
    await page.tap('#sendBtn');
    await sleep(300);
    await page.evaluate(() => window.__restoreWs());
    const box1 = await page.inputValue('#input');
    const sentB = wsMode.up.filter((m) => m.t === 'text').length - sentBefore;
    check('Z 連線正在關閉時按送出 → B 沒有送出、留在框裡', box1 === 'B' && sentB === 0, JSON.stringify({ box1, sentB }));
    wsMode.fn = null;
    wsMode.sockets.at(-1).close();
    await sleep(4500);                         // reconnected: the Mac reports aaa as not typed
    const banner = await page.textContent('#banner');
    const back = await page.isVisible('#draftBack');
    if (back) await page.tap('#draftBack');
    await sleep(200);
    check('Z 「aaa」沒有被誤標成已復原：重連時照樣說明並存起來（取回後 aaaB）', /aaa/.test(banner) && back && (await page.inputValue('#input')) === 'aaaB', JSON.stringify({ banner, back, box: await page.inputValue('#input') }));
    check('Z 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ================= review 7 =================
  // ---------------- a. Batch B, then 即時, C typed while B waits; B comes back `late`: B kept, C still goes ----------
  if (want('a')) {
    const { ctx, page, errors, wsMode } = await batchPhone();
    wsMode.fn = (dir, m, api) => {
      if (dir === 'up' && m.t === 'text' && m.s === '整段B') {
        setTimeout(() => api.toPage({ t: 'ack', id: m.id, ok: false, err: 'late', late: 4000 }), 1200);
        return 'handled';
      }
      return null;
    };
    await openKbOn(page);
    await page.evaluate(() => window.__type('整段B'));
    await page.tap('#sendBtn');
    await sleep(100);
    await page.focus('#input');
    await page.tap('#modeBtn');                // 即時
    await sleep(100);
    const live = await page.evaluate(() => JSON.parse(localStorage.getItem('pkm.settings') || localStorage.getItem('settings') || '{}').mode);
    const upBefore = wsMode.up.length;
    await page.evaluate(() => window.__type('C'));
    await sleep(2500);                         // B's late ack at 1.2 s; then C goes
    const up = wsMode.up.slice(upBefore).filter((m) => m.t === 'text').map((m) => m.s);
    const kept = await page.evaluate(() => sessionStorage.getItem('pkm.keptDrafts'));
    const box = await page.inputValue('#input');
    check('a 整段 B 送出後切即時、打 C；B 收到 late → C 照樣送到 Mac，框裡的 C 沒被清掉', up.includes('C') && box.includes('C'), JSON.stringify({ live, up, box }));
    check('a B 整份存起來（回到整段模式可以取回）', /整段B/.test(kept || ''), JSON.stringify({ kept, banner: await page.textContent('#banner') }));
    check('a 沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.stop();
}

const pass = results.filter((r) => r.ok).length;
mkdirSync(join(ROOT, 'design/evidence'), { recursive: true });
writeFileSync(join(ROOT, `design/evidence/sofa14-review-${label}.json`), JSON.stringify({ web: label, pass, total: results.length, results }, null, 1));
console.log(`${pass}/${results.length} ${pass === results.length ? 'PASS' : 'FAIL'}`);
process.exit(pass === results.length ? 0 : 1);
