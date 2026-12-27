// Phone page: wires the trackpad, buttons, keyboard box and settings to the WebSocket link.
import { Link } from './connection.js';
import { TrackpadGestures, Momentum, MoveCoalescer } from './pointer.js';
import { LiveTyping, InputLog, ClearedTextGuard, shortcutFromInsert } from './textsync.js';
import { CaretPad } from './caret.js';
import { QuickStore, catalog, messages, view, textOf, problem } from './quick.js';
import { VERSION, BUILD } from './version.js';
import { ALL_KEYS, KEY_GROUPS, MODIFIERS, comboLabel, keyLabel, gestureShortcut, hotkeyHint, macStatusText } from './shortcuts.js';
import { t, setLang, translate } from './i18n.js';
import { macBuild, pageBuild, readMark, decide, reloadURL, cleanURL } from './follow.js';
import { keyboardUp } from './viewport.js';

const $ = (id) => document.getElementById(id);

// Language and theme (SOFA-10): js/boot.js picked both before the page was drawn; every text comes from the
// dictionaries (js/lang/), and relabel() below redraws them all when the language changes in ⚙︎.
const prefs = window.pkmPrefs;
setLang(prefs.currentLang());
translate(document);

/** Tap handler that never takes focus away from the text box (so the phone keyboard stays up). */
function tap(el, fn) {
  el.addEventListener('touchstart', (e) => { e.preventDefault(); fn(e); }, { passive: false });
  el.addEventListener('click', (e) => { if (e.detail === 0 || !('ontouchstart' in window)) fn(e); });
}

/**
 * Tap for buttons inside a scrolling list: the list can still scroll when a swipe starts on a button.
 * Only a touch that ends where it started counts; cancelling its touchend suppresses the click, so focus
 * (and the phone keyboard) stays where it was.
 */
function tapScrollable(el, fn) {
  let start = null;
  el.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; start = { x: t.clientX, y: t.clientY }; }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    const t = e.changedTouches[0];
    if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) start = null;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (!start) return;
    start = null;
    if (e.cancelable) e.preventDefault();
    fn(e);
  }, { passive: false });
  el.addEventListener('click', (e) => { if (e.detail === 0 || !('ontouchstart' in window)) fn(e); });
}

/**
 * Buttons in the key row (PKM-2-3, I-19). The row scrolls sideways, so a swipe that starts on a button must
 * scroll it instead of pressing it: nothing is cancelled on touchstart, the key goes on touchend when the finger
 * stayed put, and a held `onRepeat` key starts repeating after 420 ms (first call gets `true`). Cancelling the
 * touchend keeps focus, and so the phone keyboard, where it was.
 */
function stripButton(el, { onTap, onRepeat = null }) {
  let start = null;
  let repeated = false;
  let repeatTimer = null;
  let repeatInterval = null;
  const stop = () => {
    clearTimeout(repeatTimer);
    clearInterval(repeatInterval);
    repeatTimer = repeatInterval = null;
    el.classList.remove('active');
  };
  el.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    start = { x: t.clientX, y: t.clientY };
    repeated = false;
    el.classList.add('active');
    if (onRepeat) {
      repeatTimer = setTimeout(() => {
        if (!start) return;
        repeated = true;
        onRepeat(true);
        repeatInterval = setInterval(() => onRepeat(false), 70);
      }, 420);
    }
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    const t = e.changedTouches[0];
    if (start && !repeated && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) { start = null; stop(); }
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    const tapped = !!start && !repeated;
    const held = repeated;
    start = null;
    repeated = false;
    stop();
    if ((tapped || held) && e.cancelable) e.preventDefault();
    if (tapped) onTap(e);
  }, { passive: false });
  el.addEventListener('touchcancel', () => { start = null; repeated = false; stop(); });
  el.addEventListener('click', (e) => { if (e.detail === 0 || !('ontouchstart' in window)) onTap(e); });
}

// ---------- storage (private mode / blocked storage must not break the page) ----------
const store = {
  get(k) {
    try { return localStorage.getItem('pkm.' + k); } catch { return null; }
  },
  // true when it is saved (false: storage full or blocked); the shortcut row says so instead of looking saved
  set(k, v) {
    try { localStorage.setItem('pkm.' + k, v); return true; } catch { return false; }
  },
  del(k) {
    try { localStorage.removeItem('pkm.' + k); } catch { /* ignore */ }
  },
};

const DEFAULTS = {
  sens: 1.5, accel: 0.6, scroll: 1.0, reverse: false, lefty: false, longPress: true,
  hapticsOn: true, autocorrect: false, enterAfter: false, mode: 'live',
  threeFinger: true, pinch: true, navFlick: false,
};
let settings = { ...DEFAULTS };
try { settings = { ...DEFAULTS, ...JSON.parse(store.get('settings') || '{}') }; } catch { /* defaults */ }
const saveSettings = () => store.set('settings', JSON.stringify(settings));

// ---------- viewport: follow the visual viewport so the pad stays above the iOS keyboard ----------
const root = document.documentElement;
const appEl = $('app');
function fitViewport() {
  const vv = window.visualViewport;
  if (vv) {
    root.style.setProperty('--vvh', vv.height + 'px');
    root.style.setProperty('--vvtop', vv.offsetTop + 'px');
  }
  updateLayout();
}

/**
 * Layout mode (D-14): `typing` while the text box has focus (portrait: bar, mouse buttons and mini-map step
 * aside; landscape: the text row appears under the full-screen pad); `kbd` when the on-screen keyboard is
 * really up (js/viewport.js: focus + visual viewport clearly shorter than the layout viewport), so the bottom
 * safe area it covers is dropped.
 */
function updateLayout() {
  const input = document.getElementById('input');
  const typing = !!input && document.activeElement === input;
  const vv = window.visualViewport;
  const kbd = keyboardUp({ typing, visualHeight: vv?.height, layoutHeight: root.clientHeight });
  appEl.classList.toggle('typing', typing);
  appEl.classList.toggle('kbd', kbd);
  // Batch: a draft still in the box keeps the text row on screen with the keyboard down, so 送出 is one tap away
  // (and a send that could not go, offline, shows its text stays). SOFA-14; 4.5 showed the row all the time.
  appEl.classList.toggle('draft', !!input && input.value !== '' && appEl.classList.contains('buffer'));
}
if (window.visualViewport) {
  visualViewport.addEventListener('resize', fitViewport);
  visualViewport.addEventListener('scroll', fitViewport);
}
window.addEventListener('orientationchange', () => setTimeout(fitViewport, 300));
fitViewport();

// ---------- haptics: iOS 18+ ticks when a switch checkbox toggles; Android has vibrate ----------
const hapticLabel = $('hapticLabel');
function haptic() {
  if (!settings.hapticsOn) return;
  if (navigator.vibrate) navigator.vibrate(8);
  else hapticLabel.click();
}

// ---------- link ----------
const deviceName = /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'phone';
const wsURL = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
// SOFA-12: this page reloaded itself to follow the Mac app (js/follow.js); the mark comes off the address at once
let followMark = readMark(location.search);
if (followMark) history.replaceState(null, '', cleanURL(location.href));
const link = new Link({ url: wsURL, store, onState, onEvent, onHello, deviceName });
// browser tests only: a shorter wait for an ack (pkm.dev.ackms); nothing in the page sets it
{ const ms = Number(store.get('dev.ackms')); if (ms > 0) link.ackTimeoutMs = ms; }
window.pkmLink = link; // for tests and the latency page

const dot = $('dot');
const hostEl = $('host');
const rttEl = $('rtt');
let lastRtt = null;
/** The delay: in ⚙︎ always, in the top bar only when it is slow enough to feel (SOFA-14; 4.5 showed it all the time). */
function renderRtt() {
  const slow = lastRtt != null && lastRtt > 150;
  rttEl.textContent = lastRtt != null ? lastRtt + ' ms' : '';
  rttEl.classList.toggle('slow', slow);
  $('rttLine').textContent = lastRtt != null ? t('set.rtt', { ms: lastRtt }) : t('set.rtt.none');
}
const banner = $('banner');
const pairSheet = $('pairSheet');
const pairMsg = $('pairMsg');
let bannerState = { perm: true, secure: false, locked: false, offline: false, replaced: false, incompatible: null, stuck: null, note: null };
let hotkeysOff = new Set(); // macOS shortcuts the gestures need that are switched off on this Mac
let macSpaces = null;        // Spaces on the Mac (desktops + full-screen apps); null = unknown
let macKnown = false;        // ⚙︎ shows the Mac's version and shortcuts once it has said hello
function renderMacStatus() {
  const el = $('macStatus');
  if (!macKnown) { el.textContent = t('set.macStatus.waiting'); return; }
  const s = macStatusText(hotkeysOff, macSpaces);
  el.textContent = s.text;
  el.classList.toggle('bad', s.bad);
}

function renderBanner() {
  let text = '';
  let bad = false;
  const inc = bannerState.incompatible;
  if (bannerState.replaced) { text = t('banner.replaced'); bad = true; }
  else if (inc) { text = t(inc.fit === 'mac-old' ? 'banner.incompatible.macOld' : 'banner.incompatible.pageOld', { page: inc.page, mac: inc.mac ?? '?' }); bad = true; }
  else if (bannerState.offline) text = t('banner.offline');
  else if (bannerState.locked) { text = t('banner.locked'); bad = true; }
  else if (!bannerState.perm) { text = t('banner.perm'); bad = true; }
  else if (bannerState.stuck) { text = t('banner.stuck', bannerState.stuck); bad = true; }
  else if (bannerState.secure) text = t('banner.secure');
  else if (bannerState.note) text = bannerState.note();
  banner.hidden = !text;
  banner.textContent = text;
  banner.classList.toggle('bad', bad);
}

