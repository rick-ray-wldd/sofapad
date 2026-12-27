// SOFA-14 (5.0) in a real page: the remote-style layout and the shortcut row Ray edits on the phone.
// Headless Chrome (iPhone size, touch through CDP) against pkm-server --dry-run on 127.0.0.1: nothing reaches the Mac.
// Every message the page sends is recorded (window.__sent), so each shortcut is checked by what it sends.
//  1. a new phone: the 8 AI shortcuts and a visible ✎ 編輯 at the end of the row; what each kind sends;
//     a swipe that starts on a shortcut scrolls the row and presses nothing (I-19);
//  2. the editor: add (keys / text / text + ⏎), change, rename, reorder with a real ≡ touch drag, delete + undo,
//     the catalogue's 「4.5.2 的編輯鍵」 in one tap, reset; saved in localStorage pkm.quick across a reload;
//  3. 4.5.x saved data in the browser: the row Ray had becomes the new row, the old keys stay byte for byte;
//  4. portrait, landscape, keyboard up (both), English: ✎ reachable, nothing cut off, no Chinese in English;
// and the visible controls / words of each screen. Writes design/evidence/sofa14-remote.json and
// design/screenshots/sofa14/*.png.
//   node tools/sofa14-remote.mjs
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer, ROOT, IPHONE_UA, INSETS } from './test-server.mjs';

