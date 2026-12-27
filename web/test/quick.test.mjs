// SOFA-14 (5.0): the shortcut row (js/quick.js) — add, change, delete, reorder, kept across reloads, what a tap sends,
// the catalogue, import / export, and the conversion of 4.5.x's saved rows and shortcuts (old data left as it was).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { QuickStore, DEFAULT_PRESETS, EDIT_SET, MAX_ITEMS, catalog, messages, view, normalize, fromV45, sameContent, problem } from '../js/quick.js';
import { setLang } from '../js/i18n.js';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const memoryStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v), del: (k) => m.delete(k) };
};
const labels = (q) => q.items.map((x) => view(x).label);

test('a new phone: the 8 AI shortcuts, saved at once as quick v1', () => {
  setLang('zh');
  const s = memoryStore();
  const q = new QuickStore(s);
  assert.equal(q.migrated, 'new');
  assert.deepEqual(q.items.map((x) => x.preset), DEFAULT_PRESETS);
  assert.deepEqual(labels(q), ['送出', '換行', '停止', '中斷', '繼續', '/指令', '上一則', '游標']);
  assert.ok(q.isDefault());
  assert.equal(JSON.parse(s.get('quick')).version, 1);
  assert.equal(s.get('layout'), null, 'nothing else written');
  assert.equal(s.get('shortcuts'), null);
});

test('what one tap sends: keys (with armed modifiers), text, text then ⏎', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  const by = (p) => q.items.find((x) => x.preset === p);
  assert.deepEqual(messages(by('send')), [{ t: 'key', k: 'enter', mods: [] }]);
  assert.deepEqual(messages(by('newline')), [{ t: 'key', k: 'enter', mods: ['shift'] }]);
  assert.deepEqual(messages(by('stop')), [{ t: 'key', k: 'escape', mods: [] }]);
  assert.deepEqual(messages(by('interrupt')), [{ t: 'key', k: 'c', mods: ['ctrl'] }]);
  assert.deepEqual(messages(by('continue')), [{ t: 'text', s: '繼續' }, { t: 'key', k: 'enter', mods: [] }]);
  assert.deepEqual(messages(by('slash')), [{ t: 'text', s: '/' }]);
  assert.deepEqual(messages(by('previous'), ['cmd']), [{ t: 'key', k: 'up', mods: ['cmd'] }], 'armed ⌘ joins the key');
  assert.equal(messages(by('caret')), null, 'the cursor pad is the page’s own');
  setLang('en');
  assert.deepEqual(messages(by('continue'))[0], { t: 'text', s: 'continue' }, 'an untouched preset follows the language');
  setLang('zh');
});

test('add, change (name, keys ↔ text), delete and put back, reorder — kept across a reload', () => {
  setLang('zh');
  const s = memoryStore();
  const q = new QuickStore(s);
  const a = q.add({ kind: 'keys', key: 'Enter', mods: ['cmd'], label: '送出（Slack）' });
  assert.equal(typeof a, 'object');
  assert.deepEqual([a.key, a.mods, a.label], ['enter', ['cmd'], '送出（Slack）']);
  const b = q.add({ kind: 'text', text: '請用三句話解釋上面的內容', enter: true, label: '解釋這段' });
  assert.deepEqual(messages(b), [{ t: 'text', s: '請用三句話解釋上面的內容' }, { t: 'key', k: 'enter', mods: [] }]);
  assert.equal(view(b).detail, '「請用三句話解釋上面的內容」⏎');
  assert.equal(q.items.length, 10);

  // rename and change the content; a preset becomes Ray's own (no longer follows the language)
  const stop = q.items.find((x) => x.preset === 'stop');
  const r = q.update(stop.id, { kind: 'keys', key: 'c', mods: ['ctrl'], label: '中斷' });
  assert.match(r, /已經在快捷鍵列裡/, 'same keys and the same name as 中斷: refused');
  const r2 = q.update(stop.id, { kind: 'keys', key: 'escape', mods: [], label: '停' });
  assert.equal(r2.label, '停');
  assert.equal(r2.preset, undefined);
  const r3 = q.update(a.id, { kind: 'text', text: 'LGTM', enter: false, label: '' });
  assert.deepEqual(messages(r3), [{ t: 'text', s: 'LGTM' }]);
  assert.equal(view(r3).label, 'LGTM', 'no name: the text is the label');

  // delete, then put back where it was
  const gone = q.remove(b.id);
  assert.equal(gone.index, 9);
  assert.equal(q.items.length, 9);
  assert.ok(q.restore(gone));
  assert.equal(q.items[9].id, b.id);

  // reorder: drag and the one-step move
  const first = q.items[0].id;
  assert.ok(q.moveTo(0, 3));
  assert.equal(q.items[3].id, first);
  assert.ok(q.move(first, -1));
  assert.equal(q.items[2].id, first);
  assert.equal(q.moveTo(0, 99), false);

  // a reload finds the same row, ids and all
  const again = new QuickStore(s);
  assert.equal(again.migrated, null);
  assert.deepEqual(again.items, q.items);
  assert.deepEqual(labels(again), labels(q));
});