/** The host line follows the link's state; kept so it can be said again in another language. */
let hostShown = { state: '', info: {} };
function renderHost() {
  const { state, info } = hostShown;
  if (state === 'ready') hostEl.textContent = info.host || link.host || 'Mac';
  else if (state === 'need_pair') hostEl.textContent = t('host.unpaired', { host: info.host || link.host || 'Mac' });
  else if (state === 'connecting') hostEl.textContent = info.attempt ? t('host.reconnecting', { n: info.attempt }) : t('host.connecting');
  else if (state === 'offline') hostEl.textContent = t('host.offline');
  else if (state === 'incompatible') hostEl.textContent = t('host.incompatible', { host: link.host || 'Mac' });
  else hostEl.textContent = t('host.finding');
}

function onState(state, info) {
  hostShown = { state, info };
  if (state !== 'ready') dropQuickAfterComposition();
  dot.className = 'dot ' + (state === 'ready' ? 'ready' : state === 'offline' ? '' : 'connecting');
  renderHost();
  if (state === 'ready') {
    // review 5: the reconnect's report of untyped texts comes right after this; what it did not name was typed
    setTimeout(() => { for (const [id, e] of batchSent) if (e.closed) batchSent.delete(id); }, 0);
    renderVersion();
    // typed while the link was down: never sent later (D-30)
    if (settings.mode === 'live' && typeof live !== 'undefined') {
      const dropped = live.discardUnsent();
      if (dropped) {
        input.value = '';
        live.reset();
        lastSeen = '';
        autosize();
        note(() => t('note.dropped'), 6000);
      }
      else if (info.reconnected) note(() => t('note.reconnected'), 2000);
    } else if (info.reconnected) note(() => t('note.reconnected'), 2000);
    bannerState = { ...bannerState, offline: false, replaced: false, incompatible: null, perm: info.perm !== false, secure: !!info.secure, locked: !!info.locked };
    pairSheet.hidden = true;
    if (info.screen && info.screen.w && info.screen.h) root.style.setProperty('--aspect', String(info.screen.w / info.screen.h));
    hotkeysOff = new Set(info.hotkeysOff || []);
    macSpaces = typeof info.spaces === 'number' ? info.spaces : null;
    macKnown = true;
    renderMacStatus();
    if (quickDroppedNote) { note(quickDroppedNote, 6000); quickDroppedNote = null; }
  } else if (state === 'need_pair') {
    bannerState.offline = false;
    bannerState.incompatible = null;
    pairSheet.hidden = false;
  } else if (state === 'offline') {
    lastRtt = null;
    renderRtt();
    bannerState.incompatible = null;   // the next hello says again whether the versions fit
    if (info.reason === 'replaced') bannerState.replaced = true;
    else bannerState.offline = true;
    releaseLocalState();
  } else if (state === 'incompatible') {
    // SOFA-12: this page and the Mac app speak protocol versions that don't fit; the link keeps looking
    lastRtt = null;
    renderRtt();
    bannerState.offline = false;
    bannerState.incompatible = info;
    pairSheet.hidden = true;
    releaseLocalState();
  }
  renderBanner();
}

/**
 * The Mac's hello (SOFA-12): when the Mac app is another version than this page, reload to get the Mac's page
 * (js/follow.js), at most twice for the same version. A Batch draft is kept for the reloaded page.
 * Returns false when the page is about to reload (the link stops here).
 */
function onHello(m) {
  const mac = macBuild(m);
  const d = decide(pageBuild(VERSION, BUILD), mac, followMark);
  if (d.act === 'reload') {
    inputLog.add('follow', { from: VERSION, to: m.ver, n: d.n });
    if (settings.mode === 'buffer' && input.value) {
      try { sessionStorage.setItem('pkm.followDraft', input.value); } catch { /* the draft can't be kept */ }
    }
    link.onState = () => {};   // leaving: no "connection lost" for the moment before the new page
    link.stop();
    location.replace(reloadURL(location.href, mac, d.n));
    return false;
  }
  bannerState.stuck = d.act === 'stuck' ? { page: VERSION, mac: m.ver } : null;
  if (followMark && d.act === 'stay' && mac) {
    note(() => t('note.followed', { ver: VERSION }), 6000);
    followMark = null;   // said once; a stuck page keeps its mark, so a reconnect does not start reloading again
  } else renderBanner();
  return true;
}

/** ⚙︎ shows this page's version and the Mac app's (PKM-4: tell an old page or an old app from the new one). */
function renderVersionLine() {
  const el = $('versionLine');
  if (!el) return;
  if (!macKnown) { el.textContent = t('set.version.loading'); return; }
  const mac = link.mac;
  const build = (b) => (b === 'dev' ? t('set.version.dev') : t('set.version.built', { time: b }));
  el.textContent = t('set.version', {
    page: t('set.version.build', { ver: VERSION, build: build(BUILD) }),
    mac: mac ? t('set.version.build', { ver: mac.ver, build: build(mac.build) }) : t('set.version.old'),
  });
  el.classList.toggle('bad', !mac || mac.ver !== VERSION);
}
function renderVersion() {
  macKnown = true;
  renderVersionLine();
  const mac = link.mac;
  if (!mac || mac.ver !== VERSION) note(() => t('note.versions'), 8000);
}

/** A short message in the banner. `text` is a function, so a message on screen follows a change of language. */
let noteTimer = null;
function note(text, ms = 4000) {
  bannerState.note = text;
  renderBanner();
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { bannerState.note = null; renderBanner(); }, ms);
}

function onEvent(m) {
  switch (m.t) {
    case 'rtt':
      lastRtt = Math.round(m.rtt);
      renderRtt();
      break;
    case 'status':
      bannerState.perm = m.perm !== false;
      bannerState.secure = !!m.secure;
      bannerState.locked = !!m.locked;
      renderBanner();
      break;
    case 'ack':
      if (m.ok === false && m.err === 'locked') { bannerState.locked = true; renderBanner(); }
      else if (m.ok === false && m.err === 'late') { /* reported as 'undelivered' */ }
      // review 5: the clipboard could not be put back either — the same warning as after a paste (notice)
      else if (m.ok === false && m.err === 'inject' && m.why === 'clipboard-lost') note(() => `${t('note.refused.inject')}${t('note.mac.clipboardNotBack')}`, 9000);
      else if (m.ok === false && (m.err === 'inject' || m.err === 'permission')) note(() => t(`note.refused.${m.err}`));
      else if (m.ok === false) note(() => t('note.refused', { err: m.err || t('note.refused.unknown') }));
      else if (m.warn === 'secure_input') note(() => t('note.secureInput'));
      if (m.hotkey) {
        // ⌃←→↑↓: the Mac says, right now, whether the shortcut is on and how many Spaces there are (PKM-2-3)
        if (m.hotkeyOff) hotkeysOff.add(m.hotkey); else hotkeysOff.delete(m.hotkey);
        if (typeof m.spaces === 'number') macSpaces = m.spaces;
        macKnown = true;
        renderMacStatus();
        if (hotkeyHint(m)) note(() => hotkeyHint(m), 10000);
      }
      break;
    case 'drained':
      live.kick();   // the Mac caught up: what was typed meanwhile goes now, as one piece
      break;
    case 'notice':
      // review 4: the Mac could not put its clipboard back after a paste (said after the ack had gone)
      if (m.k === 'clipboard_lost') note(() => t('note.mac.clipboardLost'), 9000);
      break;
    case 'undelivered': {
      // Sent just before the connection dropped and not typed on the Mac. Never sent again (D-30): another window
      // may be in front by now. Said here; in 整段 an empty box gets the text back so 送出 can send it on purpose.
      // review 6: one pass, in the order the report gives (the order they were sent): a Batch text already recovered
      // (refused, timed out) is left out by its id; the others — Batch drafts and text shortcuts alike — come back
      // together, in that order (a shortcut A then a draft B is "AB", not "BA")
      const items = m.items.filter((x) => !(x.t === 'text' && batchRecovered.has(x.id)));
      const drafts = [];
      for (const x of items) {
        if (x.t === 'text' && batchSent.has(x.id)) { batchSent.delete(x.id); batchRecovered.add(x.id); drafts.push(x.s); }
      }
      if (!items.length) break;
      m = { ...m, items };
      const text = m.items.filter((x) => x.t === 'text').map((x) => x.s).join('');
      const keys = m.items.filter((x) => x.t === 'key').length;
      const say = (key) => () => t(key, {
        what: text ? t('note.undelivered.text', { text: text.length > 24 ? text.slice(0, 24) + '…' : text }) : t('note.undelivered.keys', { n: keys }),
        why: m.restarted ? t('note.undelivered.restarted') : m.late ? t('note.undelivered.late', { s: (m.late / 1000).toFixed(1) }) : t('note.undelivered.dropped'),
      });
      inputLog.add('undelivered', { len: text.length, tail: text.slice(-16) });
      if (settings.mode === 'live' && drafts.length === items.length) {
        // review 7: only Batch drafts sent before switching to 即時 — they never were part of the live box, so the box
        // and what live typing still has to send (C) stay as they are; the drafts are kept whole for「取回草稿」
        keepDraft(drafts.join(''));
        note(say('note.undelivered.kept'), 9000);
      } else if (settings.mode === 'live') {
        // the box no longer matches what the Mac has: start clean (the Mac keeps what it typed); a Batch draft sent
        // before switching is kept whole for「取回草稿」(review 6: here, in this pass, so it keeps its place)
        if (drafts.length) keepDraft(drafts.join(''));
        input.value = '';
        live.reset();
        lastSeen = '';
        autosize();
        note(say('note.undelivered.live'), 9000);
      } else if (text && !input.value) {
        input.value = text;
        lastSeen = text;
        guard.forget();
        autosize();
        updateLayout();   // the draft is back: its row (送出) shows with the keyboard down
        note(say('note.undelivered.back'), 9000);
      } else {
        if (text && settings.mode !== 'live') keepDraft(text);   // review 4: kept whole for「取回草稿」
        note(say('note.undelivered'), 9000);
      }
      break;
    }
    case 'notsent':
      if (m.msg.t === 'text' || m.msg.t === 'key') note(() => t('note.notsent'), 4000);
      break;
    case 'pairing':
      setPairMsg(() => t('pair.shown'));
      break;
    case 'auth_fail':
      setPairMsg(() => (PAIR_FAILS.includes(m.reason) ? t(`pair.fail.${m.reason}`, { s: m.retry || 30 }) : t('pair.fail')));
      break;
    case 'replaced':
      bannerState.replaced = true;
      renderBanner();
      break;
    default:
      break;
  }
}

