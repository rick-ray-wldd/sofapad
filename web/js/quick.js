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
  if (!Array.isArray(d.mods) || typeof d.k !== 'string') return null;
  if (d.kind === 'custom') return { kind: 'keys', key: d.k, mods: d.mods.slice(), label: d.name };
  return { kind: 'keys', key: d.k, mods: d.mods.slice() };
}

/**
 * A value from a saved row or an import, shown in a reason. Never String(x) on an object: a parsed JSON object may
 * carry its own `toString` (`{"kind":{"toString":0}}`), which would throw and stop the page from starting.
 */
export function shown(v) {
  if (typeof v === 'string') return v.length > 24 ? v.slice(0, 24) + '…' : v;
  if (typeof v === 'number' || typeof v === 'boolean' || v == null) return String(v);
  return Array.isArray(v) ? '[…]' : '{…}';
}

/** A built-in named by `raw.preset`, only when it is one (own property) and of the same kind as the item. */
export function presetOf(raw) {
  if (!raw || typeof raw.preset !== 'string' || !own(PRESETS, raw.preset)) return null;
  const p = PRESETS[raw.preset];
  return raw.kind == null || raw.kind === p.kind ? p : null;
}

/**
 * A text (or name) the Mac cannot read: half of a UTF-16 surrogate pair on its own. Scanned code unit by code unit:
 * a regular expression with lookbehind would stop this file from loading on Safari before 16.4 (review 4).
 */
export function hasLoneSurrogate(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (d >= 0xdc00 && d <= 0xdfff) { i++; continue; }
      return true;
    }
    if (c >= 0xdc00 && c <= 0xdfff) return true;
  }
  return false;
}
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);   // Object.hasOwn needs Safari 15.4

/** Control characters (newline, tab…): the Mac's typing mode turns \n and \t into real Return / Tab presses. */
const CONTROL = /[\u0000-\u001f\u007f]/;
/** A key that types a character: on its own it would type into the Mac, so it needs a modifier (as the form says). */
export const needsModifier = (key, mods) => mods.length === 0 && /^[a-z0-9]$/.test(key);

/**
 * The strict check for every item: what Ray adds, changes or imports, what is saved on the phone (read back at every
 * start) and what a tap is about to send. The reason when it cannot be used, else null. Nothing is cut short or
 * guessed: a text over MAX_TEXT, a name over MAX_LABEL, `enter` that is not true / false (null and "false" too), a
 * newline or tab in a text, a lone letter without a modifier are refused with a reason. A built-in's text comes from
 * the dictionary (in the current language) and is checked as such.
 * `lone`: a lone letter is accepted — one that is already there (4.5.2 could save one; it keeps working, can be
 * renamed and goes out and back in an export), never one made by hand in the form.
 */
export function problem(raw, { lone = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return t('quick.bad.item');
  // every field's type first: nothing below turns an object into a string
  if (raw.kind != null && typeof raw.kind !== 'string') return t('quick.bad.kind', { kind: shown(raw.kind) });
  if (raw.preset != null && typeof raw.preset !== 'string') return t('quick.bad.preset', { preset: shown(raw.preset) });
  if (raw.label != null && typeof raw.label !== 'string') return t('quick.bad.label');
  if (typeof raw.label === 'string' && raw.label.trim().length > MAX_LABEL) return t('quick.bad.labelLong', { n: MAX_LABEL });
  if (typeof raw.label === 'string' && hasLoneSurrogate(raw.label)) return t('quick.bad.surrogate');
  // a built-in is used only as what it is: a key built-in on a text item (or a name that is none) is refused
  if (typeof raw.preset === 'string' && !presetOf(raw)) return t('quick.bad.preset', { preset: shown(raw.preset) });
  const p = presetOf(raw);
  const kind = raw.kind || (p && p.kind) || (raw.key != null ? 'keys' : null);
  if (kind === 'keys') {
    const key = raw.key != null ? raw.key : p && p.key;
    const mods = raw.mods != null ? raw.mods : (p && p.mods) || [];
    if (typeof key !== 'string' || !ALL_KEYS.includes(key.toLowerCase())) return t('quick.bad.key', { key: shown(key) });
    if (!Array.isArray(mods) || mods.some((m) => !MOD_IDS.includes(m))) return t('quick.bad.mods');
    if (!lone && needsModifier(key.toLowerCase(), mods)) return t('ed.needMod');
    return null;
  }
  if (kind === 'text') {
    const text = raw.text != null ? raw.text : p ? (p.text != null ? p.text : t(`qp.${raw.preset}.text`)) : undefined;
    if (typeof text !== 'string' || text === '') return t('quick.err.text');
    if (text.length > MAX_TEXT) return t('quick.bad.textLong', { len: text.length, n: MAX_TEXT });
    if (CONTROL.test(text)) return t('quick.bad.control');
    if (hasLoneSurrogate(text)) return t('quick.bad.surrogate');
    if ('enter' in raw && raw.enter !== undefined && typeof raw.enter !== 'boolean') return t('quick.bad.enter');
    return null;
  }
  if (kind === 'cell') {
    const cell = raw.cell != null ? raw.cell : p && p.cell;
    return typeof cell === 'string' && CELLS.has(cell) ? null : t('quick.bad.cell');
  }
  return t('quick.bad.kind', { kind: shown(raw.kind) });
}

/** A saved entry that does not pass problem(): kept as it was (written back unchanged), shown off, never sent. */
const disabledItem = (id, raw, why) => ({ id, kind: 'bad', raw, why });

/** Checks and cleans one item; null when it cannot be used. Unknown fields are dropped. */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  if (presetOf(raw)) out.preset = raw.preset;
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
  const p = presetOf(it);
  return p && p.kind === 'text' ? (p.text != null ? p.text : t(`qp.${it.preset}.text`)) : '';
}

