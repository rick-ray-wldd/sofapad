// The shortcut row (SOFA-14, 5.0). No DOM here. One list of Ray's own one-tap buttons, shown under the pad (portrait),
// right above the phone keyboard while typing, and as the landscape column's grid. It replaces 4.5's three edited rows
// (js/keyrow.js: text row, key row, landscape panel), the ⌘ shortcut panel and the custom shortcuts (js/shortcuts.js):
// those stay as the catalogue to add from, and as the old saved data this list is made from once.
//
// An item is one of:
//   { id, kind: 'keys', key, mods[], label? }      a key with modifiers (⏎, ⇧⏎, esc, ⌃C, ⌘C…), sent as one acked `key`
//   { id, kind: 'text', text, enter, label? }      a piece of text, sent as one acked `text`; enter: then ⏎ (a `key`)
//   { id, kind: 'cell', cell }                      4.5's cells that do more than a key: the cursor pad (x:caret), its
//                                                   ⇧ select switch (x:select), a modifier armed for the next key (m:cmd…)
// `preset` (optional) names the built-in it came from; a preset item without its own label (or text) reads it from the
// dictionaries, so the default row follows a change of language until Ray edits it.
// Kept on the phone, in localStorage `pkm.quick` (version 1). 4.5's `pkm.layout`, `pkm.shortcuts` and `pkm.keyrow`
// are read, never written, so going back to 4.5.2 finds them as they were.
import { t } from './i18n.js';
import { ALL_KEYS, MODIFIERS, BUILTIN_GROUPS, comboLabel, ShortcutStore } from './shortcuts.js';
import { describe as describeCell, catalog as rowCatalog, LayoutStore, ROWS, REPEAT_KEYS, DEFAULTS as ROW_DEFAULTS } from './keyrow.js';

// room for everything 4.5 could hold (6 + 40 + 40 cells and 60 own shortcuts = 146): the conversion never drops one
export const MAX_ITEMS = 150;
export const MAX_LABEL = 24;
export const MAX_TEXT = 2000;
const MOD_IDS = MODIFIERS.map((m) => m.id);
const CELLS = new Set(['x:caret', 'x:select', ...MOD_IDS.map((m) => `m:${m}`)]);
/** Cells that exist once in the row (one cursor pad element, one select switch). */
export const SINGLE_CELLS = new Set(['x:caret', 'x:select']);

const K = (key, mods = []) => ({ kind: 'keys', key, mods });

/** The built-ins (label from `qp.<preset>`; a text preset's text from `qp.<preset>.text`). */
export const PRESETS = {
  send: K('enter'),
  newline: K('enter', ['shift']),
  stop: K('escape'),
  interrupt: K('c', ['ctrl']),
  continue: { kind: 'text', enter: true },
  slash: { kind: 'text', text: '/', enter: false },
  previous: K('up'),
  caret: { kind: 'cell', cell: 'x:caret' },
};
/** The row on a phone that starts with 5.0, or that never changed 4.5's rows. */
export const DEFAULT_PRESETS = ['send', 'newline', 'stop', 'interrupt', 'continue', 'slash', 'previous', 'caret'];

/** 4.5.2's editing keys, for「一鍵加回」: copy, paste, cut, undo, redo, select all and the arrows. */
export const EDIT_SET = [K('c', ['cmd']), K('v', ['cmd']), K('x', ['cmd']), K('z', ['cmd']), K('z', ['shift', 'cmd']), K('a', ['cmd']),
  K('left'), K('up'), K('down'), K('right')];