$('statusBtn').addEventListener('click', () => {
  bannerState.replaced = false;
  link.reconnectNow();
});

// ---------- pairing ----------
const PAIR_FAILS = ['bad_code', 'pairing_closed', 'bad_token', 'locked', 'unauthenticated'];
let pairMsgText = null;
function setPairMsg(text) {
  pairMsgText = text;
  pairMsg.textContent = text ? text() : '';
}
const codeInput = $('codeInput');
function submitCode() {
  const code = codeInput.value.replace(/\D/g, '');
  if (code.length !== 6) {
    setPairMsg(() => t('pair.digits'));
    return;
  }
  setPairMsg(() => t('pair.pairing'));
  link.pair(code);
}
$('pairBtn').addEventListener('click', submitCode);
codeInput.addEventListener('input', () => {
  if (codeInput.value.replace(/\D/g, '').length === 6) submitCode();
});
$('requestBtn').addEventListener('click', () => {
  setPairMsg(() => t('pair.requested'));
  link.requestPairing();
});

const hashCode = /[#&]pair=(\d{6})/.exec(location.hash);
if (hashCode) {
  history.replaceState(null, '', location.pathname);
  link.pendingCode = hashCode[1];
}

// ---------- mouse sending ----------
const moves = new MoveCoalescer();
const scrolls = new MoveCoalescer();
let flushTimer = null;

function flushPointer() {
  flushTimer = null;
  const ws = link.ws;
  if (ws && ws.bufferedAmount > 8192) { // back-pressure: keep summing until the socket drains
    flushTimer = setTimeout(flushPointer, 8);
    return;
  }
  const m = moves.take();
  if (m) link.send({ t: 'move', dx: m.dx, dy: m.dy });
  const s = scrolls.take();
  if (s) link.send({ t: 'scroll', dx: s.dx, dy: s.dy });
}
function queueMove(dx, dy) {
  moves.add(dx, dy);
  if (!flushTimer) flushPointer();
}
function queueScroll(dx, dy) {
  const sign = settings.reverse ? -1 : 1;
  scrolls.add(dx * sign, dy * sign);
  if (!flushTimer) flushPointer();
}

let momentum = null;
let momentumFrame = 0;
function startMomentum(vx, vy) {
  momentum = new Momentum(vx, vy);
  let last = performance.now();
  cancelAnimationFrame(momentumFrame);
  const step = (now) => {
    if (!momentum) return;
    const d = momentum.step(now - last);
    last = now;
    if (!d) { momentum = null; return; }
    queueScroll(d.dx, d.dy);
    momentumFrame = requestAnimationFrame(step);
  };
  momentumFrame = requestAnimationFrame(step);
}
function stopMomentum() {
  momentum = null;
  cancelAnimationFrame(momentumFrame);
}

// ---------- trackpad ----------
const pad = $('pad');
const strip = $('strip');
const padHint = $('padHint');
const dragBadge = $('dragBadge');

const toastEl = $('toast');
let toastTimer = null;
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 900);
}

/**
 * Live text still waiting on the phone goes out before a click, key or gesture (PKM-4 (d)): the Mac handles
 * messages in order, so text typed before switching windows always lands in the window it was typed for.
 */
function textFirst() {
  if (settings.mode === 'live' && typeof live !== 'undefined') live.flush(true);
}

/** Sends a Mac shortcut (key + modifiers) as a reliable, acked message. */
function sendCombo(s) {
  textFirst();
  commitLive('shortcut');
  link.sendReliable({ t: 'key', k: s.key, mods: s.mods, at: Date.now() });
  haptic();
}

const gestures = new TrackpadGestures((a) => {
  switch (a.type) {
    case 'move': queueMove(a.dx, a.dy); break;
    case 'scroll': queueScroll(a.dx, a.dy); break;
    case 'momentum': startMomentum(a.vx, a.vy); break;
    case 'click': commitLive('click'); link.send({ t: 'click', b: a.button }); haptic(); break;
    case 'down': commitLive('down'); link.send({ t: 'down', b: a.button }); break;
    case 'up': link.send({ t: 'up', b: a.button }); break;
    case 'dragStart': pad.classList.add('dragging'); dragBadge.hidden = false; haptic(); break;
    case 'dragEnd': pad.classList.remove('dragging'); dragBadge.hidden = !dragLocked; break;
    case 'swipe':
    case 'zoom': {
      // Native gestures become the matching macOS shortcuts (D-15); no private gesture events.
      const s = gestureShortcut(a);
      if (s) {
        sendCombo(s);
        toast(t('toast.combo', { name: s.label, combo: comboLabel(s) })); // if the Mac cannot do it, the ack brings a hint (hotkeyHint)
      }
      break;
    }
    default: break;
  }
});

function applyGestureSettings() {
  gestures.setOptions({
    sensitivity: settings.sens,
    acceleration: settings.accel,
    scrollSpeed: settings.scroll,
    longPressDrag: settings.longPress,
    threeFingerSwipe: settings.threeFinger,
    pinchZoom: settings.pinch,
    navFlick: settings.navFlick,
  });
}

/** Touches on the scroll strip are not trackpad touches. */
const notPad = (el) => !!(el && el.closest && el.closest('.strip'));

function padTouches(e) {
  const out = [];
  for (const t of e.touches) {
    if (notPad(t.target)) continue;
    out.push({ id: t.identifier, x: t.clientX, y: t.clientY });
  }
  return out;
}

function onPadTouch(kind) {
  return (e) => {
    if (notPad(e.target)) return;
    e.preventDefault(); // keeps the iOS keyboard open and stops page scrolling/zooming
    if (kind === 'start') {
      textFirst();
      stopMomentum();
      padHint.classList.add('faded');
    }
    pad.classList.toggle('touching', e.touches.length > 0);
    gestures.handle(kind, padTouches(e), performance.now());
  };
}
pad.addEventListener('touchstart', onPadTouch('start'), { passive: false });
pad.addEventListener('touchmove', onPadTouch('move'), { passive: false });
pad.addEventListener('touchend', onPadTouch('end'), { passive: false });
pad.addEventListener('touchcancel', onPadTouch('cancel'), { passive: false });

// One-thumb scroll strip.
let stripLast = null;
let stripVel = 0;
function stripTouch(kind) {
  return (e) => {
    e.preventDefault();
    e.stopPropagation();
    const t = e.changedTouches[0];
    const now = performance.now();
    if (kind === 'start') {
      textFirst();
      stopMomentum();
      stripLast = { y: t.clientY, time: now };
      stripVel = 0;
      strip.classList.add('active');
      return;
    }
    if (!stripLast) return;
    if (kind === 'move') {
      const dy = (t.clientY - stripLast.y) * 1.6 * settings.scroll;
      const dt = Math.max(1, now - stripLast.time);
      stripVel = stripVel * 0.5 + (dy / dt) * 0.5;
      stripLast = { y: t.clientY, time: now };
      if (dy) queueScroll(0, dy);
      return;
    }
    strip.classList.remove('active');
    if (kind === 'end' && now - stripLast.time < 80 && Math.abs(stripVel) > 0.15) startMomentum(0, stripVel);
    stripLast = null;
  };
}
strip.addEventListener('touchstart', stripTouch('start'), { passive: false });
strip.addEventListener('touchmove', stripTouch('move'), { passive: false });
strip.addEventListener('touchend', stripTouch('end'), { passive: false });
strip.addEventListener('touchcancel', stripTouch('cancel'), { passive: false });

// ---------- mouse buttons ----------
function holdButton(el, button) {
  const down = (e) => {
    e.preventDefault();
    textFirst();
    commitLive('button');
    el.classList.add('active');
    link.send({ t: 'down', b: button });
    haptic();
  };
  const up = (e) => {
    e.preventDefault();
    if (!el.classList.contains('active')) return;
    el.classList.remove('active');
    link.send({ t: 'up', b: button });
  };
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up, { passive: false });
  el.addEventListener('touchcancel', up, { passive: false });
  el.addEventListener('mousedown', down);
  el.addEventListener('mouseup', up);
  el.addEventListener('mouseleave', up);
}
holdButton($('btnLeft'), 'left');
holdButton($('btnRight'), 'right');

const btnLock = $('btnLock');
let dragLocked = false;
function setDragLock(on, notify = true) {
  if (on === dragLocked) return;
  dragLocked = on;
  btnLock.setAttribute('aria-pressed', String(on));
  appEl.classList.toggle('locked', on);   // shows 放開 next to the Mac's name while typing hides the round button
  renderLock();
  dragBadge.hidden = !on;
  pad.classList.toggle('dragging', on);
  if (notify) link.send({ t: on ? 'down' : 'up', b: 'left' });
  haptic();
}
function renderLock() {
  $('lockCap').textContent = t(dragLocked ? 'btn.release' : 'btn.lock');
}
tap(btnLock, () => setDragLock(!dragLocked));
tap($('lockChip'), () => setDragLock(false));

/** Connection lost or page hidden: forget local "held" state (the Mac side releases on its own). */
function releaseLocalState() {
  setDragLock(false, false);
  for (const id of ['btnLeft', 'btnRight']) $(id).classList.remove('active');
  stopMomentum();
  gestures.reset();
  pad.classList.remove('dragging', 'touching');
  dragBadge.hidden = true;
}

// ---------- keys ----------
const armed = new Set();
function armedList() { return Array.from(armed); }
function clearArmed() {
  armed.clear();
  for (const b of document.querySelectorAll('.controls [data-mod]')) b.classList.remove('armed');
}

function sendKey(k, mods = []) {
  textFirst();
  commitLive('key');
  const all = Array.from(new Set([...mods, ...armedList()]));
  link.sendReliable({ t: 'key', k, mods: all, at: Date.now() });
  clearArmed();
}