/** What one tap sends, as protocol messages without id / sent / at (null for cells, which the page handles). */
export function messages(it, armed = []) {
  if (it.kind === 'bad') return null;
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
  if (a.kind !== b.kind || a.kind === 'bad') return false;
  if (a.kind === 'keys') return a.key === b.key && a.mods.join() === b.mods.join();
  if (a.kind === 'text') return textOf(a) === textOf(b) && !!a.enter === !!b.enter;
  return a.cell === b.cell;
}

/**
 * Is `b` (the one being added) a repeat of `a`? The same content, and either no name of its own or the same name.
 * A different name Ray gave makes another button: 4.5's own "我的 Esc" next to the built-in 停止 (esc) stays; an
 * unnamed esc next to 停止 is one too many.
 */
export function sameItem(a, b) {
  return sameContent(a, b) && (!b.label || view(a).label === view(b).label);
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
  if (it.kind === 'bad') {
    const own = it.raw && typeof it.raw === 'object' && typeof it.raw.label === 'string' ? it.raw.label.trim().slice(0, MAX_LABEL) : '';
    const label = own || t('quick.bad.unnamed');
    return { kind: 'bad', label, detail: it.why(), name: label, tag: t('quick.kind.bad'), repeat: false };
  }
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

function dedupe(list, same = sameContent) {
  const out = [];
  for (const it of list) if (!out.some((x) => same(x, it))) out.push(it);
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
  // each button once: the same keys under another name is another button (4.5's own "我的 Esc" next to 停止 esc);
  // the same keys under the same name is one
  const ownAsItems = (skip = []) => dedupe(custom.items
    .map((s) => ({ kind: 'keys', key: s.key, mods: s.mods.slice(), label: s.label })), sameItem)
    .filter((s) => !skip.some((x) => sameItem(x, s)));
  if (!hadRows || layout.isDefault()) {
    const items = copyDefaults();
    for (const s of ownAsItems(items)) items.push({ id: newId(), ...normalize(s) });
    return { items: items.slice(0, MAX_ITEMS), migrated: hadRows || custom.items.length ? 'default' : 'new' };
  }
  const list = dedupe(ROWS.flatMap((r) => layout.ids(r)).map((id) => fromCellId(id, custom.items)).filter(Boolean), sameItem);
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

  /**
   * Three cases: nothing saved yet (made once from 4.5.x's data, or the defaults); our version 1; anything else
   * (damaged, or saved by a newer SofaPad). Then the row is shown with the defaults and the saved value is left as
   * it is — nothing is written until Ray chooses「改用這一列」(adopt), which keeps a copy in `<key>.bak` first.
   * 4.5.x data that cannot be read (damaged) gives the defaults, with migrated 'failed'; it is never written either.
   */
  load() {
    const raw = this.store.get(this.key);
    this.migrated = null;
    this.damaged = null;
    this.disabled = 0;
    this.raw = raw;
    this.error = null;
    if (raw == null) {
      let r;
      try { r = fromV45(this.store); } catch { r = { items: copyDefaults(), migrated: 'failed' }; }
      this.items = r.items;
      this.migrated = r.migrated;
      if (!this.save()) this.error = t('quick.err.save');
      return;
    }
    let data;
    try { data = JSON.parse(raw); } catch { data = undefined; }
    if (data && typeof data === 'object' && data.version === 1 && Array.isArray(data.items)) {
      this.items = this.check(data.items);
      this.disabled = this.items.filter((x) => x.kind === 'bad').length;
      return;
    }
    this.damaged = data && typeof data === 'object' && typeof data.version === 'number' && data.version > 1 ? 'newer' : 'damaged';
    this.items = copyDefaults();
  }

  /** Damaged / newer saved row: keep a copy of it, then this row is saved from now on. @returns false if not saved */
  adopt() {
    if (!this.damaged) return true;
    if (this.store.set(`${this.key}.bak`, this.raw) === false) { this.error = t('quick.err.save'); return false; }
    // still damaged until the new row is really saved: a failed write leaves the warning and the old value
    if (this.store.set(this.key, this.serialize()) === false) { this.error = t('quick.err.save'); return false; }
    this.damaged = null;
    this.error = null;
    return true;
  }

  /**
   * A saved row read back (pkm.quick v1, written by this or an earlier 5.0 candidate): every entry gets the same
   * check as the form (lone letters allowed, see problem()). One that fails, a second cursor pad / select switch, or
   * one past MAX_ITEMS is kept as it was but turned off (kind 'bad'): shown, never sent, written back unchanged.
   */
  check(list) {
    const seen = new Set();
    const cells = new Set();
    const out = [];
    for (const x of list) {
      let id = x && typeof x === 'object' && typeof x.id === 'string' && /^[\w-]{1,32}$/.test(x.id) ? x.id : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      if (problem(x, { lone: true })) { out.push(disabledItem(id, x, () => problem(x, { lone: true }))); continue; }
      const s = normalize(x);
      if (!s) { out.push(disabledItem(id, x, () => t('quick.bad.item'))); continue; }
      if (s.kind === 'cell' && SINGLE_CELLS.has(s.cell)) {
        if (cells.has(s.cell)) { out.push(disabledItem(id, x, () => t('quick.err.single', { label: view(s).label }))); continue; }
        cells.add(s.cell);
      }
      if (out.filter((y) => y.kind !== 'bad').length >= MAX_ITEMS) { out.push(disabledItem(id, x, () => t('quick.err.full', { n: MAX_ITEMS }))); continue; }
      out.push({ id, ...s });
    }
    return out;
  }

  /** The row as saved: a turned-off entry goes back exactly as it was read. */
  serialize() {
    return JSON.stringify({ version: 1, items: this.items.map((x) => (x.kind === 'bad' ? x.raw : x)) });
  }

  /** Why `s` cannot join the row (beside `except`, the item being changed): a repeat, a second pad, a full row. */
  conflict(s, except = -1) {
    const dup = this.items.find((x, j) => j !== except && sameItem(x, s));
    if (dup) return t('quick.err.there', { label: view(dup).label });
    if (s.kind === 'cell' && SINGLE_CELLS.has(s.cell) && this.items.some((x, j) => j !== except && x.kind === 'cell' && x.cell === s.cell)) {
      return t('quick.err.single', { label: view(s).label });
    }
    if (except < 0 && this.items.filter((x) => x.kind !== 'bad').length >= MAX_ITEMS) return t('quick.err.full', { n: MAX_ITEMS });
    return null;
  }

  /** @returns whether it is on the phone now (false: storage full or blocked, or the saved row is not ours yet) */
  save() {
    if (this.damaged) return false;
    return this.store.set(this.key, this.serialize()) !== false;
  }

  /**
   * After a change: saved, or the change is undone and `error` says why (nothing looks done that a reload would
   * take back). `before` is the list as it was.
   */
  persist(before) {
    if (this.damaged) { this.items = before; this.error = t(this.damaged === 'newer' ? 'quick.err.newer' : 'quick.err.damaged'); return false; }
    if (this.save()) { this.error = null; return true; }
    this.items = before;
    this.error = t('quick.err.save');
    return false;
  }

  get(id) { return this.items.find((x) => x.id === id) || null; }

  has(raw) {
    const s = normalize(raw);
    return !!s && this.items.some((x) => sameContent(x, s));
  }

  /** @returns the new item, or why not (a sentence) */
  add(raw, at = this.items.length) {
    this.error = null;
    const why = problem(raw);
    if (why) return why;
    const s = normalize(raw);
    if (!s) return t(raw && raw.kind === 'text' ? 'quick.err.text' : 'quick.err.keys');
    const no = this.conflict(s);
    if (no) return no;
    const before = this.items.slice();
    const item = { id: newId(), ...s };
    this.items.splice(Math.max(0, Math.min(at, this.items.length)), 0, item);
    return this.persist(before) ? item : this.error;
  }

  /**
   * Several at once. A catalogue group (built-ins, no names of their own): what has the same content is skipped.
   * `byName` (an import, every entry named): only the same content under the same name is skipped.
   */
  addAll(list, { byName = false } = {}) {
    this.error = null;
    const before = this.items.slice();
    const same = byName ? sameItem : sameContent;
    let added = 0;
    let skipped = 0;
    for (const raw of list) {
      const s = !problem(raw, { lone: byName }) && normalize(raw);
      if (!s || this.items.some((x) => same(x, s)) || this.conflict(s)) { skipped++; continue; }
      this.items.push({ id: newId(), ...s });
      added++;
    }
    if (added && !this.persist(before)) return { added: 0, skipped: list.length, error: this.error };
    return { added, skipped };
  }

  /** Changes an item (name, kind, keys or text); a preset item edited becomes Ray's own. */
  update(id, raw) {
    this.error = null;
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return t('quick.err.missing');
    // the keys it already has may be a lone letter (4.5.2 could save one): renaming it is fine, making one is not
    const was = this.items[i];
    const same = was.kind === 'keys' && raw && raw.kind === 'keys' && typeof raw.key === 'string'
      && raw.key.toLowerCase() === was.key && MOD_IDS.filter((m) => (raw.mods || []).includes(m)).join() === was.mods.join();
    const why = problem(raw, { lone: same });
    if (why) return why;
    const s = normalize(raw);
    if (!s) return t(raw && raw.kind === 'text' ? 'quick.err.text' : 'quick.err.keys');
    const no = this.conflict(s, i);
    if (no) return no;
    // a turned-off entry fixed joins the working ones: only if there is room (else it would be off again next start)
    if (was.kind === 'bad' && this.items.filter((x) => x.kind !== 'bad').length >= MAX_ITEMS) return t('quick.err.full', { n: MAX_ITEMS });
    const before = this.items.slice();
    this.items[i] = { id, ...s };
    return this.persist(before) ? this.items[i] : this.error;
  }

  /** @returns the removed item and where it was (for「復原」), or null (then `error` says why, if it was storage) */
  remove(id) {
    this.error = null;
    const index = this.items.findIndex((x) => x.id === id);
    if (index < 0) return null;
    const before = this.items.slice();
    const [item] = this.items.splice(index, 1);
    return this.persist(before) ? { item, index } : null;
  }

  /** Puts a removed item back where it was. */
  restore({ item, index }) {
    this.error = null;
    if (this.items.some((x) => x.id === item.id) || (item.kind !== 'bad' && this.conflict(item))) return false;
    const before = this.items.slice();
    this.items.splice(Math.min(index, this.items.length), 0, item);
    return this.persist(before);
  }

  moveTo(from, to) {
    this.error = null;
    const n = this.items.length;
    if (from < 0 || from >= n || to < 0 || to >= n || from === to) return false;
    const before = this.items.slice();
    const [it] = this.items.splice(from, 1);
    this.items.splice(to, 0, it);
    return this.persist(before);
  }

  move(id, delta) {
    const i = this.items.findIndex((x) => x.id === id);
    return i >= 0 && this.moveTo(i, i + delta);
  }

  reset() {
    this.error = null;
    const before = this.items.slice();
    this.items = copyDefaults();
    return this.persist(before);
  }

  isDefault() {
    return this.items.length === DEFAULT_PRESETS.length
      && this.items.every((x, i) => x.preset === DEFAULT_PRESETS[i] && !x.label
        && (x.kind !== 'text' || x.text == null || x.text === PRESETS[x.preset].text));
  }

  /**
   * JSON for another phone (or a backup). `own: true`: a label is a name Ray gave; a built-in keeps its `preset` and no
   * label, so it is named (and a built-in text typed) in the language of the phone that imports it. A built-in 停止
   * next to Ray's own Esc named "Stop" stay two buttons in any language (written out by name, they would both be
   * "Stop" in English and one would be refused as a repeat).
   */
  exportJSON() {
    return JSON.stringify({
      app: 'sofapad', type: 'quick', version: 1, own: true,
      items: this.items.filter((x) => x.kind !== 'bad').map((x) => {
        const o = { kind: x.kind };
        if (x.preset) o.preset = x.preset;
        if (x.label) o.label = x.label;
        if (x.kind === 'keys') return { ...o, key: x.key, mods: x.mods };
        if (x.kind === 'text') return { ...o, ...(typeof x.text === 'string' ? { text: x.text } : {}), enter: x.enter };
        return { ...o, cell: x.cell };
      }),
    }, null, 1);
  }

  /**
   * Imports SofaPad's own exports only: this row's ({app:'sofapad', type:'quick', version:1}) and 4.x's shortcut
   * list ({app:'sofapad', type:'shortcuts', version:1}: {label, key, mods}). Anything else, or another version, is
   * refused with the reason. Each entry gets the same check as the form (problem()); nothing is cut short.
   * 'append' adds the good entries and says why each other one was skipped (the same content under the same name is
   * already there); 'replace' replaces the row only when every entry is good.
   * @returns {{added:number, skipped:number, error?:string, reasons:string[]}}
   */
  importJSON(text, mode = 'append') {
    this.error = null;
    const fail = (error, reasons = []) => ({ added: 0, skipped: 0, error, reasons });
    let data;
    try { data = JSON.parse(text); } catch { return fail(t('sc.err.json')); }
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.app !== 'sofapad'
      || (data.type !== 'quick' && data.type !== 'shortcuts')) return fail(t('quick.bad.format'));
    if (data.version !== 1) return fail(t('quick.bad.version', { v: shown(data.version) }));
    if (!Array.isArray(data.items)) return fail(t('sc.err.items'));
    // an empty row is a good backup for「取代」(this row exported after deleting everything); nothing to add otherwise
    if (!data.items.length && mode !== 'replace') return fail(t('sc.err.items'));
    // every entry is checked, in memory, before anything is written: type, content, repeats, one pad, room
    const reasons = [];
    const good = [];
    const working = mode === 'replace' ? [] : this.items.slice();
    const room = () => MAX_ITEMS - working.filter((x) => x.kind !== 'bad').length;
    // an export with `own` names (this version's): a repeat is the same content under the same own name (a built-in
    // has none); an older one wrote every name out, so a repeat is the same content under the same shown name
    const repeat = data.own === true ? (a, b) => sameContent(a, b) && (a.label || '') === (b.label || '') : sameItem;
    data.items.forEach((x, i) => {
      const at = (why) => reasons.push(t('quick.bad.at', { n: i + 1, why }));
      if (!x || typeof x !== 'object' || Array.isArray(x)) { at(t('quick.bad.item')); return; }
      const raw = { ...x, id: undefined, ...(data.own === true ? {} : { preset: undefined }) };
      if (data.type === 'shortcuts' && raw.kind == null) raw.kind = 'keys';
      const why = problem(raw, { lone: true });
      if (why) { at(why); return; }
      const s = normalize(raw);
      if (!s) { at(t('quick.bad.item')); return; }
      const dup = working.find((y) => repeat(y, s));
      if (dup) { at(t('quick.err.there', { label: view(dup).label })); return; }
      if (s.kind === 'cell' && SINGLE_CELLS.has(s.cell) && working.some((y) => y.kind === 'cell' && y.cell === s.cell)) {
        at(t('quick.err.single', { label: view(s).label })); return;
      }
      if (room() <= 0) { at(t('quick.err.full', { n: MAX_ITEMS })); return; }
      const item = { id: newId(), ...s };
      working.push(item);
      good.push(item);
    });
    const before = this.items.slice();
    if (mode === 'replace') {
      if (reasons.length) return { added: 0, skipped: reasons.length, error: t('quick.bad.replace'), reasons };
      this.items = working;
    } else {
      if (!good.length) return { added: 0, skipped: reasons.length, reasons };
      this.items = working;
    }
    // one write: saved, or the row stays as it was and the editor says why
    if (!this.persist(before)) return { added: 0, skipped: data.items.length, error: this.error, reasons };
    return { added: good.length, skipped: reasons.length, reasons };
  }
}