test('what cannot be saved: empty text, a key that does not exist, a duplicate, more than the maximum', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  assert.equal(q.add({ kind: 'text', text: '' }), '文字不能是空的');
  assert.equal(q.add({ kind: 'keys', key: 'nope' }), '不認得的鍵（nope）');
  assert.equal(q.add({ kind: 'keys', key: 'a', mods: ['hyper'] }), '修飾鍵只能是 ⌘ ⌥ ⌃ ⇧');
  assert.equal(q.add({ kind: 'keys', key: 'enter' }), '「送出」已經在快捷鍵列裡');
  assert.equal(q.add({ kind: 'cell', cell: 'x:caret' }), '「游標」已經在快捷鍵列裡', 'one cursor pad');
  for (let i = 0; q.items.length < MAX_ITEMS; i++) q.add({ kind: 'text', text: `t${i}` });
  assert.equal(q.add({ kind: 'text', text: 'one more' }), `快捷鍵最多 ${MAX_ITEMS} 個`);
  assert.equal(normalize({ kind: 'text', text: 'x'.repeat(5000) }).text.length, 2000);
  assert.equal(normalize({ kind: 'keys', key: 'a', label: ' '.repeat(3) + 'y'.repeat(40) }).label.length, 24);
});

test('the catalogue: AI shortcuts, 4.5.2’s editing keys and whole key row, one tap for the whole group', () => {
  setLang('zh');
  const groups = catalog();
  const g = Object.fromEntries(groups.map((x) => [x.id, x]));
  assert.deepEqual(groups.slice(0, 3).map((x) => [x.id, x.bulk]), [['ai', true], ['edit', true], ['old', true]]);
  assert.equal(g.ai.items.length, 8);
  assert.deepEqual(g.edit.items.map((x) => view(x).detail), ['⌘C', '⌘V', '⌘X', '⌘Z', '⇧⌘Z', '⌘A', '←', '↑', '↓', '→']);
  assert.deepEqual(g.edit.items.slice(0, 6).map((x) => view(x).label), ['拷貝', '貼上', '剪下', '還原', '重做', '全選']);
  // 4.5.2's default key row and landscape panel: 14 + 12 cells, each once
  assert.equal(g.old.items.length, 26);
  assert.ok(g.old.items.some((x) => x.kind === 'cell' && x.cell === 'x:select'));
  assert.ok(groups.some((x) => x.id === 'row-screenshot'));

  const q = new QuickStore(memoryStore());
  assert.deepEqual(q.addAll(g.edit.items), { added: 9, skipped: 1 }, '↑ is in the AI row already (上一則)');
  assert.deepEqual(q.addAll(g.edit.items), { added: 0, skipped: 10 }, 'a second tap adds nothing twice');
  assert.ok(EDIT_SET.every((x) => q.has(x)));
  const r = q.addAll(g.old.items);
  assert.equal(r.added + r.skipped, 26);
  assert.equal(q.items.length, 8 + 9 + r.added);
  assert.ok(q.items.length <= MAX_ITEMS);
});

test('export and import: to another phone, and 4.x’s shortcut export', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  q.add({ kind: 'text', text: 'hello', enter: true, label: 'Hi' });
  const json = q.exportJSON();
  const other = new QuickStore(memoryStore());
  other.reset();
  const r = other.importJSON(json, 'replace');
  assert.deepEqual(r, { added: 9, skipped: 0, reasons: [] });
  assert.deepEqual(labels(other), labels(q));
  assert.deepEqual(other.items.map((x) => messages(x)), q.items.map((x) => messages(x)));
  // 4.x export: {app, type: 'shortcuts', items: [{label, key, mods}]}
  const old = JSON.stringify({ app: 'sofapad', type: 'shortcuts', version: 1, items: [{ label: '截圖', key: '4', mods: ['ctrl', 'shift', 'cmd'] }, { key: 'nope' }] });
  assert.deepEqual(other.importJSON(old, 'append'), { added: 1, skipped: 1, reasons: ['第 2 個：不認得的鍵（nope）。'] });
  assert.equal(view(other.items.at(-1)).label, '截圖');
  assert.equal(other.importJSON('{').error, '不是正確的 JSON');
  const before = JSON.stringify(other.items);
  assert.ok(other.importJSON('[{"key":"nope"}]', 'replace').error, 'a bare list is not a SofaPad export: refused');
  assert.equal(JSON.stringify(other.items), before);
});