function newId() {
  const b = new Uint8Array(6);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** A 4.5 row id (js/keyrow.js) as an item; `customItems` are 4.5's own shortcuts (u:<id>). null when it means nothing. */
export function fromCellId(id, customItems = []) {
  const d = describeCell(id, customItems);
  if (!d) return null;
  if (d.kind === 'caret' || d.kind === 'select' || d.kind === 'mod') return { kind: 'cell', cell: id };
  if (d.kind === 'custom') return { kind: 'keys', key: d.k, mods: d.mods.slice(), label: d.name };
  return { kind: 'keys', key: d.k, mods: d.mods.slice() };
}

/** Checks and cleans one item; null when it cannot be used. Unknown fields are dropped. */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  if (typeof raw.preset === 'string' && PRESETS[raw.preset]) out.preset = raw.preset;
  const p = out.preset ? PRESETS[out.preset] : {};
  const kind = raw.kind || p.kind || (raw.key ? 'keys' : null);
  if (typeof raw.label === 'string' && raw.label.trim()) out.label = raw.label.trim().slice(0, MAX_LABEL);
  if (kind === 'keys') {
    const key = typeof raw.key === 'string' ? raw.key.toLowerCase() : p.key;
    if (!ALL_KEYS.includes(key)) return null;
    const list = raw.mods != null ? raw.mods : p.mods || [];
    if (!Array.isArray(list) || list.some((m) => !MOD_IDS.includes(m))) return null;
    return { kind, key, mods: MOD_IDS.filter((m) => list.includes(m)), ...out };
  }
  if (kind === 'text') {
    const own = typeof raw.text === 'string' ? raw.text : null;
    if (own != null) out.text = own.slice(0, MAX_TEXT);
    else if (p.text != null) out.text = p.text;
    else if (!out.preset) return null;
    if (out.text === '') return null;
    const enter = raw.enter != null ? !!raw.enter : !!p.enter;
    return { kind, enter, ...out };
  }
  if (kind === 'cell') {
    const cell = typeof raw.cell === 'string' ? raw.cell : p.cell;
    if (!CELLS.has(cell)) return null;
    return { kind, cell, ...out };
  }
  return null;
}

/** The text a text item types (its own, or the preset's in the current language). */
export function textOf(it) {
  if (it.kind !== 'text') return '';
  if (typeof it.text === 'string') return it.text;
  return it.preset ? t(`qp.${it.preset}.text`) : '';
}

/** What one tap sends, as protocol messages without id / sent / at (null for cells, which the page handles). */
export function messages(it, armed = []) {
  if (it.kind === 'keys') return [{ t: 'key', k: it.key, mods: MOD_IDS.filter((m) => it.mods.includes(m) || armed.includes(m)) }];
  if (it.kind === 'text') {
    const s = textOf(it);
    const out = s ? [{ t: 'text', s }] : [];
    if (it.enter) out.push({ t: 'key', k: 'enter', mods: [] });
    return out;
  }
  return null;
}

/** Same content: the same keys, the same text and ⏎, or the same cell (labels do not matter). */
export function sameContent(a, b) {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'keys') return a.key === b.key && a.mods.join() === b.mods.join();
  if (a.kind === 'text') return textOf(a) === textOf(b) && !!a.enter === !!b.enter;
  return a.cell === b.cell;
}

const builtinName = (key, mods) => {
  const s = BUILTIN_GROUPS.flatMap((g) => g.items).find((x) => x.key === key && x.mods.join() === MOD_IDS.filter((m) => mods.includes(m)).join());
  return s ? s.label : null;
};

/**
 * How an item is shown. label: the button's word; detail: what it does (⌃C, "text" ⏎); tag: its kind, for the editor.
 * repeat: the key repeats while held (arrows, ⌫), as on 4.5's key row.
 */
export function view(it) {
  if (it.kind === 'keys') {
    const combo = comboLabel({ key: it.key, mods: it.mods });
    const cellName = !it.mods.length ? describeCell(`k:${it.key}`)?.name : null;
    const label = it.label || (it.preset ? t(`qp.${it.preset}`) : builtinName(it.key, it.mods) || (it.mods.length ? combo : describeCell(`k:${it.key}`)?.label || combo));
    return { kind: 'keys', label, detail: combo, name: cellName || builtinName(it.key, it.mods) || combo, tag: t('quick.kind.keys'),
      repeat: !it.mods.length && REPEAT_KEYS.has(it.key) };
  }
  if (it.kind === 'text') {
    const text = textOf(it);
    const short = text.length > 40 ? text.slice(0, 40) + '…' : text;
    const label = it.label || (it.preset ? t(`qp.${it.preset}`) : text.length > 12 ? text.slice(0, 12) + '…' : text);
    return { kind: 'text', label, detail: t(it.enter ? 'quick.detail.textEnter' : 'quick.detail.text', { text: short.replace(/\n/g, '⏎') }),
      name: label, tag: t(it.enter ? 'quick.kind.textEnter' : 'quick.kind.text'), repeat: false };
  }
  const d = describeCell(it.cell);
  const label = it.label || (it.preset ? t(`qp.${it.preset}`) : d.label);
  return { kind: d.kind, label, detail: d.label, name: d.name, tag: t('quick.kind.cell'), repeat: false };
}

/**
 * The catalogue to add from, in the editor: the AI built-ins, 4.5.2's editing keys and 4.5.2's whole default key row,
 * then everything 4.5 could put on a row (keys, arrows, modifiers, cursor pad, the built-in shortcuts, F-keys).
 * `bulk`: the group has an「全部加入」button.
 */