function bindModButton(b) {
  stripButton(b, { onTap: () => {
    const m = b.dataset.mod;
    if (armed.has(m)) armed.delete(m); else armed.add(m);
    for (const x of document.querySelectorAll(`.controls [data-mod="${m}"]`)) x.classList.toggle('armed', armed.has(m));
    haptic();
  } });
}

function bindKeyButton(b) {
  const k = b.dataset.k;
  const mods = b.dataset.mods ? b.dataset.mods.split(',') : [];
  stripButton(b, {
    onTap: () => { sendKey(k, mods); haptic(); },
    // held: the first press takes the armed modifiers, the repeats are the bare key (as before)
    onRepeat: b.hasAttribute('data-repeat') ? (first) => { if (first) { sendKey(k, mods); haptic(); } else link.sendReliable({ t: 'key', k, mods }); } : null,
  });
}

// ---------- the shortcut row (SOFA-14): Ray's own one-tap buttons (js/quick.js) ----------
// One list, shown under the pad (portrait), right above the keyboard while typing, and as the landscape column's grid.
// It holds what 4.5's three rows, the ⌘ panel and the custom shortcuts held. A key goes like 4.5's key row did
// (sendKey: text still waiting goes first, the typed piece ends, an armed modifier joins); a text goes as one acked
// `text`, then ⏎ when the item says so. The cursor pad and ⇧ 選取 are items too.
const quick = new QuickStore(store);
const keyStrip = $('keyStrip');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// A text shortcut tapped while the input method is still composing (注音 not chosen yet) waits for the composition to
// end: the chosen characters go to the Mac first, then the shortcut (before, the shortcut went first and the
// characters landed after it, in the next message). It waits only on the connection it was tapped on: when the link
// stops being ready the wait is dropped (after a reconnect another window may be in front on the Mac).
let quickAfterComposition = [];
function flushQuickAfterComposition() {
  if (live.composing || !quickAfterComposition.length) return;
  const list = quickAfterComposition;
  quickAfterComposition = [];
  for (const q of list) {
    if (q.session === link.session && link.state === 'ready') sendQuickText(q.it, q.unsure);
  }
}
let quickDroppedNote = null;   // said again once the link is back (the "reconnected" note would hide it)
function dropQuickAfterComposition() {
  if (!quickAfterComposition.length) return;
  const labels = quickAfterComposition.map((q) => view(q.it).label).join(' / ');
  quickAfterComposition = [];
  quickDroppedNote = () => t('note.quick.queueDropped', { label: labels });
  note(quickDroppedNote, 6000);
}

// Text shortcuts run one at a time, each to its end (text, then its ⏎): tapping two quickly gives A text, A ⏎,
// B text, B ⏎, never A text, B text, A ⏎, B ⏎. A ⏎ goes only if nothing else was sent since its text (typing, a
// key, a click or tap on the pad that may have moved the focus): then it is dropped, and so is every shortcut still
// waiting its turn, tapped before that.
let quickChain = Promise.resolve();

/** A tap on a text shortcut: queued behind the one still running, if any. */
/** `unsure`: link.unsure when it was tapped (review 5: kept while it waits for the composition too). */
function sendQuickText(it, unsure = link.unsure) {
  const label = view(it).label;
  if (settings.mode === 'live' && live.composing) {
    if (link.state !== 'ready') { note(() => t('note.notsent'), 4000); return; }
    quickAfterComposition.push({ it, session: link.session, unsure });
    note(() => t('note.quick.afterComposition', { label }), 4000);
    return;
  }
  const tapped = { seq: link.outSeq, session: link.session, unsure };
  quickChain = quickChain.then(() => runQuickText(it, tapped), () => {});
}

/**
 * One text shortcut: its text as one acked `text`; ⏎ (when the item has it) only after the Mac acked that text, on
 * the same connection, with nothing else sent in between. Refused, not sent, the connection closed or something sent
 * in between: no ⏎ (it would send whatever else was in the Mac's box, or land elsewhere), and the page says so.
 * "Sent" once every step was acked. An ack says the Mac sent the text on (typed or pasted it), not that the window in
 * front took it.
 */
/** The last text shortcut the Mac did not answer for (review 4): the ones dropped after it say so. */
let lastUnsure = null;
async function runQuickText(it, tapped) {
  const label = view(it).label;
  // a text acked by nobody since it was tapped — in the queue, or while it waited for the composition: it may have
  // been typed, so this one does not follow it (review 5)
  if (link.outSeq !== tapped.seq || link.session !== tapped.session || link.unsure !== tapped.unsure) {
    // tapped before something else was sent, or before a text whose fate is unknown (no ack): not now
    const unsure = lastUnsure && Date.now() - lastUnsure.at < link.ackTimeoutMs + 5000 ? lastUnsure.label : null;
    note(() => (unsure ? t('note.quick.droppedUnsure', { label, before: unsure }) : t('note.quick.dropped', { label })), 8000);
    return;
  }
  if (problem(it, { lone: true })) { note(() => t('note.quick.bad', { label, why: problem(it, { lone: true }) }), 6000); return; }
  const msgs = messages(it);
  if (!msgs || !msgs.length) return;
  textFirst();
  commitLive('shortcut');
  clearArmed();
  haptic();
  for (let i = 0; i < msgs.length; i++) {
    if (i > 0 && link.outSeq !== tapped.seq) {
      note(() => t('note.quick.enterCancelled', { label }), 6000);
      return;
    }
    const pending = link.sendAcked({ ...msgs[i], at: Date.now() }, { chain: true });
    if (i === 0) tapped.seq = link.outSeq;   // what textFirst / commitLive sent before the text belongs to this tap
    const r = await pending;
    if (!r.ok) {
      // the first step not sent: the page already said "not sent" / "refused"; the ⏎ left out is said here
      // ('inject' / 'permission': the Mac's own words already say no ⏎ followed)
      if (r.err === 'timeout') { lastUnsure = { label, at: Date.now() }; note(() => t('note.quick.timeout', { label }), 8000); }
      else if (i < msgs.length - 1 && !['notsent', 'inject', 'permission'].includes(r.err)) note(() => t('note.quick.noEnter', { label }), 6000);
      return;
    }
  }
  toast(t('toast.text', { label }));
}

function quickButton(it) {
  const v = view(it);
  const b = el('button', 'q-item');
  b.dataset.id = it.id;
  b.dataset.kind = it.kind;
  b.append(el('b', '', v.label));
  const showDetail = v.detail && v.detail !== v.label;
  if (showDetail) b.append(el('i', '', v.detail));
  b.setAttribute('aria-label', showDetail ? `${v.label} ${v.detail}` : v.label);
  if (it.kind === 'bad') {
    // a saved entry that does not pass the check: kept as it was, never sent; ✎ 編輯 fixes or deletes it
    b.classList.add('off');
    b.setAttribute('aria-disabled', 'true');
    b.firstChild.textContent = '⚠ ' + v.label;
    stripButton(b, { onTap: () => note(() => t('note.quick.bad', { label: v.label, why: view(it).detail }), 6000) });
  } else if (it.kind === 'text') {
    stripButton(b, { onTap: () => sendQuickText(it) });
  } else if (it.kind === 'keys') {
    b.dataset.k = it.key;
    if (it.mods.length) b.dataset.mods = it.mods.join(',');
    if (v.repeat) b.setAttribute('data-repeat', '');
    bindKeyButton(b);
  } else if (v.kind === 'select') {
    // ⇧ 選取 (SOFA-6): the cursor pad selects (Shift + arrows) until it is pressed again
    b.id = 'caretSelect';
    b.classList.add('caret-select');
    b.setAttribute('aria-label', t('caret.select.aria'));
    b.setAttribute('aria-pressed', String(caretPad.sticky));
    stripButton(b, { onTap: () => { caretPad.setSelect(!caretPad.sticky); haptic(); renderCaret(); } });
  } else if (v.kind === 'mod') {
    b.dataset.mod = it.cell.slice(2);
    b.classList.add('mod');
    b.classList.toggle('armed', armed.has(b.dataset.mod));
    bindModButton(b);
  }
  return b;
}

function renderQuick() {
  const has = (cell) => quick.items.some((x) => x.kind === 'cell' && x.cell === cell);
  // the cursor pad is one element, put where its item is; taken out of the row, a drag on it ends
  if (!has('x:caret')) { caretTouch = null; caretPad.end(); caretPadEl.remove(); }
  if (!has('x:select') && caretPad.sticky) caretPad.setSelect(false);
  keyStrip.textContent = '';
  for (const it of quick.items) keyStrip.append(it.kind === 'cell' && it.cell === 'x:caret' ? caretPadEl : quickButton(it));
  renderCaret();
}
stripButton($('quickEditBtn'), { onTap: () => openQuickEditor() });

// ---------- the shortcut editor ----------
const quickSheet = $('quickSheet');
const quickList = $('quickList');
const quickCatalogEl = $('quickCatalog');
let lastRemoved = null;