// ---- 4.5.x → 5.0: the conversion. Old keys are read, never written. ----
const LAYOUT_DEFAULT = JSON.stringify({ version: 2,
  input: ['x:caret', 'k:enter'],
  keys: ['x:select', 'k:escape', 'k:tab', 'k:backspace', 'k:left', 'k:up', 'k:down', 'k:right', 'm:cmd', 'm:opt', 'm:ctrl', 'm:shift', 'k:space', 'k:forwarddelete'],
  side: ['c:cmd+c', 'c:cmd+v', 'c:cmd+x', 'c:cmd+z', 'c:shift,cmd+z', 'c:cmd+a', 'c:cmd+tab', 'c:ctrl+up', 'c:ctrl+left', 'c:ctrl+right', 'c:ctrl,shift,cmd+4', 'c:cmd+s'] });
const OWN = JSON.stringify({ version: 1, items: [
  { id: 'aaa111', label: '截圖到剪貼簿', key: '4', mods: ['ctrl', 'shift', 'cmd'] },
  { id: 'bbb222', label: 'Slack 送出', key: 'enter', mods: ['cmd'] }] });

test('4.5.x, rows never changed, two own shortcuts: the AI row, then the own shortcuts; old data as it was', () => {
  setLang('zh');
  const s = memoryStore({ layout: LAYOUT_DEFAULT, shortcuts: OWN, settings: '{"mode":"live"}' });
  const before = new Map(s.m);
  const q = new QuickStore(s);
  assert.equal(q.migrated, 'default');
  assert.deepEqual(labels(q), ['送出', '換行', '停止', '中斷', '繼續', '/指令', '上一則', '游標', '截圖到剪貼簿', 'Slack 送出']);
  assert.deepEqual(messages(q.items[8]), [{ t: 'key', k: '4', mods: ['ctrl', 'shift', 'cmd'] }]);
  for (const [k, v] of before) assert.equal(s.get(k), v, `${k} untouched`);
  assert.deepEqual([...s.m.keys()].sort(), ['layout', 'quick', 'settings', 'shortcuts']);
});

test('4.5.x, rows changed: every cell of the three rows in order, once, then own shortcuts in no row; old data as it was', () => {
  setLang('zh');
  const layout = JSON.stringify({ version: 2,
    input: ['k:enter', 'x:caret'],
    keys: ['k:escape', 'u:aaa111', 'c:cmd+c', 'm:cmd', 'k:left'],
    side: ['c:cmd+v', 'k:escape', 'x:select', 'c:ctrl,shift,cmd+4', 'u:gone99'] });
  const s = memoryStore({ layout, shortcuts: OWN });
  const before = new Map(s.m);
  const q = new QuickStore(s);
  assert.equal(q.migrated, 'kept');
  // same content in the same order: ⏎ cursor esc [own ⌃⇧⌘4] ⌘C ⌘-arm ← ⌘V ⇧select, then the own one in no row (⌘⏎);
  // the repeated esc and the custom one that was deleted (u:gone99) are not there; the unnamed built-in ⌃⇧⌘4 repeats
  // the own named one (a repeat is a same content without a name of its own, or under the same name)
  const what = q.items.map((x) => (x.kind === 'cell' ? x.cell : view(x).detail));
  assert.deepEqual(what, ['⏎', 'x:caret', 'esc', '⌃⇧⌘4', '⌘C', 'm:cmd', '←', '⌘V', 'x:select', '⌘⏎']);
  assert.equal(view(q.items[3]).label, '截圖到剪貼簿', 'own name kept');
  assert.equal(view(q.items[9]).label, 'Slack 送出');
  assert.equal(view(q.items[4]).label, '拷貝');
  for (const [k, v] of before) assert.equal(s.get(k), v, `${k} untouched`);
  // and the new list is kept: a reload does not convert again
  const again = new QuickStore(s);
  assert.equal(again.migrated, null);
  assert.deepEqual(again.items, q.items);
});

test('4.2’s key row (keyrow v1, never converted by 4.3+): kept in order, and keyrow is not rewritten', () => {
  setLang('zh');
  const keyrow = JSON.stringify({ version: 1, items: ['k:tab', 'k:escape', 'm:shift'] });
  const s = memoryStore({ keyrow });
  const q = new QuickStore(s);
  assert.equal(q.migrated, 'kept');
  // 4.3 put ⇧ select in front of an edited 4.2 row and gave it the default text row and landscape panel
  const what = q.items.map((x) => (x.kind === 'cell' ? x.cell : view(x).detail));
  assert.deepEqual(what.slice(0, 6), ['x:caret', '⏎', 'x:select', 'Tab', 'esc', 'm:shift']);
  assert.equal(what.length, 18);
  assert.equal(s.get('keyrow'), keyrow);
  assert.equal(s.get('layout'), null, '4.3’s conversion is not written either');
});