const shotsDir = join(ROOT, 'design/screenshots/sofa14');
mkdirSync(shotsDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const counts = {};
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: ok ? undefined : detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : '  → ' + detail}`);
}

const recordSends = () => {
  window.__sent = [];
  const orig = WebSocket.prototype.send;
  WebSocket.prototype.send = function (data) {
    try {
      const m = JSON.parse(data);
      if (m.t !== 'auth' && m.t !== 'ping') window.__sent.push(m);
    } catch { /* binary */ }
    return orig.call(this, data);
  };
};
// iOS shrinks only the visual viewport when the keyboard opens (interactive-widget=resizes-visual)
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
    let kb = document.getElementById('__kb');
    if (!kb) {
      kb = document.createElement('div');
      kb.id = '__kb';
      kb.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99;background:#3b3f46;color:#c9ced6;font:14px -apple-system,sans-serif;display:flex;align-items:center;justify-content:center;pointer-events:none';
      document.body.append(kb);
    }
    kb.style.height = h + 'px';
    kb.style.display = h ? 'flex' : 'none';
    kb.textContent = `iOS keyboard (stand-in, ${h} px)`;
    for (const f of listeners.resize || []) f({ type: 'resize' });
  };
  addEventListener('resize', () => window.__setKeyboard(window.__keyboard));
};
// visible controls and the characters of visible text (the same count as the 4.5.2 "before" numbers)
const countScreen = () => {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (!(r.width > 1 && r.height > 1) || s.visibility === 'hidden' || el.closest('[hidden]') || el.closest('#__kb')) return false;
    const vh = window.visualViewport ? visualViewport.height : innerHeight;
    let L = Math.max(r.left, 0), T = Math.max(r.top, 0), R = Math.min(r.right, innerWidth), B = Math.min(r.bottom, vh);
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.opacity === '0' || cs.display === 'none') return false;
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || cs.clipPath !== 'none') {
        const ar = a.getBoundingClientRect();
        L = Math.max(L, ar.left); T = Math.max(T, ar.top); R = Math.min(R, ar.right); B = Math.min(B, ar.bottom);
      }
    }
    if (R - L < Math.min(12, r.width / 2) || B - T < Math.min(12, r.height / 2)) return false;
    const hit = document.elementFromPoint((L + R) / 2, (T + B) / 2);
    if (!hit) return false;
    const big = hit === document.documentElement || hit === document.body || hit.id === 'app';
    return el === hit || el.contains(hit) || (!big && hit.contains(el));
  };
  const controls = [...document.querySelectorAll('button, textarea, input, select, .caret-pad')].filter(vis);
  let chars = 0;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const p = w.currentNode.parentElement;
    if (p && vis(p) && w.currentNode.textContent.trim()) chars += w.currentNode.textContent.trim().length;
  }
  return { controls: controls.length, textChars: chars };
};

const server = await startServer();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let token = null;

async function phone({ locale = 'zh-TW', stored = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale, colorScheme: 'dark', userAgent: IPHONE_UA });
  await ctx.addInitScript(recordSends);
  await ctx.addInitScript(fakeVisualViewport);
  if (token) await ctx.addInitScript((t) => { if (!localStorage.getItem('pkm.token')) localStorage.setItem('pkm.token', t); }, token);
  if (stored) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem('pkm.' + k, v); sessionStorage.setItem('__seeded', '1'); } }, stored);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGE ERROR ' + e.message); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS.portrait });
  await page.goto(server.url + (token ? '' : '#pair=' + server.code));
  await page.waitForFunction(() => document.getElementById('dot').classList.contains('ready'));
  token ||= await page.evaluate(() => localStorage.getItem('pkm.token'));
  await sleep(300);
  return { ctx, page, cdp, errors };
}
const rect = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const b = el.getBoundingClientRect();
  const shown = b.width > 0 && b.height > 0 && getComputedStyle(el).display !== 'none' && !el.closest('[hidden]');
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), bottom: Math.round(b.bottom), right: Math.round(b.right), shown };
}, sel);
const sent = (page) => page.evaluate(() => window.__sent.splice(0));
const keys = (msgs) => msgs.filter((m) => m.t === 'key').map((m) => `${(m.mods || []).slice().sort().join('+')}${m.mods && m.mods.length ? '+' : ''}${m.k}`);
const rowLabels = (page) => page.$$eval('#keyStrip > *', (els) => els.map((e) => (e.querySelector('b') ? e.querySelector('b').textContent : e.id)));
const listLabels = (page) => page.$$eval('#quickList li[data-id] .what b', (els) => els.map((e) => e.textContent));
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pkm.quick')));
const touch = (cdp, type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
async function shot(page, name) { await page.screenshot({ path: join(shotsDir, `${name}.png`) }); }
async function count(page, name) { counts[name] = await page.evaluate(countScreen); }

try {
  // ---------------- 1. a new phone ----------------
  {
    const { ctx, page, cdp, errors } = await phone();
    const row = await rowLabels(page);
    check('新手機：快捷鍵列是 AI 常用的 8 個', row.join() === '送出,換行,停止,中斷,繼續,/指令,上一則,caretPad', row.join());
    const edit = await rect(page, '#quickEditBtn');
    const strip = await rect(page, '#keyStrip');
    check('列尾有看得見的「✎ 編輯」（固定在最右，不跟著捲走）', edit.shown && (await page.textContent('#quickEditBtn')).includes('✎') && edit.x >= strip.right - 1 && edit.right <= 390, JSON.stringify({ edit, strip }));
    check('四個圓鈕：左鍵、右鍵、拖曳鎖定、打字，下面有小字', (await page.$$eval('#circles .cap', (els) => els.map((e) => e.textContent))).join() === '左鍵,右鍵,拖曳鎖定,打字・聽寫');
    const pad = await rect(page, '#pad');
    check('直拿：觸控板是一整塊，高度 ≥ 500 px', pad.h >= 500, JSON.stringify(pad));
    await count(page, 'portrait');
    await shot(page, 'zh-portrait');
    await sent(page);

    await page.tap('#keyStrip .q-item[aria-label^="送出"]');
    await sleep(150);
    let m = await sent(page);
    check('點「送出」→ 只送 key enter', keys(m).join() === 'enter' && !m.some((x) => x.t === 'text'), JSON.stringify(m));
    await page.tap('#keyStrip .q-item[aria-label^="中斷"]');
    await sleep(150);
    m = await sent(page);
    check('點「中斷」→ 送 ctrl+c', keys(m).join() === 'ctrl+c', JSON.stringify(m));
    await page.evaluate(() => document.querySelector('#keyStrip .q-item[aria-label^="繼續"]').scrollIntoView({ inline: 'nearest' }));
    await page.tap('#keyStrip .q-item[aria-label^="繼續"]');
    await sleep(250);
    m = await sent(page);
    const iText = m.findIndex((x) => x.t === 'text');
    check('點「繼續」（文字＋送出）→ 先送 text「繼續」，再送 key enter', iText >= 0 && m[iText].s === '繼續' && keys(m.slice(iText + 1)).join() === 'enter', JSON.stringify(m));
    check('文字快捷鍵有 Mac 端確認（acked，不會重送）', (await page.evaluate(() => window.pkmLink.pending.length)) === 0);
    await page.evaluate(() => document.querySelector('#keyStrip .q-item[aria-label^="/指令"]').scrollIntoView({ inline: 'nearest' }));
    await page.tap('#keyStrip .q-item[aria-label^="/指令"]');
    await sleep(250);
    m = await sent(page);
    check('點「/指令」（只有文字）→ 送 text「/」，不按 enter', m.some((x) => x.t === 'text' && x.s === '/') && keys(m).length === 0, JSON.stringify(m));

    // a swipe that starts on a shortcut scrolls the row; it presses nothing (I-19)
    await page.evaluate(() => { document.getElementById('keyStrip').scrollLeft = 0; });
    await sleep(100);
    const b = await rect(page, '#keyStrip .q-item:nth-child(3)');
    const y = b.y + b.h / 2;
    await touch(cdp, 'touchStart', [{ x: b.x + b.w / 2, y }]);
    for (let i = 1; i <= 12; i++) { await sleep(16); await touch(cdp, 'touchMove', [{ x: b.x + b.w / 2 - i * 18, y }]); }
    await touch(cdp, 'touchEnd', []);
    await sleep(500);
    m = await sent(page);
    const sl = await page.evaluate(() => document.getElementById('keyStrip').scrollLeft);
    check('從按鈕上開始往左滑 → 快捷鍵列捲動，沒有按下任何鍵', sl > 40 && keys(m).length === 0 && !m.some((x) => x.t === 'text'), JSON.stringify({ sl, m }));

    // ---------------- 2. the editor ----------------
    await page.tap('#quickEditBtn');
    await sleep(200);
    check('✎ 編輯 → 打開快捷鍵編輯', !(await page.isHidden('#quickSheet')));
    await count(page, 'editor');
    await page.evaluate(() => { document.querySelector('#quickSheet .sheet-card').scrollTop = 0; });
    await shot(page, 'zh-editor');
    // add: a key combination
    await page.click('#quickAdd');
    await page.click('[data-pick="cmd"]');
    await page.click('[data-pick="shift"]');
    await page.selectOption('#qfKey', 'p');
    await page.fill('#qfLabel', '指令面板');
    check('新增（按鍵）：預覽寫出 ⇧⌘P', (await page.textContent('#qfPreview')).includes('⇧⌘P'), await page.textContent('#qfPreview'));
    await count(page, 'form-keys');
    await shot(page, 'zh-form-keys');
    await page.click('#qfSave');
    // add: text, not sent
    await page.click('#quickAdd');
    await page.click('#qfKind [data-kind="text"]');
    await page.fill('#qfLabel', '說明');
    await page.fill('#qfTextInput', '請解釋這段程式碼');
    await page.uncheck('#qfEnter');
    await count(page, 'form-text');
    await shot(page, 'zh-form-text');
    await page.click('#qfSave');
    // add: text + send
    await page.click('#quickAdd');
    await page.click('#qfKind [data-kind="text"]');
    await page.fill('#qfLabel', '跑測試');
    await page.fill('#qfTextInput', 'run the tests');
    await page.click('#qfSave');
    // a lone letter needs a modifier
    await page.click('#quickAdd');
    await page.selectOption('#qfKey', 'k');
    await page.click('#qfSave');
    check('單獨一個字母不能存（要加修飾鍵），表單留著並說明', !(await page.isHidden('#quickFormSheet')) && (await page.textContent('#qfMsg')).length > 0, await page.textContent('#qfMsg'));
    await page.click('#qfCancel');
    let list = await listLabels(page);
    check('新增三個 → 加在列尾：指令面板、說明、跑測試', list.slice(-3).join() === '指令面板,說明,跑測試', list.join());
    let st = await stored(page);
    const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
    const last3 = st.items.slice(-3).map(({ id, ...x }) => sortKeys(x));
    check('存進 localStorage pkm.quick（version 1）：內容一字不差',
      st.version === 1 && JSON.stringify(last3) === JSON.stringify([
        { kind: 'keys', key: 'p', mods: ['shift', 'cmd'], label: '指令面板' },
        { kind: 'text', text: '請解釋這段程式碼', enter: false, label: '說明' },
        { kind: 'text', text: 'run the tests', enter: true, label: '跑測試' }].map(sortKeys)), JSON.stringify(last3));
    // change content and name
    const idBefore = st.items[st.items.length - 2].id;
    await page.click('#quickList li:nth-last-child(2) .what');
    check('點一列 → 表單帶出原本的內容', (await page.inputValue('#qfTextInput')) === '請解釋這段程式碼' && !(await page.isChecked('#qfEnter')));
    await page.fill('#qfTextInput', '請用三句話解釋這段程式碼');
    await page.check('#qfEnter');
    await page.fill('#qfLabel', '解釋');
    await page.click('#qfSave');
    st = await stored(page);
    const changed = st.items[st.items.length - 2];
    check('修改內容和名稱 → 存回同一個項目（id 不變、位置不變）', changed.label === '解釋' && changed.text === '請用三句話解釋這段程式碼' && changed.enter === true && changed.id === idBefore, JSON.stringify(changed));
    // reorder: a real touch drag on ≡, from the last row to the top
    {
      await page.evaluate(() => { document.querySelector('#quickSheet .sheet-card').scrollTop = 0; });
      await sleep(100);
      const n = (await listLabels(page)).length;
      const from = await rect(page, `#quickList li:nth-child(${n}) .handle`);
      await page.evaluate((k) => document.querySelector(`#quickList li:nth-child(${k})`).scrollIntoView({ block: 'center' }), n);
      await sleep(100);
      const f = await rect(page, `#quickList li:nth-child(${n}) .handle`);
      const to = await rect(page, '#quickList li:nth-child(1)');
      const x = f.x + f.w / 2;
      let yy = f.y + f.h / 2;
      await touch(cdp, 'touchStart', [{ x, y: yy }]);
      // drag up in steps; the card scrolls near its top edge, so keep going until the item is first
      for (let i = 0; i < 160; i++) {
        yy = yy > 72 ? yy - 12 : (i % 2 ? 60 : 64);   // a finger held near the top edge still wiggles: the card keeps scrolling
        await touch(cdp, 'touchMove', [{ x, y: yy }]);
        await sleep(16);
        if (i > 20 && (await listLabels(page))[0] === '跑測試') break;
      }
      await touch(cdp, 'touchEnd', []);
      await sleep(300);
      void from; void to;
    }
    list = await listLabels(page);
    check('按住 ≡ 拖到最上面 → 跑測試排第一（真的觸控拖曳）', list[0] === '跑測試', list.join());
    st = await stored(page);
    check('排序存進 pkm.quick', st.items[0].label === '跑測試');
    const row2 = await rowLabels(page);
    check('主畫面快捷鍵列跟著換順序', row2[0] === '跑測試', row2.join());
    // delete + undo
    await page.click('#quickList li:nth-child(1) .del');
    list = await listLabels(page);
    check('按 − 刪除 → 不見了，出現「復原」', !list.includes('跑測試') && !(await page.isHidden('#quickUndo')), list.join());
    await page.click('#quickUndo');
    list = await listLabels(page);
    check('按「復原」→ 回到原本的位置', list[0] === '跑測試', list.join());
    // the 4.5.2 editing keys in one tap
    const before = (await listLabels(page)).length;
    await page.click('[data-add-all="edit"]');
    list = await listLabels(page);
    check('「4.5.2 的編輯鍵」全部加入 → 拷貝、貼上、剪下、還原、重做、全選、← ↓ →（↑ 已經有「上一則」）',
      list.length === before + 9 && ['拷貝', '貼上', '剪下', '還原', '重做', '全選'].every((x) => list.includes(x)), list.join());
    await page.click('[data-add-all="edit"]');
    check('再按一次 → 不會重複加', (await listLabels(page)).length === before + 9);
    const chipsPressed = await page.$$eval('#quickCatalog .chips[data-group="edit"] button', (els) => els.every((b) => b.getAttribute('aria-pressed') === 'true'));
    check('清單裡加過的都打勾', chipsPressed);
    await page.evaluate(() => { const c = document.querySelector('#quickSheet .sheet-card'); c.scrollTop = document.getElementById('quickCatalog').offsetTop - 40; });
    await sleep(100);
    await shot(page, 'zh-editor-catalog');
    await page.click('#quickDone');
    // the new ones work
    await page.evaluate(() => document.querySelector('#keyStrip .q-item[data-k="v"][data-mods="cmd"]').scrollIntoView({ inline: 'nearest' }));
    await page.tap('#keyStrip .q-item[data-k="v"][data-mods="cmd"]');
    await sleep(150);
    m = await sent(page);
    check('加進來的「貼上」→ 送 cmd+v', keys(m).join() === 'cmd+v', JSON.stringify(m));
    await page.evaluate(() => document.querySelector('#keyStrip .q-item[aria-label^="解釋"]').scrollIntoView({ inline: 'nearest' }));
    await page.tap('#keyStrip .q-item[aria-label^="解釋"]');
    await sleep(250);
    m = await sent(page);
    check('改過的「解釋」→ 送改過的文字再 enter', m.some((x) => x.t === 'text' && x.s === '請用三句話解釋這段程式碼') && keys(m).join() === 'enter', JSON.stringify(m));
    await page.evaluate(() => document.querySelector('#keyStrip .q-item[aria-label^="指令面板"]').scrollIntoView({ inline: 'nearest' }));
    await page.tap('#keyStrip .q-item[aria-label^="指令面板"]');
    await sleep(150);
    m = await sent(page);
    check('「指令面板」→ 送 shift+cmd+p', keys(m).join() === 'cmd+shift+p', JSON.stringify(m));
    // reload: kept
    const want = await rowLabels(page);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('dot').classList.contains('ready'));
    await sleep(300);
    check('重新整理後整列一樣（存在這支手機）', (await rowLabels(page)).join() === want.join(), (await rowLabels(page)).join());
    // reset, two steps
    await page.tap('#quickEditBtn');
    await page.click('#quickReset');
    check('「恢復預設」第一次只是問', (await listLabels(page)).length > 8);
    await page.click('#quickReset');
    check('第二次 → 回到 8 個 AI 快捷鍵', (await listLabels(page)).length === 8, (await listLabels(page)).join());
    // changing a built-in's keys: the button takes the new keys' name, not the old one (review finding)
    await page.click('#quickList li:nth-child(4) .what');   // 中斷 ⌃C
    check('修改預設的「中斷」：名稱欄是空的（自動名稱當提示）', (await page.inputValue('#qfLabel')) === '' && (await page.getAttribute('#qfLabel', 'placeholder')) === '中斷');
    await page.selectOption('#qfKey', 'd');
    await page.click('#qfSave');
    const l4 = (await listLabels(page))[3];
    check('改成 ⌃D 存起來 → 按鈕不再叫「中斷」', l4 !== '中斷' && l4.includes('D'), l4);
    await page.click('#quickReset');
    await page.click('#quickReset');
    await page.click('#quickDone');
    // offline: a text shortcut does not claim it was sent
    server.pause();
    await page.waitForFunction(() => !document.getElementById('dot').classList.contains('ready'), null, { timeout: 15000 });
    await page.evaluate(() => { document.getElementById('toast').textContent = ''; document.querySelector('#keyStrip .q-item[aria-label^="繼續"]').scrollIntoView({ inline: 'nearest' }); });
    await page.tap('#keyStrip .q-item[aria-label^="繼續"]');
    await sleep(300);
    const toastOff = await page.textContent('#toast');
    check('沒連上時點「繼續」→ 不會顯示「已送出」', !/送出|繼續/.test(toastOff || ''), toastOff);
    server.resume();
    await page.waitForFunction(() => document.getElementById('dot').classList.contains('ready'), null, { timeout: 20000 });
    await sent(page);
    await sleep(4300);   // the "not sent" note (4 s) is gone before the layouts are measured
    check('整段沒有頁面錯誤', !errors.length, errors.join(' | '));

    // ---------------- 4. layouts (zh) ----------------
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(380));
    await sleep(300);
    const padK = await rect(page, '#pad');
    const stripK = await rect(page, '#keyStrip');
    const editK = await rect(page, '#quickEditBtn');
    const vh = 844 - 380;
    check('直拿打字：文字框有焦點，⌄ 看得到', (await page.evaluate(() => document.activeElement.id)) === 'input' && (await rect(page, '#kbdClose')).shown);
    check('直拿打字：快捷鍵列和 ✎ 在鍵盤正上方、沒被切到', stripK.shown && editK.shown && stripK.bottom <= vh && vh - stripK.bottom <= 12, JSON.stringify({ stripK, vh }));
    check('直拿打字：觸控板 ≥ 300 px 高（4.5.2 同情境 307）', padK.h >= 300, JSON.stringify(padK));
    await count(page, 'portrait-keyboard');
    await shot(page, 'zh-portrait-keyboard');
    await page.tap('#kbdClose');
    await page.evaluate(() => window.__setKeyboard(0));
    await sleep(200);

    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS.landscape });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => window.dispatchEvent(new Event('orientationchange')));
    await sleep(500);
    const padL = await rect(page, '#pad');
    const editL = await rect(page, '#quickEditBtn');
    const circlesL = await rect(page, '#circles');
    check('橫拿：觸控板在右、圓鈕和快捷鍵在左欄，✎ 看得到', padL.x > circlesL.x && padL.w > 844 / 2 && editL.shown && editL.bottom <= 390, JSON.stringify({ padL, editL }));
    await count(page, 'landscape');
    await shot(page, 'zh-landscape');
    await page.tap('#btnKeyboard');
    await page.evaluate(() => window.__setKeyboard(200));
    await sleep(300);
    const padLK = await rect(page, '#pad');
    const inputLK = await rect(page, '#input');
    check('橫拿打字：文字框在鍵盤上方、觸控板用滿高度（≥ 180）', inputLK.shown && inputLK.bottom <= 190 && padLK.h >= 180, JSON.stringify({ padLK, inputLK }));
    await count(page, 'landscape-keyboard');
    await shot(page, 'zh-landscape-keyboard');
    await page.evaluate(() => document.activeElement.blur());
    await page.evaluate(() => window.__setKeyboard(0));
    await ctx.close();
  }

  // ---------------- 3. 4.5.x saved data, in the browser ----------------
  {
    const layout = JSON.stringify({ version: 2,
      input: ['k:enter', 'x:caret'],
      keys: ['k:escape', 'u:aaa111', 'c:cmd+c', 'm:cmd', 'k:left'],
      side: ['c:cmd+v', 'k:escape', 'x:select', 'c:ctrl,shift,cmd+4', 'u:gone99'] });
    const shortcuts = JSON.stringify({ version: 1, items: [
      { id: 'aaa111', label: '截圖到剪貼簿', key: '4', mods: ['ctrl', 'shift', 'cmd'] },
      { id: 'bbb222', label: 'Slack 送出', key: 'enter', mods: ['cmd'] }] });
    const settings = JSON.stringify({ mode: 'live', sens: 1.5 });
    const { ctx, page, errors } = await phone({ stored: { layout, shortcuts, settings } });
    const row = await page.$$eval('#keyStrip > *', (els) => els.map((e) => e.id === 'caretPad' ? 'caret' : e.id === 'caretSelect' ? 'select' : e.dataset.mod ? 'mod:' + e.dataset.mod : e.getAttribute('aria-label')));
    check('4.5.x 改過的三排 → 升級後同樣的內容、同樣的順序（重複的 esc 和已刪的自訂鍵不帶）',
      JSON.stringify(row) === JSON.stringify(['⏎', 'caret', 'esc', '截圖到剪貼簿 ⌃⇧⌘4', '拷貝 ⌘C', 'mod:cmd', '←', '貼上 ⌘V', 'select', 'Slack 送出 ⌘⏎']), JSON.stringify(row));
    const old = await page.evaluate(() => ({ layout: localStorage.getItem('pkm.layout'), shortcuts: localStorage.getItem('pkm.shortcuts'), settings: localStorage.getItem('pkm.settings') }));
    check('4.5.x 的舊資料原樣保留（pkm.layout、pkm.shortcuts 一個字都沒改）', old.layout === layout && old.shortcuts === shortcuts, JSON.stringify(old).slice(0, 200));
    check('設定沿用（游標速度 1.5）', JSON.parse(old.settings).sens === 1.5);
    check('升級後說一次：原本的按鍵都搬進快捷鍵列', (await page.textContent('#banner')).length > 0 || (await page.evaluate(() => document.body.innerText.includes('快捷鍵列'))), await page.textContent('#banner'));
    await shot(page, 'zh-migrated');
    await page.reload();
    await page.waitForFunction(() => document.getElementById('dot').classList.contains('ready'));
    await sleep(300);
    const row2 = await page.$$eval('#keyStrip > *', (els) => els.length);
    check('重新整理不會再轉一次（列一樣長）', row2 === row.length);
    check('沒有頁面錯誤', !errors.length, errors.join(' | '));
    await ctx.close();
  }

  // ---------------- 4b. English ----------------
  {
    const { ctx, page, errors } = await phone({ locale: 'en-US' });
    const cjk = await page.evaluate(() => {
      const bad = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const p = w.currentNode.parentElement; if (p && !p.closest('[hidden]') && /[\u3000-\u9fff\uff00-\uffef]/.test(w.currentNode.textContent)) bad.push(w.currentNode.textContent.trim()); }
      return bad;
    });
    check('English: no Chinese on the main screen', cjk.length === 0, cjk.join(' | '));
    const row = await rowLabels(page);
    check('English: the AI shortcuts are named in English', row.slice(0, 4).join() === 'Send,New line,Stop,Interrupt', row.join());
    await count(page, 'portrait-en');
    await shot(page, 'en-portrait');
    await page.evaluate(() => document.querySelector('#keyStrip .q-item[aria-label^="Continue"]').scrollIntoView({ inline: 'nearest' }));
    await sent(page);
    await page.tap('#keyStrip .q-item[aria-label^="Continue"]');
    await sleep(250);
    const m = await sent(page);
    check('English: Continue sends "continue" then Enter', m.some((x) => x.t === 'text' && x.s === 'continue') && keys(m).join() === 'enter', JSON.stringify(m));
    await page.tap('#quickEditBtn');
    await sleep(200);
    await page.evaluate(() => { document.querySelector('#quickSheet .sheet-card').scrollTop = 0; });
    await shot(page, 'en-editor');
    const cjk2 = await page.evaluate(() => [...document.querySelectorAll('#quickSheet *')].filter((e) => e.children.length === 0 && /[\u3000-\u9fff]/.test(e.textContent)).map((e) => e.textContent).slice(0, 5));
    check('English: no Chinese in the shortcut editor', cjk2.length === 0, cjk2.join(' | '));
    check('English: no page error', !errors.length, errors.join(' | '));
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.stop();
}

const out = { at: new Date().toISOString(), passed: results.filter((r) => r.ok).length, total: results.length, results, counts };
mkdirSync(join(ROOT, 'design/evidence'), { recursive: true });
writeFileSync(join(ROOT, 'design/evidence/sofa14-remote.json'), JSON.stringify(out, null, 1));
console.log('counts', JSON.stringify(counts));
console.log(`${out.passed}/${out.total} PASS`);
process.exit(out.passed === out.total ? 0 : 1);