function setQuickMsg(text, undo = false) {
  $('quickMsg').textContent = text || '';
  $('quickUndo').hidden = !undo;
}
function openQuickEditor() {
  input.blur();
  setQuickMsg('');
  $('ioMsg').textContent = '';
  renderQuickEditor();
  quickSheet.hidden = false;
}
/** After a change: redrawn; a change that could not be saved was undone, and the editor says so instead. */
function quickChanged(msg, undo = false) {
  renderQuickEditor();
  renderQuick();
  if (quick.error) setQuickMsg(quick.error, false);
  else if (msg != null) setQuickMsg(msg, undo);
}
function removeQuick(it) {
  const label = view(it).label;
  lastRemoved = quick.remove(it.id);
  quickChanged(lastRemoved ? t('qe.removed', { label }) : null, !!lastRemoved);
}
function renderQuickEditor() {
  $('quickDamaged').hidden = !quick.damaged;
  if (quick.damaged) $('quickDamagedMsg').textContent = t(quick.damaged === 'newer' ? 'qe.damaged.newer' : 'qe.damaged');
  quickList.textContent = '';
  for (const it of quick.items) {
    const v = view(it);
    const li = el('li');
    li.dataset.id = it.id;
    const del = el('button', 'del', '−');
    del.type = 'button';
    del.setAttribute('aria-label', t('qe.delete.aria', { label: v.label }));
    del.addEventListener('click', () => removeQuick(it));
    const what = el('button', 'what');
    what.type = 'button';
    what.append(el('b', '', it.kind === 'bad' ? '⚠ ' + v.label : v.label), el('i', '', it.kind === 'cell' ? t('qe.cell') : v.detail));
    if (it.kind === 'bad') li.classList.add('off');
    if (it.kind === 'cell') what.tabIndex = -1;
    else {
      what.setAttribute('aria-label', t('qe.edit.aria', { label: v.label }));
      what.addEventListener('click', () => openQuickForm(it));
    }
    const handle = el('span', 'handle', '≡');
    handle.setAttribute('role', 'button');
    handle.setAttribute('aria-label', t('qe.drag.aria', { label: v.label }));
    li.append(del, what, el('span', 'tag', v.tag), handle);
    quickList.append(li);
  }
  if (!quick.items.length) quickList.append(el('li', 'empty', t('qe.empty')));
  quickCatalogEl.textContent = '';
  for (const g of catalog()) {
    const head = el('div', 'cat-head');
    head.dataset.group = g.id;
    head.append(el('h4', '', g.label));
    if (g.bulk) {
      const all = el('button', 'chip', t('qe.addAll'));
      all.type = 'button';
      all.dataset.addAll = g.id;
      all.addEventListener('click', () => quickChanged(t('qe.addedAll', quick.addAll(g.items))));
      head.append(all);
    }
    const chips = el('div', 'chips');
    chips.dataset.group = g.id;
    for (const it of g.items) {
      const v = view(it);
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(quick.has(it)));
      b.append(document.createTextNode(v.label));
      if (v.detail && v.detail !== v.label) b.append(el('small', '', v.detail));
      b.addEventListener('click', () => {
        const r = quick.add(it);
        quickChanged(typeof r === 'string' ? r : t('qe.added', { label: v.label }));
      });
      chips.append(b);
    }
    quickCatalogEl.append(head, chips);
  }
  renderQuickReset();
}
$('quickUndo').addEventListener('click', () => {
  if (lastRemoved && quick.restore(lastRemoved)) quickChanged(t('qe.restored', { label: view(lastRemoved.item).label }));
  else setQuickMsg('');
  lastRemoved = null;
});
$('quickDone').addEventListener('click', () => { quickSheet.hidden = true; });
$('quickAdd').addEventListener('click', () => openQuickForm(null));
const renderQuickReset = () => { const b = $('quickReset'); b.textContent = t(b.dataset.armed === '1' ? 'qe.reset.again' : 'qe.reset'); };
$('quickReset').addEventListener('click', () => {
  // two steps, no blocking dialog
  const b = $('quickReset');
  if (b.dataset.armed !== '1') {
    b.dataset.armed = '1';
    renderQuickReset();
    setTimeout(() => { b.dataset.armed = ''; renderQuickReset(); }, 3000);
    return;
  }
  b.dataset.armed = '';
  quick.reset();
  lastRemoved = null;
  quickChanged(t('qe.wasReset'));
});
// Drag ≡ to reorder: the item jumps to the place nearest the finger; near the card's edges the card scrolls.
let quickDrag = null;
quickList.addEventListener('pointerdown', (e) => {
  const handle = e.target.closest('.handle');
  if (!handle) return;
  const li = handle.closest('li');
  quickDrag = { id: li.dataset.id, pointer: e.pointerId };
  quickList.setPointerCapture(e.pointerId);
  li.classList.add('dragging');
  e.preventDefault();
});
quickList.addEventListener('pointermove', (e) => {
  if (!quickDrag || e.pointerId !== quickDrag.pointer) return;
  const card = quickList.closest('.sheet-card');
  const cr = card.getBoundingClientRect();
  if (e.clientY < cr.top + 48) card.scrollTop -= 16;
  else if (e.clientY > cr.bottom - 48) card.scrollTop += 16;
  const lis = [...quickList.querySelectorAll('li[data-id]')];
  let best = -1;
  let bestD = Infinity;
  lis.forEach((li, i) => {
    const r = li.getBoundingClientRect();
    const d = Math.abs(e.clientY - (r.top + r.height / 2));
    if (d < bestD) { bestD = d; best = i; }
  });
  const from = quick.items.findIndex((x) => x.id === quickDrag.id);
  if (best >= 0 && quick.moveTo(from, best)) {
    renderQuickEditor();
    quickList.querySelector(`li[data-id="${quickDrag.id}"]`)?.classList.add('dragging');
  }
});
const endQuickDrag = () => { if (!quickDrag) return; quickDrag = null; quickChanged(''); };
quickList.addEventListener('pointerup', endQuickDrag);
quickList.addEventListener('pointercancel', endQuickDrag);
$('rowEditBtn').addEventListener('click', () => { $('settingsSheet').hidden = true; openQuickEditor(); });

// export / import (another phone; 4.x's shortcut export too)
$('exportBtn').addEventListener('click', () => {
  const io = $('ioText');
  io.value = quick.exportJSON();
  io.focus();
  io.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch { copied = false; }
  $('ioMsg').textContent = copied ? t('io.copied', { n: quick.items.length }) : t('io.selected');
});
function doImport(mode) {
  const r = quick.importJSON($('ioText').value, mode);
  // every entry's reason, one a line (the box scrolls when there are many)
  const why = r.reasons && r.reasons.length ? '\n' + r.reasons.join('\n') : '';
  $('ioMsg').textContent = (r.error ? t('io.failed', { error: r.error }) : t('io.imported', r)) + why;
  quickChanged(null);
}
$('importAppend').addEventListener('click', () => doImport('append'));
const renderImportReplace = () => { const b = $('importReplace'); b.textContent = t(b.dataset.armed === '1' ? 'io.replace.again' : 'io.replace'); };
$('importReplace').addEventListener('click', () => {
  const b = $('importReplace');
  if (b.dataset.armed !== '1') {
    b.dataset.armed = '1';
    renderImportReplace();
    setTimeout(() => { b.dataset.armed = ''; renderImportReplace(); }, 3000);
    return;
  }
  b.dataset.armed = '';
  renderImportReplace();
  doImport('replace');
});

// ---------- one shortcut: name, keys or text ----------
const qfSheet = $('quickFormSheet');
const qform = $('quickForm');
const qfKey = $('qfKey');
const COMMON_KEYS = ['enter', 'escape', 'tab', 'space', 'backspace', 'left', 'up', 'down', 'right'];
let qf = { id: null, kind: 'keys', mods: new Set(), key: 'enter' };

function renderKeyOptions() {
  qfKey.textContent = '';
  for (const g of KEY_GROUPS) {
    const og = document.createElement('optgroup');
    og.label = g.label;
    for (const k of g.keys) {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = k.length > 1 && keyLabel(k) !== k ? t('key.option', { label: keyLabel(k), key: k }) : keyLabel(k);
      og.append(o);
    }
    qfKey.append(og);
  }
  qfKey.value = qf.key;
}
for (const m of MODIFIERS) {
  const b = el('button', '', m.symbol);
  b.type = 'button';
  b.dataset.pick = m.id;
  b.setAttribute('aria-label', m.name);
  b.setAttribute('aria-pressed', 'false');
  b.addEventListener('click', () => { if (qf.mods.has(m.id)) qf.mods.delete(m.id); else qf.mods.add(m.id); renderQuickForm(); });
  $('modPicks').append(b);
}
for (const k of COMMON_KEYS) {
  const b = el('button', '', keyLabel(k));
  b.type = 'button';
  b.dataset.key = k;
  b.setAttribute('role', 'radio');
  b.addEventListener('click', () => { qf.key = k; renderQuickForm(); });
  $('keyPicks').append(b);
}
qfKey.addEventListener('change', () => { qf.key = qfKey.value; renderQuickForm(); });
for (const b of $('qfKind').querySelectorAll('[data-kind]')) b.addEventListener('click', () => { qf.kind = b.dataset.kind; renderQuickForm(); });
for (const id of ['qfLabel', 'qfTextInput', 'qfEnter']) $(id).addEventListener('input', () => renderQuickForm());