test('a 4.2 key row never changed counts as untouched; a broken quick list is shown as defaults and never overwritten', () => {
  setLang('zh');
  const untouched = JSON.stringify({ version: 1, items: ['k:escape', 'k:tab', 'k:backspace', 'k:enter', 'k:left', 'k:up', 'k:down', 'k:right', 'm:cmd', 'm:opt', 'm:ctrl', 'm:shift', 'k:space', 'k:forwarddelete'] });
  assert.equal(fromV45(memoryStore({ keyrow: untouched })).migrated, 'default');
  const s = memoryStore({ layout: LAYOUT_DEFAULT, quick: '{"version":1,' });
  const q = new QuickStore(s);
  assert.equal(q.damaged, 'damaged');
  assert.ok(q.isDefault());
  assert.equal(s.get('quick'), '{"version":1,', 'the broken value is left as it was');
  // a saved list with junk in it (REVIEW2 item 4): the junk is kept as it was but turned off, the rest works
  const saved2 = JSON.stringify({ version: 1, items: [{ id: 'x1', kind: 'keys', key: 'f5' }, { kind: 'keys', key: '??' }, { kind: 'cell', cell: 'x:caret' }, { kind: 'cell', cell: 'x:caret' }] });
  const s2 = memoryStore({ quick: saved2 });
  const q2 = new QuickStore(s2);
  assert.equal(q2.migrated, null);
  assert.deepEqual(q2.items.filter((x) => x.kind !== 'bad').map((x) => x.kind === 'cell' ? x.cell : x.key), ['f5', 'x:caret']);
  assert.equal(q2.disabled, 2);
  assert.equal(s2.get('quick'), saved2, 'nothing written on start');
});

test('reset and isDefault; sameContent ignores names', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  q.remove(q.items[0].id);
  assert.ok(!q.isDefault());
  q.reset();
  assert.ok(q.isDefault());
  assert.ok(sameContent({ kind: 'keys', key: 'a', mods: ['cmd'], label: 'x' }, { kind: 'keys', key: 'a', mods: ['cmd'] }));
  assert.ok(!sameContent({ kind: 'text', text: 'a', enter: true }, { kind: 'text', text: 'a', enter: false }));
});

test('4.5.x conversion keeps everything, even past 40 cells; same keys under two names are two buttons, the same name once', () => {
  setLang('zh');
  // the default rows with F1–F12 added to the landscape panel (38 cells) and 3 own shortcuts, two of them ⌘K
  const fkeys = Array.from({ length: 12 }, (_, i) => `k:f${i + 1}`);
  const d = JSON.parse(LAYOUT_DEFAULT);
  const layout = JSON.stringify({ ...d, side: [...d.side, ...fkeys] });
  const shortcuts = JSON.stringify({ version: 1, items: [
    { id: 'k1', label: '我的 K', key: 'k', mods: ['cmd'] }, { id: 'k2', label: '另一個 K', key: 'k', mods: ['cmd'] },
    { id: 'k3', label: '我的 K', key: 'k', mods: ['cmd'] }, { id: 'm1', label: '我的', key: 'm', mods: ['ctrl', 'cmd'] }] });
  const s = memoryStore({ layout, shortcuts });
  const q = new QuickStore(s);
  assert.equal(q.migrated, 'kept');
  const names = labels(q);
  assert.equal(names.filter((x) => x === '我的 K').length, 1, 'same keys and the same name: once');
  assert.ok(names.includes('另一個 K'), 'same keys, another name: kept');
  // and either can be renamed (no "already in the row" for a different name)
  const other = q.items.find((x) => view(x).label === '另一個 K');
  assert.equal(typeof q.update(other.id, { kind: 'keys', key: 'k', mods: ['cmd'], label: '第三個 K' }), 'object');
  assert.equal(names[names.length - 1], '我的', 'the last own shortcut is not cut off');
  assert.ok(q.items.length > 40, `${q.items.length} items`);
  assert.equal(s.get('layout'), layout);
  assert.equal(s.get('shortcuts'), shortcuts);
});


// ---- review round 1 (Codex): each of these failed before the fix ----

