// SOFA-14 (5.0): the shortcut row (js/quick.js) — add, change, delete, reorder, kept across reloads, what a tap sends,
// the catalogue, import / export, and the conversion of 4.5.x's saved rows and shortcuts (old data left as it was).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { QuickStore, DEFAULT_PRESETS, EDIT_SET, MAX_ITEMS, catalog, messages, view, normalize, fromV45, sameContent } from '../js/quick.js';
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
  const r = q.update(stop.id, { kind: 'keys', key: 'c', mods: ['ctrl'], label: '停' });
  assert.match(r, /已經在快捷鍵列裡/, 'same keys as 中斷: refused');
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
  assert.equal(q.add({ kind: 'keys', key: 'nope' }), '這個按鍵組合不能用');
  assert.equal(q.add({ kind: 'keys', key: 'a', mods: ['hyper'] }), '這個按鍵組合不能用');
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
  assert.deepEqual(r, { added: 9, skipped: 0 });
  assert.deepEqual(labels(other), labels(q));
  assert.deepEqual(other.items.map((x) => messages(x)), q.items.map((x) => messages(x)));
  // 4.x export: {app, type: 'shortcuts', items: [{label, key, mods}]}
  const old = JSON.stringify({ app: 'sofapad', type: 'shortcuts', version: 1, items: [{ label: '截圖', key: '4', mods: ['ctrl', 'shift', 'cmd'] }, { key: 'nope' }] });
  assert.deepEqual(other.importJSON(old, 'append'), { added: 1, skipped: 1 });
  assert.equal(view(other.items.at(-1)).label, '截圖');
  assert.equal(other.importJSON('{').error, '不是正確的 JSON');
  const before = JSON.stringify(other.items);
  assert.ok(other.importJSON('[{"key":"nope"}]', 'replace').error, 'a replace that brings nothing keeps the row');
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
  // the repeated esc and the custom one that was deleted (u:gone99) are not there; ⌃⇧⌘4 is the own one already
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

test('a 4.2 key row never changed counts as untouched; a broken quick list is made again from the old data', () => {
  setLang('zh');
  const untouched = JSON.stringify({ version: 1, items: ['k:escape', 'k:tab', 'k:backspace', 'k:enter', 'k:left', 'k:up', 'k:down', 'k:right', 'm:cmd', 'm:opt', 'm:ctrl', 'm:shift', 'k:space', 'k:forwarddelete'] });
  assert.equal(fromV45(memoryStore({ keyrow: untouched })).migrated, 'default');
  const s = memoryStore({ layout: LAYOUT_DEFAULT, quick: '{"version":1,' });
  const q = new QuickStore(s);
  assert.equal(q.migrated, 'default');
  assert.ok(q.isDefault());
  // a saved list with junk in it: the junk is dropped, the rest stays
  const s2 = memoryStore({ quick: JSON.stringify({ version: 1, items: [{ id: 'x1', kind: 'keys', key: 'f5' }, { kind: 'keys', key: '??' }, { kind: 'cell', cell: 'x:caret' }, { kind: 'cell', cell: 'x:caret' }] }) });
  const q2 = new QuickStore(s2);
  assert.equal(q2.migrated, null);
  assert.deepEqual(q2.items.map((x) => x.kind === 'cell' ? x.cell : x.key), ['f5', 'x:caret']);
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

test('4.5.x conversion keeps everything, even past 40 cells, and own shortcuts with the same keys once', () => {
  setLang('zh');
  // the default rows with F1–F12 added to the landscape panel (38 cells) and 3 own shortcuts, two of them ⌘K
  const fkeys = Array.from({ length: 12 }, (_, i) => `k:f${i + 1}`);
  const d = JSON.parse(LAYOUT_DEFAULT);
  const layout = JSON.stringify({ ...d, side: [...d.side, ...fkeys] });
  const shortcuts = JSON.stringify({ version: 1, items: [
    { id: 'k1', label: '我的 K', key: 'k', mods: ['cmd'] }, { id: 'k2', label: '另一個 K', key: 'k', mods: ['cmd'] },
    { id: 'm1', label: '我的', key: 'm', mods: ['ctrl', 'cmd'] }] });
  const s = memoryStore({ layout, shortcuts });
  const q = new QuickStore(s);
  assert.equal(q.migrated, 'kept');
  const names = labels(q);
  assert.equal(names.filter((x) => x === '我的 K').length, 1, 'same keys once, the first name');
  assert.ok(!names.includes('另一個 K'));
  assert.equal(names[names.length - 1], '我的', 'the last own shortcut is not cut off');
  assert.ok(q.items.length > 40, `${q.items.length} items`);
  assert.equal(s.get('layout'), layout);
  assert.equal(s.get('shortcuts'), shortcuts);
});