function qfValue() {
  const label = $('qfLabel').value;
  if (qf.kind === 'text') return { kind: 'text', label, text: $('qfTextInput').value, enter: $('qfEnter').checked };
  return { kind: 'keys', label, key: qf.key, mods: MODIFIERS.map((m) => m.id).filter((m) => qf.mods.has(m)) };
}
function openQuickForm(it) {
  if (it && it.kind === 'bad') it = { id: it.id, ...formFrom(it.raw) };
  qf = { id: it ? it.id : null, kind: it ? it.kind : 'keys', mods: new Set(it && it.kind === 'keys' ? it.mods : []), key: it && it.kind === 'keys' ? it.key : 'enter' };
  // only a name Ray gave is filled in; the automatic one (Copy, Interrupt…) is the placeholder, so changing the keys
  // does not leave the old name on the button, and a built-in keeps following the language
  $('qfLabel').value = it && it.label ? it.label : '';
  $('qfLabel').placeholder = it ? view(it).label : t('qf.name.placeholder');
  $('qfTextInput').value = it && it.kind === 'text' ? textOf(it) : '';
  $('qfEnter').checked = it && it.kind === 'text' ? !!it.enter : true;
  $('qfMsg').textContent = '';
  qfKey.value = qf.key;
  qfSheet.hidden = false;
  renderQuickForm();
}
/** A turned-off saved entry, as far as the form can show it (it is checked again on 儲存). */
function formFrom(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const label = typeof r.label === 'string' ? r.label : '';
  if (r.kind === 'text' || typeof r.text === 'string') return { kind: 'text', label, text: typeof r.text === 'string' ? r.text : '', enter: r.enter === true };
  const key = typeof r.key === 'string' && ALL_KEYS.includes(r.key.toLowerCase()) ? r.key.toLowerCase() : 'enter';
  return { kind: 'keys', label, key, mods: Array.isArray(r.mods) ? r.mods.filter((m) => MODIFIERS.some((x) => x.id === m)) : [] };
}
function renderQuickForm() {
  $('qfTitle').textContent = t(qf.id ? 'qf.edit' : 'qf.new');
  for (const b of $('qfKind').querySelectorAll('[data-kind]')) b.setAttribute('aria-checked', String(b.dataset.kind === qf.kind));
  $('qfKeys').hidden = qf.kind !== 'keys';
  $('qfText').hidden = qf.kind !== 'text';
  for (const b of $('modPicks').querySelectorAll('[data-pick]')) b.setAttribute('aria-pressed', String(qf.mods.has(b.dataset.pick)));
  for (const b of $('keyPicks').querySelectorAll('[data-key]')) b.setAttribute('aria-checked', String(b.dataset.key === qf.key));
  if (qfKey.value !== qf.key) qfKey.value = qf.key;
  const v = qfValue();
  $('qfPreview').textContent = v.kind === 'keys' ? t('qf.preview.keys', { combo: comboLabel(v) }) : t(v.enter ? 'qf.preview.textEnter' : 'qf.preview.text');
  $('qfDelete').hidden = !qf.id;
}
qform.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = qfValue();
  const wasNew = !qf.id;
  const r = qf.id ? quick.update(qf.id, v) : quick.add(v);
  if (typeof r === 'string') { $('qfMsg').textContent = r; return; }
  qfSheet.hidden = true;
  quickChanged(wasNew ? t('qe.added', { label: view(r).label }) : '');
});
$('qfCancel').addEventListener('click', () => { qfSheet.hidden = true; });
$('qfDelete').addEventListener('click', () => {
  const it = quick.get(qf.id);
  qfSheet.hidden = true;
  if (it) removeQuick(it);
});

// ---------- the round buttons' keyboard, ⌄, full screen ----------
function toggleKeyboard(e) {
  e.preventDefault();
  if (document.activeElement === input) input.blur();
  else {
    appEl.classList.add('typing'); // shows the box before focusing it
    input.focus();
  }
  updateLayout();
}
// touchend (not touchstart): iOS only opens the keyboard for focus() inside a user-activation event.
$('btnKeyboard').addEventListener('touchend', toggleKeyboard, { passive: false });
$('btnKeyboard').addEventListener('click', (e) => { if (e.detail === 0 || !('ontouchstart' in window)) toggleKeyboard(e); });
tap($('kbdClose'), () => { input.blur(); updateLayout(); });
const fsEnabled = document.fullscreenEnabled || document.webkitFullscreenEnabled;
if (fsEnabled) {
  // Only where the Fullscreen API really works (Android, iPad); iPhone Safari has none (D-16, S-109).
  $('fullscreenBtn').hidden = false;
  $('fullscreenBtn').addEventListener('click', () => {
    const d = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (d.requestFullscreen || d.webkitRequestFullscreen).call(d);
  });
}

// ---------- typing ----------
const input = $('input');
const sendBtn = $('sendBtn');
const modeBtn = $('modeBtn');
const inputLog = new InputLog();
// Live text waits while the Mac is still typing the previous piece, then goes as one (PKM-4); never while offline.
const live = new LiveTyping({
  read: () => input.value,
  send: applyOps,
  // SOFA-6: an ack that never comes must not hold the typing forever (卡住): after 3 s the next piece goes anyway
  canSend: (force) => link.state === 'ready' && (force || link.inFlight === 0 || stalled()),
});
function stalled() {
  const stuck = link.oldestPendingMs > 3000;
  if (stuck) inputLog.add('stall', { len: link.inFlight });
  return stuck;
}

function applyTypingSettings() {
  const live = settings.mode === 'live';
  modeBtn.textContent = t(live ? 'mode.live' : 'mode.buffer');
  appEl.classList.toggle('buffer', !live);
  // Live: ⏎ (Enter on the Mac, like 4.5's ⏎ cell next to the box); Batch: 送出 (the draft goes as one text)
  sendBtn.textContent = live ? '⏎' : t('input.send');
  sendBtn.setAttribute('aria-label', t(live ? 'input.enter.aria' : 'input.send'));
  input.setAttribute('autocorrect', settings.autocorrect ? 'on' : 'off');
  input.setAttribute('autocomplete', settings.autocorrect ? 'on' : 'off');
  input.setAttribute('enterkeyhint', live ? 'enter' : 'send');
  // short enough for one line in the half-width box (a wrapped placeholder makes the box, and the page, taller)
  input.placeholder = t(live ? 'input.placeholder.live' : 'input.placeholder.buffer');
  updateLayout();
}

function autosize() {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 110) + 'px';
}

function applyOps(ops, at = Date.now()) {
  if (!ops) return;
  inputLog.add('send', { ops });
  const shortcut = ops.backspaces === 0 ? shortcutFromInsert(ops.insert, armedList()) : null;
  if (shortcut) {
    // ⌘ armed + typed "c" → ⌘C; take the letter back out of the box.
    const keep = input.value.slice(0, input.value.length - ops.insert.length);
    input.value = keep;
    live.mirror.sent = keep;
    link.sendReliable({ t: 'key', k: shortcut.k, mods: shortcut.mods, at });
    clearArmed();
    queueMicrotask(() => commitLive('shortcut'));   // ⌘A, ⌘V… move the Mac's cursor too (SOFA-6)
    return;
  }
  if (ops.backspaces > 0) {
    let n = ops.backspaces;
    while (n > 0) {
      const chunk = Math.min(n, 200);
      link.sendReliable({ t: 'key', k: 'backspace', n: chunk, at });
      n -= chunk;
    }
  }
  if (ops.insert) link.sendReliable({ t: 'text', s: ops.insert, at });
}

const clip = (s) => (s == null ? s : s.slice(0, 24));

// Text that was just sent must never go out again (I-24): the guard takes it back out if iOS puts it back into the
// box, `lastSeen` is the box value the guard compares against (updated whenever it is not mid-composition).
const guard = new ClearedTextGuard();
let lastSeen = '';
function checkGhost() {
  const fixed = guard.check(lastSeen, input.value);
  if (fixed !== null) {
    inputLog.add('ghost', { len: input.value.length - fixed.length, tail: input.value.slice(-16) });
    input.value = fixed;
    queueMicrotask(updateLayout);
    autosize();
    note(() => t('note.ghost'), 5000);
  }
  lastSeen = input.value;
}
// Text can come back without any event (S2/S4 in tools/pkm33-send-clear.mjs): look again a few times a second,
// only while something was just sent (until the keyboard next closes).
setInterval(() => {
  if (guard.text && !live.composing) checkGhost();
}, 400);
/** Empty the box after `sent` went to the Mac; the Mac keeps it, the phone must not send it again. */
function clearSent(sent) {
  input.value = '';
  updateLayout();
  live.reset();
  guard.cleared(sent);
  lastSeen = '';
  autosize();
}

/**
 * SOFA-6 (Ray, 2026-10-29): in live mode the box only mirrors the Mac while the Mac's text cursor is where the typing left
 * it. A click, a key, a gesture, the cursor pad, closing the keyboard or leaving the page can move it — Ray clicks the
 * Mac app's own send button with the trackpad instead of pressing Enter — so each of them ends the piece: what is
 * still waiting goes to the Mac first, then the box is emptied and the next diff starts from nothing. Before, the old
 * text stayed in the box, and the next edit in it (a tap in the middle of it, iOS's space-bar cursor, a candidate
 * replacing a word) sent ⌫ and part of the old text again, into whatever was in front by then (跳出之前的字).
 * Never while the input method is still composing (emptying the box under an open IME brings the marked text back):
 * then the box is emptied when the composition ends. Text the Mac has not got (link down) stays in the box.
 * 整段 mode: the box is a draft that has not been sent; it stays.
 * Returns true when something was cleared.
 */
let commitAfterComposition = null;
function commitLive(reason) {
  if (settings.mode !== 'live') return false;
  if (live.composing) { commitAfterComposition = reason; return false; }
  checkGhost();
  live.flush(true);
  if (!input.value || live.dirty) return false;
  inputLog.add('commit', { type: reason, len: input.value.length });
  clearSent(input.value);
  return true;
}

/**
 * The keyboard closed (送出 button, tap elsewhere, app switch) while the input method was composing. iOS commits the
 * marked text then, but its compositionend and input may come after the blur — or not at all, and the phone then
 * waited for a composition end that never came (卡住). Wait for them up to 300 ms, accepting their input although
 * the box no longer has focus; after that, take the box as it is.
 */
let closing = null;
function closeComposition(fn, why) {
  if (!live.composing) { fn(); return; }
  if (closing) clearTimeout(closing.timer);
  inputLog.add('comp-closing', { type: why });
  closing = { fn, timer: setTimeout(() => finishComposition('timeout'), 300) };
}
function finishComposition(why) {
  const c = closing;
  closing = null;
  if (c) clearTimeout(c.timer);
  if (live.composing) {
    inputLog.add('comp-force', { type: why, len: input.value.length });
    live.mirror.composing = false;
  }
  if (c) c.fn();
  flushQuickAfterComposition();
}