test('R1-3 a damaged 4.5 layout with "constructor" / "__proto__" in it: no crash, defaults, old data untouched', () => {
  setLang('zh');
  const layout = JSON.stringify({ version: 2, input: ['constructor', 'k:enter'], keys: ['__proto__', 'toString', 'k:escape', 'c:cmd+c'], side: ['hasOwnProperty'] });
  const s = memoryStore({ layout, shortcuts: OWN });
  let q;
  assert.doesNotThrow(() => { q = new QuickStore(s); });
  assert.ok(q.items.length > 0);
  const what = q.items.map((x) => (x.kind === 'cell' ? x.cell : view(x).detail));
  assert.ok(what.includes('⏎') && what.includes('esc') && what.includes('⌘C'), what.join(' '));
  assert.equal(s.get('layout'), layout, 'layout untouched');
  assert.equal(s.get('shortcuts'), OWN, 'shortcuts untouched');
  // anything else that throws while converting: the defaults, said once ('failed'), old data untouched
  const written = new Map();
  const q2 = new QuickStore({ get: (k) => { if (k === 'layout') throw new Error('storage gone'); return null; }, set: (k, v) => written.set(k, v), del() {} });
  assert.deepEqual([...written.keys()], ['quick'], 'only the new row is written');
  assert.equal(q2.migrated, 'failed');
  assert.ok(q2.isDefault());
});

test('R1-5 a text shortcut cannot hold a newline, tab or other control character (form and import)', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  for (const text of ['line1\nline2', 'a\tb', 'a\rb', 'x\u0007']) {
    assert.match(String(q.add({ kind: 'text', text, enter: false })), /換行或 Tab/, JSON.stringify(text));
  }
  assert.equal(typeof q.add({ kind: 'text', text: 'one line', enter: false }), 'object');
  const json = JSON.stringify({ app: 'sofapad', type: 'quick', version: 1, items: [{ kind: 'text', text: 'a\nb', enter: false }] });
  const r = q.importJSON(json, 'append');
  assert.equal(r.added, 0);
  assert.match(r.reasons[0], /換行或 Tab/);
});

test('R1-6 4.5 rows never changed + an own named esc: the own one stays next to 停止 (names kept)', () => {
  setLang('zh');
  const shortcuts = JSON.stringify({ version: 1, items: [{ id: 'e1', label: '我的 Esc', key: 'escape', mods: [] }, { id: 'c1', label: '中斷程式', key: 'c', mods: ['ctrl'] }] });
  const q = new QuickStore(memoryStore({ layout: LAYOUT_DEFAULT, shortcuts }));
  const names = labels(q);
  assert.ok(names.includes('停止') && names.includes('我的 Esc'), names.join(' '));
  assert.ok(names.includes('中斷') && names.includes('中斷程式'), names.join(' '));
  // an unnamed repeat is still one too many; a different name is another button
  assert.match(String(q.add({ kind: 'keys', key: 'escape', mods: [] })), /已經在快捷鍵列裡/);
  assert.equal(typeof q.add({ kind: 'keys', key: 'escape', mods: [], label: '關掉' }), 'object');
});

test('R1-7 import: only SofaPad exports of a known version; booleans, lengths and lone letters checked, nothing cut', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  const n = q.items.length;
  const wrap = (items, extra = {}) => JSON.stringify({ app: 'sofapad', type: 'quick', version: 1, ...extra, items });
  assert.equal(q.importJSON(JSON.stringify({ items: [{ kind: 'text', text: 'x' }] }), 'replace').error, '這不是 SofaPad 匯出的快捷鍵');
  assert.equal(q.importJSON(JSON.stringify({ app: 'other', type: 'quick', version: 1, items: [{ kind: 'text', text: 'x' }] })).error, '這不是 SofaPad 匯出的快捷鍵');
  assert.match(q.importJSON(wrap([{ kind: 'text', text: 'x' }], { version: 2 })).error, /第 2 版/);
  assert.equal(q.items.length, n, 'nothing replaced');
  let r = q.importJSON(wrap([{ kind: 'text', text: 'yes', enter: 'false' }]));
  assert.equal(r.added, 0);
  assert.match(r.reasons[0], /true 或 false/, '"false" (a string) is not false');
  const long = '😀'.repeat(1001);   // 2002 UTF-16 units: refused, not cut in the middle of an emoji
  r = q.importJSON(wrap([{ kind: 'text', text: long, enter: false }]));
  assert.equal(r.added, 0);
  assert.match(r.reasons[0], /文字太長（2002 個字/);
  r = q.importJSON(wrap([{ kind: 'keys', key: '??', mods: [] }, { kind: 'text', text: 'ok', enter: true }]), 'replace');
  assert.ok(r.error, 'replace with one bad entry: refused as a whole');
  assert.equal(q.items.length, n);
  assert.equal(q.add({ kind: 'text', text: 'x'.repeat(2001), enter: false }), '文字太長（2001 個字，最多 2000 個）', 'the form: the same rule');
  assert.equal(q.add({ kind: 'text', text: 'a\tb', enter: false }), q.importJSON(wrap([{ kind: 'text', text: 'a\tb', enter: false }])).reasons[0].replace(/^第 1 個：|。$/g, ''), 'form and import: the same words');
  // a lone letter: never made in the form, but one that exists (4.5.2 saved it) comes back from an export (REVIEW2 item 8)
  assert.match(q.add({ kind: 'keys', key: 'q', mods: [] }), /需要|修飾|⌘/);
  assert.equal(q.importJSON(wrap([{ kind: 'keys', key: 'q', mods: [] }])).added, 1);
});