export function catalog() {
  const tpl = (raw) => normalize(raw);
  const groups = [
    { id: 'ai', label: t('qcat.ai'), bulk: true, items: DEFAULT_PRESETS.map((preset) => tpl({ preset })) },
    { id: 'edit', label: t('qcat.edit'), bulk: true, items: EDIT_SET.map(tpl) },
    { id: 'old', label: t('qcat.old'), bulk: true, items: dedupe([...ROW_DEFAULTS.keys, ...ROW_DEFAULTS.side].map((id) => fromCellId(id)).filter(Boolean)) },
  ];
  for (const g of rowCatalog([])) {
    if (g.id === 'mine') continue;
    groups.push({ id: `row-${g.id}`, label: g.label, bulk: false, items: g.items.map((x) => fromCellId(x.id)).filter(Boolean) });
  }
  return groups;
}

function dedupe(list) {
  const out = [];
  for (const it of list) if (!out.some((x) => sameContent(x, it))) out.push(it);
  return out;
}

const copyDefaults = () => DEFAULT_PRESETS.map((preset) => ({ id: newId(), ...normalize({ preset }) }));
const readOnly = (store) => ({ get: (k) => store.get(k), set() {}, del() {} });

/**
 * 4.5.x's saved rows and shortcuts as one list, without writing anything (`store` is read through a read-only view,
 * so 4.2's `keyrow` is not converted on disk either).
 * - rows never changed (or nothing saved): the 5.0 default row, then 4.5's own shortcuts (they were in the ⌘ panel)
 * - rows changed: every cell of the text row, the key row and the landscape panel, in that order, each once, then the
 *   own shortcuts that were in no row. The AI built-ins are in the catalogue, one tap away.
 * @returns {{items, migrated: 'new'|'default'|'kept'}}
 */
export function fromV45(store) {
  const ro = readOnly(store);
  const custom = new ShortcutStore(ro);
  const hadRows = store.get('layout') != null || store.get('keyrow') != null;
  const layout = new LayoutStore(ro, () => custom.items);
  // once each: 4.5 let two own shortcuts have the same keys; 5.0 keeps the first (its name)
  const ownAsItems = (skip = []) => dedupe(custom.items
    .map((s) => ({ kind: 'keys', key: s.key, mods: s.mods.slice(), label: s.label })))
    .filter((s) => !skip.some((x) => sameContent(x, s)));
  if (!hadRows || layout.isDefault()) {
    const items = copyDefaults();
    for (const s of ownAsItems(items)) items.push({ id: newId(), ...normalize(s) });
    return { items: items.slice(0, MAX_ITEMS), migrated: hadRows || custom.items.length ? 'default' : 'new' };
  }
  const list = dedupe(ROWS.flatMap((r) => layout.ids(r)).map((id) => fromCellId(id, custom.items)).filter(Boolean));
  for (const s of ownAsItems(list)) list.push(s);
  return { items: list.slice(0, MAX_ITEMS).map((x) => ({ id: newId(), ...normalize(x) })), migrated: 'kept' };
}

/** The row, kept on the phone (`store` is the page's localStorage wrapper, keys without the `pkm.` prefix). */
export class QuickStore {
  constructor(store, key = 'quick') {
    this.store = store;
    this.key = key;
    this.load();
  }

  load() {
    let data = null;
    try { data = JSON.parse(this.store.get(this.key) || 'null'); } catch { data = null; }
    this.migrated = null;
    if (data && data.version === 1 && Array.isArray(data.items)) {
      this.items = this.clean(data.items);
      return;
    }
    const r = fromV45(this.store);
    this.items = r.items;
    this.migrated = r.migrated;
    this.save();
  }

  /** Valid items only, each id once, one cursor pad and one select switch at most. */
  clean(list) {
    const seen = new Set();
    const cells = new Set();
    const out = [];
    for (const x of list) {
      const s = normalize(x);
      if (!s) continue;
      if (s.kind === 'cell' && SINGLE_CELLS.has(s.cell)) { if (cells.has(s.cell)) continue; cells.add(s.cell); }
      let id = x && typeof x.id === 'string' && /^[\w-]{1,32}$/.test(x.id) ? x.id : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      out.push({ id, ...s });
    }
    return out.slice(0, MAX_ITEMS);
  }

  save() {
    this.store.set(this.key, JSON.stringify({ version: 1, items: this.items }));
  }

  get(id) { return this.items.find((x) => x.id === id) || null; }