input.addEventListener('focus', updateLayout);
// after the other input handlers (which may put the box back, I-24): queued, so `draft` sees the final value
input.addEventListener('input', () => queueMicrotask(updateLayout));
input.addEventListener('blur', () => {
  updateLayout();
  inputLog.add('blur', { len: input.value.length });
  checkGhost();
  // Live: closing the keyboard (tapping elsewhere, switching apps) ends the piece — sent, box emptied (SOFA-6). Only
  // once the keyboard is gone: emptying the box while iOS dictation still listened made it write its sentence back
  // (I-21). The guard stays on after such a clear, so text iOS puts back now is not sent either.
  if (settings.mode === 'live') {
    if (live.composing) closeComposition(() => { if (!commitLive('blur')) guard.forget(); }, 'blur');
    else if (!commitLive('blur')) guard.forget();
  } else if (!closing) {
    guard.forget();   // keyboard gone: no dictation or input method session can put anything back now
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && settings.mode === 'live') { checkGhost(); commitLive('hidden'); }
});
input.addEventListener('compositionstart', () => {
  inputLog.add('compstart', { len: input.value.length });
  // Live: what is being composed goes to the Mac once chosen; a shortcut's ⏎ still waiting must not come first
  if (settings.mode === 'live') link.touch();
  checkGhost();
  if (settings.mode === 'live') live.compositionStart();
  else live.mirror.compositionStart();
});
let compEnding = false;
input.addEventListener('compositionend', (e) => {
  inputLog.add('compend', { data: clip(e.data), len: input.value.length });
  compEnding = true;
  // Let the final input event land first, then send once.
  setTimeout(() => {
    compEnding = false;
    if (settings.mode === 'live') { live.mirror.composing = false; checkGhost(); live.compositionEnd(); }
    else { live.mirror.composing = false; checkGhost(); }
    if (closing) finishComposition('compend');
    // a click / key came while composing: the piece ends now that the chosen characters are on the Mac (SOFA-6)
    if (commitAfterComposition && !live.composing) { const r = commitAfterComposition; commitAfterComposition = null; commitLive(r); }
    flushQuickAfterComposition();
  }, 0);
});
/**
 * iOS undo / redo in the box (shake, three-finger swipe or double tap — the same fingers that switch windows on the
 * pad — or ⌘Z on a keyboard) put text that was already sent and cleared back into the box, and it went to the Mac
 * again, into whatever window was in front by then (PKM-4, reproduced in the Simulator). The Mac never mirrors an
 * undo anyway, so the box has none: ⌘Z for the Mac is on the key row.
 */
const isHistory = (e) => e.inputType === 'historyUndo' || e.inputType === 'historyRedo';
function undoBlocked(e) {
  inputLog.add('undo-blocked', { type: e.inputType, len: input.value.length });
  note(() => t('note.undo'), 5000);
}
input.addEventListener('input', (e) => {
  // Live: typed text goes out soon (some only after a short wait): a shortcut's ⏎ still waiting must not follow it
  if (settings.mode === 'live') link.touch();
  autosize();
  inputLog.add('input', { type: e.inputType, data: clip(e.data), len: input.value.length, comp: e.isComposing, tail: input.value.slice(-16) });
  if (isHistory(e) || (document.activeElement !== input && !closing)) {
    // undo/redo that could not be cancelled, or text arriving while the keyboard is closed (nobody typed it):
    // put the box back the way it was, send nothing
    if (!isHistory(e)) inputLog.add('ghost-blurred', { len: input.value.length });
    else undoBlocked(e);
    input.value = lastSeen;
    autosize();
    return;
  }
  // An input that is not part of a composition, while a composition looked open and no compositionend is on its way:
  // the compositionend was lost. Without this the phone kept waiting for it and sent nothing more (卡住, SOFA-6).
  if (live.composing && !e.isComposing && !compEnding && !/Composition/.test(e.inputType || '')) {
    inputLog.add('comp-heal', { type: e.inputType });
    live.mirror.composing = false;
  }
  if (e.isComposing || live.composing) return;
  checkGhost();
  if (settings.mode === 'live') live.input(false);
  flushQuickAfterComposition();   // a lost compositionend, healed above
});
function enterLive() {
  checkGhost();
  live.flush();
  const sent = live.sent;
  sendKey('enter');      // a key: the piece ends there (commitLive)
  clearSent(sent);       // and the guard keeps what was sent, for text iOS puts back (I-24)
}
input.addEventListener('beforeinput', (e) => {
  if (isHistory(e)) { e.preventDefault(); undoBlocked(e); return; }
  const isEnter = e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph';
  if (!isEnter || e.isComposing || live.composing) return;
  e.preventDefault();
  if (settings.mode === 'live') enterLive();
  else sendBuffered();
});
input.addEventListener('keydown', (e) => {
  if (e.isComposing || live.composing) return;
  if (e.key === 'Backspace' && input.value === '' && settings.mode === 'live') {
    e.preventDefault();
    live.flush();
    sendKey('backspace');
  }
  // Some Android keyboards send Enter only as keydown.
  if (e.key === 'Enter' && e.keyCode === 13 && settings.mode === 'live' && !e.shiftKey) {
    e.preventDefault();
    enterLive();
  }
});

function sendBuffered() {
  checkGhost();
  const text = input.value;
  if (link.state !== 'ready') {
    // never kept for later (D-30): the text stays here, Ray presses 送出 again once the dot is green
    if (text) note(() => t('note.bufferOffline'), 5000);
    return;
  }
  // Review 4: while the last text waits for the Mac, 送出 waits too — an empty box would send ⏎ alone (the Mac's old
  // draft with it, even if that text is refused), and a second text would race the first one's ⏎
  if (batchWaiting) {
    note(() => t('note.batch.wait'), 4000);
    return;
  }
  const enter = settings.enterAfter;   // what Ray asked for when sending, whatever the setting is when the ack comes
  if (!text) {
    if (enter) link.sendReliable({ t: 'key', k: 'enter', mods: [], at: Date.now() });
    haptic();
    return;
  }
  // SOFA-14 review 3: ⏎ only once the Mac acked the text, on this connection, with nothing sent in between — like a
  // text shortcut. The draft leaves the box now (as before); when the text did not go out it comes back.
  const session = link.session;
  const pending = link.sendAcked({ t: 'text', s: text, at: Date.now() });
  const id = pending.id;   // review 6: the id this text got — never another message's
  if (id == null) {
    // it could not go (the socket was closing while the dot still showed ready): the draft simply stays in the box,
    // and no id is kept for it
    note(() => t('note.bufferOffline'), 5000);
    return;
  }
  const seq = link.outSeq;
  batchSent.set(id, { text, closed: false });   // review 5: recovered at most once, whatever reports it first
  batchWaiting = true;
  clearSent(text);
  haptic();
  pending.then((r) => {
    batchWaiting = false;
    if (!r.ok) {
      if (r.err === 'closed') { const e = batchSent.get(id); if (e) e.closed = true; return; }   // the reconnect tells
      recoverDraft(id, r.err, r.why);
      return;
    }
    batchSent.delete(id);
    if (!enter) return;
    if (link.session !== session || link.state !== 'ready') return;
    if (link.outSeq !== seq) { note(() => t('note.batch.enterCancelled'), 6000); return; }
    link.sendReliable({ t: 'key', k: 'enter', mods: [], at: Date.now() }, { chain: true });
  });
}
let batchWaiting = false;

/**
 * Batch texts sent and not known to be typed, by message id (review 5). A refusal, a 'late' ack (which the link also
 * reports as 'undelivered'), a timeout and the reconnect's report all come here: the first one recovers the draft,
 * the others find nothing. An entry whose connection closed waits for the reconnect; one the Mac did type (no report)
 * is let go once the new connection's report is in.
 */
const batchSent = new Map();
const batchRecovered = new Set();   // ids already recovered: a later report of the same id (a reconnect after a timeout) is ignored
function recoverDraft(id, err, why) {
  const e = batchSent.get(id);
  if (!e) return false;
  batchSent.delete(id);
  batchRecovered.add(id);
  batchDraftBack(e.text, err, why);
  return true;
}

/**
 * A Batch text that did not go out (refused) or may not have (no answer: 'timeout'): back in the box if it is empty
 * in Batch mode; else kept whole (review 4), and「取回草稿」puts it back later — never lost to a short note.
 */
function batchDraftBack(text, err, why) {
  const unsure = err === 'timeout';
  // review 6: this note replaces the ack's; when the Mac's clipboard could not be put back either, it says so too
  const clip = why === 'clipboard-lost' ? () => ' ' + t('note.mac.clipboardNotBackAlso') : () => '';
  if (settings.mode !== 'live' && !input.value) {
    putDraft(text);
    note(() => t(unsure ? 'note.batch.timeoutBack' : 'note.batch.back') + clip(), 9000);
  } else {
    keepDraft(text);
    note(() => t(unsure ? 'note.batch.keptUnsure' : 'note.batch.kept') + clip(), 9000);
  }
}

function putDraft(text) {
  input.value = text;
  lastSeen = text;
  guard.forget();
  autosize();
  updateLayout();
}