test('R1-8 pkm.quick damaged or from a newer version: never overwritten; edits refused until「改用這一列」keeps a copy', () => {
  setLang('zh');
  for (const [raw, kind] of [['{"version":1,', 'damaged'], [JSON.stringify({ version: 2, items: [{ kind: 'future' }], extra: 1 }), 'newer']]) {
    const s = memoryStore({ quick: raw, layout: LAYOUT_DEFAULT });
    const q = new QuickStore(s);
    assert.equal(q.damaged, kind);
    assert.ok(q.isDefault(), 'shown with the defaults');
    assert.equal(s.get('quick'), raw, 'not overwritten on start');
    assert.match(String(q.add({ kind: 'text', text: 'x', enter: false })), /改用這一列/);
    assert.ok(!q.moveTo(0, 1));
    assert.equal(s.get('quick'), raw, 'not overwritten by an edit');
    assert.ok(q.adopt());
    assert.equal(s.get('quick.bak'), raw, 'a copy kept');
    assert.equal(JSON.parse(s.get('quick')).version, 1);
    assert.equal(typeof q.add({ kind: 'text', text: 'x', enter: false }), 'object');
  }
});

test('R1-8 a write the phone refuses (storage full): the change is undone and the error says so', () => {
  setLang('zh');
  const s = memoryStore();
  const q = new QuickStore(s);
  const saved = s.get('quick');
  const before = JSON.stringify(q.items);
  s.set = () => false;   // what the page's wrapper says when localStorage throws (quota)
  assert.match(String(q.add({ kind: 'text', text: 'x', enter: false })), /存不起來/);
  assert.equal(JSON.stringify(q.items), before, 'add undone');
  assert.ok(!q.moveTo(0, 2));
  assert.match(q.error, /存不起來/);
  assert.equal(JSON.stringify(q.items), before, 'reorder undone');
  assert.equal(q.remove(q.items[0].id), null);
  assert.equal(JSON.stringify(q.items), before, 'delete undone');
  assert.ok(!q.reset() || q.isDefault());
  assert.equal(s.get('quick'), saved, 'the saved row is what it was: a reload shows what the editor shows');
});

// ---------- REVIEW2 (second code review of the candidate): each of these fails on the page before its fix ----------
const wrap2 = (items, extra = {}) => JSON.stringify({ app: 'sofapad', type: 'quick', version: 1, ...extra, items });

test('R2-4 a saved pkm.quick v1 is checked when read: a bad entry is turned off, never sent, kept as it was', () => {
  setLang('zh');
  const saved = JSON.stringify({ version: 1, items: [
    { id: 'a1', kind: 'text', text: 'a\tb', enter: 'false' },   // a 5.0 candidate could save this
    { id: 'a2', kind: 'text', text: 'ok', enter: true },
    { id: 'a3', kind: 'keys', key: 'q', mods: [] },              // 4.5.2's lone letter: still fine
  ] });
  const s = memoryStore({ quick: saved });
  const q = new QuickStore(s);
  const bad = q.get('a1');
  assert.equal(bad.kind, 'bad');
  assert.equal(messages(bad), null, 'nothing to send: no Tab, no extra Enter');
  assert.match(view(bad).detail, /換行|Tab|控制/);
  assert.equal(q.disabled, 1);
  assert.equal(q.get('a3').kind, 'keys');
  assert.equal(s.get('quick'), saved, 'read only');
  // another change saves the row: the turned-off entry goes back exactly as it was
  assert.ok(typeof q.add({ kind: 'text', text: 'new', enter: false }) === 'object');
  assert.deepEqual(JSON.parse(s.get('quick')).items[0], { id: 'a1', kind: 'text', text: 'a\tb', enter: 'false' });
  // fixed in the form: it works again
  const fixed = q.update('a1', { kind: 'text', text: 'a b', enter: false });
  assert.equal(fixed.kind, 'text');
  assert.equal(problem(fixed, { lone: true }), null);
});