  has(raw) {
    const s = normalize(raw);
    return !!s && this.items.some((x) => sameContent(x, s));
  }

  /** @returns the new item, or why not (a sentence) */
  add(raw, at = this.items.length) {
    const s = normalize(raw);
    if (!s) return t(raw && raw.kind === 'text' ? 'quick.err.text' : 'quick.err.keys');
    if (this.items.length >= MAX_ITEMS) return t('quick.err.full', { n: MAX_ITEMS });
    const dup = this.items.find((x) => sameContent(x, s));
    if (dup) return t('quick.err.there', { label: view(dup).label });
    const item = { id: newId(), ...s };
    this.items.splice(Math.max(0, Math.min(at, this.items.length)), 0, item);
    this.save();
    return item;
  }

  /** Several at once (a catalogue group): the ones already there are skipped. */
  addAll(list) {
    let added = 0;
    let skipped = 0;
    for (const raw of list) {
      const s = normalize(raw);
      if (!s || this.items.length >= MAX_ITEMS || this.items.some((x) => sameContent(x, s))) { skipped++; continue; }
      this.items.push({ id: newId(), ...s });
      added++;
    }
    if (added) this.save();
    return { added, skipped };
  }

  /** Changes an item (name, kind, keys or text); a preset item edited becomes Ray's own. */
  update(id, raw) {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return t('quick.err.missing');
    const s = normalize(raw);
    if (!s) return t(raw && raw.kind === 'text' ? 'quick.err.text' : 'quick.err.keys');
    const dup = this.items.find((x, j) => j !== i && sameContent(x, s));
    if (dup) return t('quick.err.there', { label: view(dup).label });
    this.items[i] = { id, ...s };
    this.save();
    return this.items[i];
  }

  /** @returns the removed item and where it was (for「復原」), or null */
  remove(id) {
    const index = this.items.findIndex((x) => x.id === id);
    if (index < 0) return null;
    const [item] = this.items.splice(index, 1);
    this.save();
    return { item, index };
  }

  /** Puts a removed item back where it was. */
  restore({ item, index }) {
    if (this.items.length >= MAX_ITEMS || this.items.some((x) => x.id === item.id || sameContent(x, item))) return false;
    this.items.splice(Math.min(index, this.items.length), 0, item);
    this.save();
    return true;
  }

  moveTo(from, to) {
    const n = this.items.length;
    if (from < 0 || from >= n || to < 0 || to >= n || from === to) return false;
    const [it] = this.items.splice(from, 1);
    this.items.splice(to, 0, it);
    this.save();
    return true;
  }

  move(id, delta) {
    const i = this.items.findIndex((x) => x.id === id);
    return i >= 0 && this.moveTo(i, i + delta);
  }

  reset() {
    this.items = copyDefaults();
    this.save();
  }

  isDefault() {
    return this.items.length === DEFAULT_PRESETS.length
      && this.items.every((x, i) => x.preset === DEFAULT_PRESETS[i] && !x.label
        && (x.kind !== 'text' || x.text == null || x.text === PRESETS[x.preset].text));
  }

  /** JSON for another phone: labels and texts written out (in the current language for untouched presets). */
  exportJSON() {
    return JSON.stringify({
      app: 'sofapad', type: 'quick', version: 1,
      items: this.items.map((x) => {
        const v = view(x);
        if (x.kind === 'keys') return { kind: 'keys', label: v.label, key: x.key, mods: x.mods };
        if (x.kind === 'text') return { kind: 'text', label: v.label, text: textOf(x), enter: x.enter };
        return { kind: 'cell', label: v.label, cell: x.cell };
      }),
    }, null, 1);
  }

  /**
   * Imports our export, a bare array, or 4.x's shortcut export ({label, key, mods}). 'append' skips what is already
   * there; 'replace' replaces the whole row. Invalid entries are skipped and counted.
   * @returns {{added:number, skipped:number, error?:string}}
   */
  importJSON(text, mode = 'append') {
    let data;
    try { data = JSON.parse(text); } catch { return { added: 0, skipped: 0, error: t('sc.err.json') }; }
    const list = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : null;
    if (!list) return { added: 0, skipped: 0, error: t('sc.err.items') };
    const keep = this.items;
    if (mode === 'replace') this.items = [];
    const r = this.addAll(list.map((x) => (x && typeof x === 'object' ? { ...x, preset: undefined } : x)));
    if (mode === 'replace' && r.added === 0) { this.items = keep; return { ...r, error: t('sc.err.items') }; }
    this.items = this.clean(this.items);
    this.save();
    return r;
  }
}