// Drafts kept whole (review 4): a refused / unanswered Batch text, or one the reconnect reports, while the box already
// had new text. Kept for this tab (a reload after the Mac updates included); 「取回草稿」 shows in Batch mode.
const draftBackBtn = $('draftBack');
const keptDrafts = (() => { try { const a = JSON.parse(sessionStorage.getItem('pkm.keptDrafts') || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; } catch { return []; } })();
function saveKept() { try { sessionStorage.setItem('pkm.keptDrafts', JSON.stringify(keptDrafts)); } catch { /* private mode: this page only */ } }
function keepDraft(text) {
  keptDrafts.push(text);
  saveKept();
  renderDraftBack();
}
function renderDraftBack() {
  draftBackBtn.hidden = !keptDrafts.length || settings.mode === 'live';
  draftBackBtn.textContent = t('draft.back', { n: keptDrafts.length });
}
// review 5: every kept draft at once, in the order they were written, in front of what is in the box (written after
// them); nothing is sent. (One at a time, each in front, gave B A C.)
tap(draftBackBtn, () => {
  if (settings.mode === 'live' || !keptDrafts.length) return;
  const text = keptDrafts.splice(0).join('');
  saveKept();
  putDraft(text + input.value);
  renderDraftBack();
  note(() => t('note.draft.back'), 4000);
});
// The 送出 button also closes the keyboard first: that ends iOS dictation, so it cannot put the text back (I-24).
// While the input method is composing, the characters picked are only in the box once it has committed them: wait for
// that (SOFA-6). Before, the button sent the marked Zhuyin (ㄋㄧˇ) and lost the character.
tap(sendBtn, () => {
  if (settings.mode === 'live') { sendKey('enter'); haptic(); return; }   // the keyboard stays up
  const composing = live.composing;
  if (document.activeElement === input) input.blur();
  if (composing) closeComposition(() => { sendBuffered(); guard.forget(); }, 'send');
  else sendBuffered();
});

// ---------- cursor pad (SOFA-6) ----------
// iOS's own space-bar cursor only moves the cursor inside the phone's box, which the Mac never sees: this pad moves the
// Mac's text cursor with arrow keys instead (js/caret.js). Starting it ends the typed piece first (commitLive), like
// any other key. Each press is one unacked `caret` message (at most 30 a second; the Mac only takes ←→↑↓ with ⇧ / ⌥).
// SOFA-8: one element; SOFA-14: put by renderQuick() where its item is in the shortcut row.
const caretPadEl = document.createElement('div');
caretPadEl.id = 'caretPad';
caretPadEl.className = 'caret-pad';
caretPadEl.setAttribute('role', 'slider');
caretPadEl.setAttribute('aria-label', t('caret.aria'));
const caretLabel = document.createElement('span');
caretLabel.id = 'caretLabel';
caretPadEl.append(caretLabel);
function renderCaret() {
  const on = caretPad.active;
  caretPadEl.classList.toggle('active', on);
  caretPadEl.classList.toggle('selecting', caretPad.selecting);
  $('caretSelect')?.setAttribute('aria-pressed', String(caretPad.sticky));
  caretLabel.textContent = t(!on ? (caretPad.sticky ? 'caret.idle.select' : 'caret.idle') : caretPad.selecting ? 'caret.selecting' : 'caret.moving');
}
const caretPad = new CaretPad({
  press: (p) => { link.send({ t: 'caret', k: p.k, mods: p.mods, n: 1 }); inputLog.add('caret', { data: (p.mods.length ? p.mods.join('+') + '+' : '') + p.k }); },
  onMode: (on) => {
    if (on) { textFirst(); commitLive('caret'); }
    renderCaret();
  },
  onSelect: renderCaret,
  buzz: haptic,
});
let caretTouch = null;   // the finger that drags
caretPadEl.addEventListener('touchstart', (e) => {
  e.preventDefault();   // keeps the keyboard up; no text selection or callout
  for (const t of e.changedTouches) {
    if (caretTouch === null) { caretTouch = t.identifier; caretPad.start(t.clientX, t.clientY); } else caretPad.secondTap();
  }
}, { passive: false });
caretPadEl.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) if (t.identifier === caretTouch) caretPad.move(t.clientX, t.clientY);
}, { passive: false });
const caretLift = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === caretTouch) { caretTouch = null; caretPad.end(); }
  }
};
caretPadEl.addEventListener('touchend', (e) => { e.preventDefault(); caretLift(e); }, { passive: false });
caretPadEl.addEventListener('touchcancel', caretLift);
// A second finger anywhere on the screen while dragging: select. Its whole touch is kept from the rest of the page,
// so it does not also click or start a gesture on the trackpad.
const swallowed = new Set();
document.addEventListener('touchstart', (e) => {
  if (caretTouch === null || e.target.closest?.('#caretPad')) return;
  e.preventDefault();
  e.stopPropagation();
  for (const t of e.changedTouches) swallowed.add(t.identifier);
  caretPad.secondTap();
}, { capture: true, passive: false });
for (const type of ['touchmove', 'touchend', 'touchcancel']) {
  document.addEventListener(type, (e) => {
    const ids = [...e.changedTouches].map((t) => t.identifier);
    if (!ids.length || !ids.every((id) => swallowed.has(id))) return;
    e.preventDefault();
    e.stopPropagation();
    if (type !== 'touchmove') for (const id of ids) swallowed.delete(id);
  }, { capture: true, passive: false });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { caretTouch = null; caretPad.end(); } });
renderQuick();
// 4.5.x → 5.0, said once: what happened to the rows (js/quick.js fromV45; 4.5's saved data stays as it was)
$('quickAdopt').addEventListener('click', () => { quick.adopt(); quickChanged(quick.error ? null : t('qe.adopted')); });
if (quick.damaged) note(() => t(quick.damaged === 'newer' ? 'note.quick.newer' : 'note.quick.damaged'), 10000);
else if (quick.migrated === 'failed') note(() => t('note.migrated.quick.failed'), 10000);
else if (quick.disabled) note(() => t('note.quick.disabled', { n: quick.disabled }), 10000);
else if (quick.error) note(() => quick.error, 8000);
else if (quick.migrated === 'kept') note(() => t('note.migrated.quick.kept'), 10000);
else if (quick.migrated === 'default') note(() => t('note.migrated.quick.default'), 9000);

let discardArmed = 0;
stripButton(modeBtn, { onTap: () => {
  checkGhost();
  if (settings.mode === 'live') {
    // what was typed in live mode is already on the Mac (or goes now); it must not be sent again by 送出
    live.flush();
    if (input.value) clearSent(input.value);
  } else if (input.value.trim()) {
    // 整段 → 即時 never sends what is in the box (v2 did, I-24). Ask once; a second tap throws it away.
    if (Date.now() > discardArmed) {
      discardArmed = Date.now() + 6000;
      note(() => t('note.modeDiscard'), 6000);
      return;
    }
    input.value = '';
    lastSeen = '';
    autosize();
    note(() => t('note.modeDiscarded'));
  }
  discardArmed = 0;
  settings.mode = settings.mode === 'live' ? 'buffer' : 'live';
  saveSettings();
  live.reset();
  applyTypingSettings();
  renderDraftBack();
} });

// ---------- settings sheet ----------
const settingsSheet = $('settingsSheet');
const sliders = { sens: 'sensOut', accel: 'accelOut', scroll: 'scrollOut' };
const toggles = ['reverse', 'lefty', 'longPress', 'threeFinger', 'pinch', 'navFlick', 'hapticsOn', 'autocorrect', 'enterAfter'];

function applyAll() {
  applyGestureSettings();
  applyTypingSettings();
  renderDraftBack();
  appEl.classList.toggle('lefty', !!settings.lefty);
}

$('settingsBtn').addEventListener('click', () => {
  for (const [k, out] of Object.entries(sliders)) {
    $(k).value = settings[k];
    $(out).textContent = Number(settings[k]).toFixed(2);
  }
  for (const k of toggles) $(k).checked = !!settings[k];
  settingsSheet.hidden = false;
});
for (const [k, out] of Object.entries(sliders)) {
  $(k).addEventListener('input', () => {
    settings[k] = Number($(k).value);
    $(out).textContent = settings[k].toFixed(2);
    saveSettings();
    applyAll();
  });
}
for (const k of toggles) {
  $(k).addEventListener('change', () => {
    settings[k] = $(k).checked;
    saveSettings();
    applyAll();
  });
}
$('closeSettings').addEventListener('click', () => { settingsSheet.hidden = true; });
// Input log (PKM-3-1): rendered when opened; selecting is enough to copy on iOS (no clipboard API on http).
const inputLogText = $('inputLogText');
const renderInputLog = () => { inputLogText.value = inputLog.text() || t('set.log.empty'); };
$('inputLogBox').addEventListener('toggle', () => { if ($('inputLogBox').open) renderInputLog(); });
$('inputLogSelect').addEventListener('click', () => { renderInputLog(); inputLogText.focus(); inputLogText.select(); inputLogText.setSelectionRange(0, inputLogText.value.length); });
$('inputLogClear').addEventListener('click', () => { inputLog.clear(); renderInputLog(); });
$('forgetBtn').addEventListener('click', () => {
  link.forget();
  settingsSheet.hidden = true;
  link.stop();
  link.connect();
});

// ---------- language and theme (SOFA-10) ----------
function renderPrefs() {
  for (const b of $('langSeg').querySelectorAll('[data-lang]')) b.setAttribute('aria-checked', String(b.dataset.lang === prefs.lang()));
  for (const b of $('themeSeg').querySelectorAll('[data-theme-choice]')) b.setAttribute('aria-checked', String(b.dataset.themeChoice === prefs.theme()));
}
/** Every text on the page in the current language: the markup's, then everything drawn from code. */
function relabel() {
  setLang(prefs.currentLang());
  translate(document);
  renderHost();
  renderBanner();
  renderDraftBack();
  renderVersionLine();
  renderMacStatus();
  renderLock();
  applyTypingSettings();
  caretPadEl.setAttribute('aria-label', t('caret.aria'));
  renderQuick();
  renderKeyOptions();
  renderImportReplace();
  renderRtt();
  if (pairMsgText) pairMsg.textContent = pairMsgText();
  if (!quickSheet.hidden) renderQuickEditor();
  if (!qfSheet.hidden) renderQuickForm();
  if ($('inputLogBox').open) renderInputLog();
  renderPrefs();
}
// Applied at once, without a reload: the link and what is typed stay as they are.
for (const b of $('langSeg').querySelectorAll('[data-lang]')) b.addEventListener('click', () => { prefs.setLang(b.dataset.lang); relabel(); });
for (const b of $('themeSeg').querySelectorAll('[data-theme-choice]')) b.addEventListener('click', () => { prefs.setTheme(b.dataset.themeChoice); renderPrefs(); });
window.addEventListener('languagechange', () => { if (prefs.lang() === 'auto') { prefs.refreshLang(); relabel(); } });

// ---------- lifecycle ----------
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    link.touch();   // review 4: Ray left the page (and the Mac lets go of the buttons): no ⏎ still waiting follows
    link.send({ t: 'release_all' });
    releaseLocalState();
  } else {
    link.reconnectNow();
  }
});
window.addEventListener('pagehide', () => link.send({ t: 'release_all' }));
document.addEventListener('gesturestart', (e) => e.preventDefault()); // iOS pinch-zoom

applyAll();
relabel();
// SOFA-12: the Batch draft that was in the box when the page reloaded to follow the Mac app
if (followMark) {
  try {
    const draft = sessionStorage.getItem('pkm.followDraft');
    sessionStorage.removeItem('pkm.followDraft');
    if (draft && settings.mode === 'buffer' && !input.value) { input.value = draft; autosize(); updateLayout(); }
  } catch { /* nothing kept */ }
}
prefs.ready();
link.connect();