test('R2-6 replace writes once; 改用這一列 stays damaged until the row is really saved', () => {
  setLang('zh');
  const s = memoryStore();
  const q = new QuickStore(s);
  const saved = s.get('quick');
  let writes = 0;
  const set = s.set.bind(s);
  s.set = (k, v) => { writes++; return writes === 2 ? false : set(k, v); };   // the 2nd write of a replace fails
  const r = q.importJSON(wrap2([{ kind: 'text', label: 'A', text: 'a', enter: false }, { kind: 'text', label: 'B', text: 'b', enter: true }]), 'replace');
  assert.equal(writes, 1, 'one write');
  assert.ok(!r.error);
  assert.deepEqual(JSON.parse(s.get('quick')).items.map((x) => x.label), ['A', 'B'], 'what the editor shows is what is saved');
  // adopt: the .bak is written, the row is not → still damaged, the warning stays
  const s2 = memoryStore({ quick: '{"version":1,' });
  const q2 = new QuickStore(s2);
  const set2 = s2.set.bind(s2);
  s2.set = (k, v) => (k === 'quick' ? false : set2(k, v));
  assert.equal(q2.adopt(), false);
  assert.equal(q2.damaged, 'damaged');
  assert.equal(s2.get('quick'), '{"version":1,');
  void saved;
});

test('R2-7 import checks type, room and one pad before writing, with a reason for each entry', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  const n = q.items.length;
  // 4.x list with a string in it: a reason, no exception
  let r = q.importJSON(JSON.stringify({ app: 'sofapad', type: 'shortcuts', version: 1, items: ['⌘K', { label: 'K', key: 'k', mods: ['cmd'] }] }));
  assert.equal(r.added, 1);
  assert.match(r.reasons[0], /^第 1 個/);
  // enter: null is not true / false
  r = q.importJSON(wrap2([{ kind: 'text', text: 'x', enter: null }]));
  assert.equal(r.added, 0);
  assert.match(r.reasons[0], /true 或 false/);
  // 151 good entries for replace: refused with the reason, the row stays
  const many = Array.from({ length: MAX_ITEMS + 1 }, (_, i) => ({ kind: 'text', label: `T${i}`, text: `t${i}`, enter: false }));
  r = q.importJSON(wrap2(many), 'replace');
  assert.ok(r.error);
  assert.match(r.reasons.at(-1), new RegExp(`最多 ${MAX_ITEMS}`));
  assert.equal(q.items.length, n + 1);
  // a second cursor pad under another name: refused now (a reload would have dropped it)
  r = q.importJSON(wrap2([{ kind: 'cell', label: '我的游標', cell: 'x:caret' }]));
  assert.equal(r.added, 0);
  assert.match(r.reasons[0], /只能有一個/);
  assert.match(String(q.add({ kind: 'cell', cell: 'x:caret', label: '另一個' })), /只能有一個/);
});

test('R2-8 a lone letter that is there can be renamed and goes out and back in an export; an empty row too', () => {
  setLang('zh');
  const s = memoryStore({ quick: JSON.stringify({ version: 1, items: [{ id: 'l1', kind: 'keys', key: 'q', mods: [] }] }) });
  const q = new QuickStore(s);
  const renamed = q.update('l1', { kind: 'keys', key: 'q', mods: [], label: '小 q' });
  assert.equal(renamed.label, '小 q', 'rename only');
  assert.match(String(q.update('l1', { kind: 'keys', key: 'w', mods: [] })), /需要|修飾|⌘/, 'changing it to another lone letter: no');
  const out = q.exportJSON();
  const q2 = new QuickStore(memoryStore());
  assert.equal(q2.importJSON(out, 'replace').added, 1);
  assert.equal(q2.items[0].key, 'q');
  // delete everything, export, import that over a full row
  q2.remove(q2.items[0].id);
  const empty = q2.exportJSON();
  const q3 = new QuickStore(memoryStore());
  const r = q3.importJSON(empty, 'replace');
  assert.ok(!r.error, r.error);
  assert.equal(q3.items.length, 0);
});

test('R2-9 a built-in deleted and added back alone from the list (its text from the dictionary)', () => {
  setLang('zh');
  const q = new QuickStore(memoryStore());
  const cont = q.items.find((x) => x.preset === 'continue');
  q.remove(cont.id);
  const tpl = catalog().flatMap((g) => g.items).find((x) => x.preset === 'continue');
  const r = q.add(tpl);
  assert.equal(typeof r, 'object', String(r));
  setLang('en');
  assert.equal(messages(r)[0].s, 'continue');
  setLang('zh');
});

// ---------------- review 3 ----------------
test('R3-4 fields of the wrong type (a parsed object with its own toString) never throw', () => {
  setLang('zh');
  const evil = { toString: 0 };
  // before: String(raw.kind) threw "Cannot convert object to primitive value" — reading the row stopped the page
  for (const raw of [{ kind: evil }, { kind: 'keys', key: evil }, { kind: 'text', text: evil }, { preset: evil }, { kind: 'cell', cell: evil }]) {
    assert.equal(typeof problem(raw), 'string');
  }
  const saved = JSON.stringify({ version: 1, items: [{ id: 'a', kind: evil, label: 'x' }, { id: 'b', kind: 'keys', key: evil }, { id: 'c', kind: 'text', text: 'ok' }] });
  const store = memoryStore({ quick: saved });
  const q = new QuickStore(store);
  assert.deepEqual(q.items.map((x) => x.kind), ['bad', 'bad', 'text']);
  for (const x of q.items) assert.equal(typeof view(x).detail, 'string');
  assert.equal(store.get('quick'), saved);
  const r = q.importJSON(JSON.stringify({ app: 'sofapad', type: 'quick', version: evil, items: [] }));
  assert.match(r.error, /\{…\}/);
  const r2 = q.importJSON(JSON.stringify({ app: 'sofapad', type: 'quick', version: 1, items: [{ kind: evil }, { kind: 'keys', key: evil, mods: ['cmd'] }] }));
  assert.equal(r2.added, 0);
  assert.equal(r2.reasons.length, 2);
});

test('R3-8 a built-in only as what it is: a key built-in on a text item is refused, and never sends its dictionary key', () => {
  setLang('zh');
  // before: {kind:'text', preset:'send', enter:true} passed, and a tap sent the text "qp.send.text" then Enter
  const raw = { id: 'x', kind: 'text', preset: 'send', enter: true };
  assert.equal(typeof problem(raw), 'string');
  const store = memoryStore({ quick: JSON.stringify({ version: 1, items: [raw] }) });
  const q = new QuickStore(store);
  assert.equal(q.items[0].kind, 'bad');
  assert.equal(messages(q.items[0]), null);
  assert.equal(typeof problem({ kind: 'text', preset: 'toString' }), 'string', 'not a built-in at all');
  assert.equal(problem({ kind: 'text', preset: 'continue' }), null, 'a text built-in, its text from the dictionary');
});

test('R3-9 a text the Mac cannot read (a lone surrogate) is refused, in the form, the saved row and an import', () => {
  setLang('zh');
  const lone = 'ab\uD800c';
  assert.equal(typeof problem({ kind: 'text', text: lone }), 'string');
  assert.equal(typeof problem({ kind: 'keys', key: 'k', mods: ['cmd'], label: '\uDC00' }), 'string');
  assert.equal(problem({ kind: 'text', text: 'ok 😀' }), null, 'a whole pair is fine');
  const q = new QuickStore(memoryStore());
  const r = q.importJSON(JSON.stringify({ app: 'sofapad', type: 'quick', version: 1, items: [{ kind: 'text', text: lone }] }));
  assert.equal(r.added, 0);
  assert.equal(r.reasons.length, 1);
});

test('R3-10a fixing a turned-off entry when the row already has 150 working ones: refused (it would be off again)', () => {
  setLang('zh');
  const items = Array.from({ length: MAX_ITEMS }, (_, i) => ({ id: `t${i}`, kind: 'text', text: `t${i}`, enter: false }));
  items.push({ id: 'bad1', kind: 'text', text: 'a\tb', enter: false });
  const store = memoryStore({ quick: JSON.stringify({ version: 1, items }) });
  const q = new QuickStore(store);
  assert.equal(q.items.find((x) => x.id === 'bad1').kind, 'bad');
  const r = q.update('bad1', { kind: 'text', text: 'ab', enter: false });
  assert.equal(typeof r, 'string', 'before: "saved", and off again at the next start');
  assert.equal(new QuickStore(store).items.find((x) => x.id === 'bad1').kind, 'bad');
});

test('R3-10b an own Esc named "Stop" next to the built-in 停止: exported in English, it replaces back as both', () => {
  setLang('zh');
  const store = memoryStore();
  const q = new QuickStore(store);
  const mine = q.add({ kind: 'keys', key: 'escape', mods: [], label: 'Stop' });
  assert.equal(typeof mine, 'object', String(mine));
  setLang('en');
  const json = q.exportJSON();
  const r = q.importJSON(json, 'replace');
  assert.equal(r.error, undefined, JSON.stringify(r));
  assert.equal(r.added, DEFAULT_PRESETS.length + 1);
  const escs = q.items.filter((x) => x.kind === 'keys' && x.key === 'escape');
  assert.equal(escs.length, 2);
  assert.ok(escs.some((x) => x.preset === 'stop' && !x.label) && escs.some((x) => x.label === 'Stop'));
  // the built-ins come back as built-ins: named in the phone's language
  setLang('zh');
  assert.equal(view(escs.find((x) => x.preset)).label, '停止');
  assert.ok(q.isDefault() === false);
  setLang('zh');
});
