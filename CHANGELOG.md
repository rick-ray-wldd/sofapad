# Changelog

[README](README.md) · [繁體中文 README](README.zh-TW.md) · Development records (Chinese): [`process/`](process/)

## 5.0.0 (2026-12-27)

**The phone page laid out like a TV remote, and shortcuts you set up on the phone.** Portrait: the Mac's name and ⚙︎,
one big trackpad, four round buttons with small captions (left click, right click, drag lock, typing) and one row of
shortcuts with a visible "✎ Edit" fixed at its end. Typing: Live/Batch, the box and ⏎ (Send in Batch) right above the
keyboard, the shortcut row under them; the Mac's name and ⌄ float in the trackpad's top corners, so the trackpad is
larger than in 4.5.2 (keyboard up, Safari tab: 109,550 px² against 100,786; `tools/touch-area.mjs`, both versions
in the same replay). Landscape: the same buttons in a column beside the trackpad. Counted on a 393×852 page, controls
you can see / characters of visible text: portrait 14 / 144 → 12 / 66, landscape 37 / 175 → 14 / 75, portrait
keyboard up 13 / 30 → 11 / 25.

**One shortcut row instead of three rows, a ⌘ panel and custom shortcuts** (`web/js/quick.js`). An item is a key
combination, a text, or a text followed by Enter; the cursor pad, ⇧ Select and ⌘ ⌥ ⌃ ⇧ are items too. Add, change,
rename, reorder (≡ drag), delete with undo, restore defaults, export / import (4.x exports accepted), all on the
phone; saved in localStorage `pkm.quick`. Defaults for AI tools: Send ⏎, New line ⇧⏎, Stop esc, Interrupt ⌃C,
Continue ("continue" + Enter), /command ("/"), Previous ↑, the cursor pad. The list adds, one by one or all at once,
the AI set, 4.5.2's editing keys (⌘C ⌘V ⌘X ⌘Z ⇧⌘Z ⌘A ← ↑ ↓ →), 4.5.2's whole rows, and the keys and shortcuts 4.5's
row editor offered (not every key the Mac's KeyMap has: Caps Lock is not in the list).

**From 4.5.x**: on first start the saved rows become the new row. Rows never changed: the AI set, then your own
shortcuts. Rows changed: every cell of the text row, the key row and the landscape panel in that order, once each,
then own shortcuts that were in no row. A repeat is the same keys without a name of its own or under the same name;
the same keys under another name (an own "我的 Esc" next to Stop) is a second button. `pkm.layout`, `pkm.shortcuts`
and `pkm.keyrow` are read and never written, so the 4.5 data stays as it was; a note says once what happened. 4.5
data that cannot be read gives the default row (said once), never a page that does not start. The page follows the
Mac app both ways: a 4.5.2 Mac app brings back the 4.5.2 page with its rows (`tools/sofa14-mixed.mjs`, a dry-run test
on one address).

Also: in Batch mode a draft keeps the text row on screen (Send is one tap away; an offline send shows its text
stays). The latency is in ⚙︎, and next to the Mac's name only when over 150 ms. Gesture help and full screen (where
the browser has it) moved into ⚙︎; landscape's collapsible side panel is gone (the trackpad already has about 63 %
of the width beside the column). Dark background is black. 42 unused dictionary keys removed.

**Text shortcuts and the saved row** (from a code review of the candidate): Enter after a text goes only once the Mac
acked that text, on the same connection — refused, not sent or the connection gone: no Enter, no "Sent", and the page
says so. A text shortcut tapped while the input method is still composing waits for the chosen characters. A text
shortcut is one line: no newline, tab or other control character (the Mac's typing mode turns \n and \t into real
Return / Tab, its paste mode does not). Form and import share one check (`problem()`): import takes SofaPad's own
exports of version 1 only, refuses `enter` that is not a boolean, a text over 2,000 or a name over 24 characters
(nothing cut), a letter without a modifier, and says why for each entry; replace only when every entry is good. A
saved row that cannot be read (damaged, or a newer version) is shown as the defaults and left as it is until "Use
this row" keeps a copy (`pkm.quick.bak`); a write the phone refuses (storage full) undoes the change and says so.
A Batch draft put back in the box (dropped connection, the reload that follows the Mac) brings its row and Send back
on screen. Drag lock on while typing: "Release" sits next to the Mac's name; typing sideways keeps the Mac's name
(reconnect) and ⌄.

**Second review** (of the candidate): text shortcuts run one at a time to their end (A text, A Enter, B text, B
Enter), and an Enter is dropped — with every shortcut still waiting — when anything else was sent between its text
and it (typing, a key, a click or tap on the pad). A shortcut waiting for the composition waits on its connection
only: dropped, and said, when the link stops being ready. A saved `pkm.quick` v1 is checked when read: an entry that
fails the check is turned off (⚠, never sent) and written back exactly as it was. Import checks type, content,
repeats, one cursor pad / select switch and room in memory first, says why for each entry, and writes once; "Use
this row" stays damaged until the row is really saved. A lone letter 4.5.2 saved can be renamed and exported and
imported; an empty row is a good backup to replace with; a built-in added back alone checks its dictionary text.

**Third review**: an Enter waiting for its text's ack is also dropped when Ray starts composing, types text the page
holds back for a moment (a QuickType word, dictation), or lets go of drag lock; and when no ack comes in 15 s
(`timeout`, said on the page; the next shortcut is not held up). Batch's automatic Enter goes only after the text's
ack on the same connection, with nothing sent in between; a text not sent comes back in the box. A saved row or an
import with a field of the wrong type (`{"kind":{"toString":0}}`) no longer stops the page or the import: every
field's type is checked before it is shown in a reason. A built-in is used only as what it is (a key built-in on a
text item is refused: it sent its dictionary key), through one resolution for check, cleaning and sending. A text or
name with half a surrogate pair (the Mac cannot read it, and answered without an id) is refused. Fixing a turned-off
entry checks room. An export keeps each built-in's `preset` and only Ray's own names (`own: true`), so a built-in
停止 next to Ray's own Esc named "Stop" goes out in English and replaces back as two buttons. Import shows every
entry's reason, not the first three.

**Fourth review**: while a Batch text waits for its ack, 送出 waits too (an empty box no longer sends ⏎ alone), and
the automatic Enter is what was asked when sending. A text acked by nobody in 15 s (`timeout`) also cancels the
shortcuts tapped before its fate was known (it may have been typed: "aaa" then "bbb" ⏎ would send "aaabbb"). A
refused or unanswered Batch text while the box has new text is kept whole (this tab, sessionStorage) behind "↩︎
取回草稿", which puts it back in front of the box; refused and unanswered are said apart. Leaving the page
(`release_all`) cancels an Enter still waiting, like letting go of drag lock. The page has no lookbehind or
`Object.hasOwn` any more: it needs Safari 14.1 (iOS 14.5), checked by `web/test/compat.test.mjs` (a scan, not a run).
The Mac's paste builds and checks the whole backup before every clear, treats the change count after its own clear as
its generation and writes nothing once another app has written, and tells the phone (`notice` `clipboard_lost`, at
its next ping) when the clipboard could not be put back after ⌘V.

**Fifth review**: a shortcut waiting for 注音 to finish keeps what it knew when tapped, so a text acked by nobody
meanwhile drops it too (the same as the shortcuts waiting in line). Batch drafts are kept by message id: a refusal, a
`late` ack, a timeout and the reconnect's report recover each draft once (a `late` draft put back in the box is not
kept a second time); 「取回草稿」 puts every kept draft back at once, in the order they were written, in front of the
box's text. The Mac's clipboard backup takes every format of every item or none (a format that cannot be read means
no paste), is checked against the change count read with it before the first clear, and when the write and the
put-back both fail the phone says the clipboard was not put back, as it does after a paste.

**Sixth review**: the reconnect's report is handled in one pass, in the order the messages were sent: a shortcut's
text then a Batch draft are kept as one draft in that order (a Batch draft already recovered is left out by its id).
`sendAcked` gives the id that message got; a Batch text that could not go (the socket closing while the dot was
still green) stays in the box and no id is recorded for it, so another message's report is not mistaken for it. A
Batch text refused with `why: clipboard-lost` comes back with a note that also says the clipboard was not put back. When a report names only Batch drafts sent before switching to 即時, they are kept for 「取回草稿」 and the live box
and what it still has to send stay as they are (seventh review); the box is cleared only when the report names live
typing or keys.

**The Mac app** (the only change there): when it knows a `text` or `key` did not go out — no Accessibility
permission, an event it could not make or that the end-to-end guard held back, a clipboard it could not write — the
ack is `ok: false` with `err: "permission"` or `err: "inject"` (and `why`), so no Enter follows. Third review: every
refusal (late, locked, too long, unknown key, permission, inject) joins the page's `skipped` list, which keeps its
latest 200 skipped or refused ids; a phone that logs in again is told the latest 50 of them. While a refused id is
still in that list, the same id again gets the same refusal, not `ok`; once it has dropped out, an old id sent again
counts as handled (`dup`) and its first answer is not known any more. A restart of the Mac app clears all of it — what
was handled, skipped or refused — so `boot` changes and the page reports to Ray every unacked message it has not already recovered (a Batch draft already put back or kept is left out by its id), saying the Mac restarted (never sends it again). A paste
makes and checks its clipboard item before clearing the clipboard; a failed write puts the old clipboard back, tries
again only while nothing else wrote to it, and says `clipboard-lost` (and logs it) when it could not. An ok ack still says only that the Mac sent the text on: it cannot see
whether the window in front took it. A text shortcut is one acked `text` message, Enter one acked `key`, as before.

`docs/INSTALL.md` names no version (`SofaPad-<version>-macOS.zip`): `tools/package.sh` writes this version into the
zip's copy and stops if another version's file name is left; `tools/release.sh` stops if the guide names one (the
GitHub notes link to it at the tag).

Tests: `web/test/quick.test.mjs` (28: defaults, messages, add / change / delete / undo / reorder / save, validation,
the list, export / import, 4.5.x conversion with old data byte for byte, more than 40 items, and both reviews'
cases); `tools/sofa14-remote.mjs` (51, in the page); `tools/sofa14-review.mjs` (both reviews' cases in the page, with
the connection routed through the test; `--web` runs them on another copy of the page, and they fail on the page
before each fix); `tools/sofa14-mixed.mjs` (4.5.2 and 5.0 apps and pages, both ways); `SOFA14Tests.swift`
(`TextPlanner`: a one-line text plans to the same characters with no key press, `\n` and `\t` to key presses; the
Mac's negative acks, a refusal kept per id, and the clipboard steps of a paste); `tools/test/macproc.test.mjs` (the
mixed test's process start / stop: an app that already ended, never started or ignores SIGTERM); `tools/e2e.mjs` makes its test keys in the new editor and `tools/e2e.sh` runs on a real Mac
with `PKM_E2E_TEXT_MODE=type` or `paste` — the probe pastes through an Edit menu (⌘V and ⌘A by key code, so 注音
does not hide them), logs every change of its text box, and saves the clipboard — at the end it puts it back only
over SofaPad's own item, and the checker requires SofaPad to have put it back first; every text's ack must show the
chosen way (`via`), and a text then Enter must show the Return key before the newline; the browser suites
follow the new controls. `tools/pkm31-keyrow.mjs`, `tools/sofa8-layout.mjs` and
`tools/pkm23-layout.mjs` tested 4.x's row editor and ⌘ panel and are retired; `tools/release.sh` runs
`tools/sofa14-remote.mjs` and `tools/sofa14-review.mjs` with the other browser suites.

## 4.5.2 (2026-11-19)

**A compatibility fix for the squeezed page when typing on an upright iPhone.** On an iPhone with an iOS 27 developer
beta (exact version unknown), tapping the text box showed the landscape layout in the top third of the screen: the
side panel and a narrow trackpad strip, "Tap here to type" broken onto a cut-off second line, the last key row cut in
half, and an empty band above the keyboard. Since 4.0 the viewport meta asked for `interactive-widget=resizes-content`,
which iOS used to ignore. WebKit has implemented the property (bug 259770; a maintainer's comment places it in the iOS
27.3 beta). If a browser honors `resizes-content`, the keyboard shrinks the layout viewport too, an upright phone's page
can become wider than tall (390×363 in the replay), and `@media (orientation: landscape)` matches. That matches the
screenshot, but it was not confirmed on the reported iPhone, and the empty band (about 98 pt more than the visible
area) is unexplained and not known to be gone. The page now asks for `resizes-visual`, the behaviour it was built
for: the keyboard shrinks only the visual viewport, which the page follows (D-14). Chrome on Android supports the
property from Chrome 108; there it now behaves the same way.

The keyboard check (`#app.kbd`, which drops the bottom safe area while the keyboard is up) compared the visual viewport
with `innerHeight`; iOS 27 Safari shrinks `innerHeight` with the visual viewport (iOS 27.0 simulator: 699 → 363), so it
never saw the keyboard. It now compares with the layout viewport, `documentElement.clientHeight`
(`web/js/viewport.js`). No change to the Mac app or the protocol.

Tests: `web/test/viewport.test.mjs` (the meta, the keyboard check with iOS 27 sizes); `tools/sofa13-typing.mjs` replays
the keyboard the way the browser handles the page's own meta, upright and in landscape (4.5.1: 9/14, the squeezed
landscape layout; 4.5.2: 14/14). The iOS 27.0 simulator (iPhone 17e, Zhuyin keyboard) does not implement
`interactive-widget` and drew 4.5.1 correctly; it shows 4.5.2 the same, with the keyboard now detected.

## 4.5.1 (2026-11-02)

**Signed with a Developer ID and notarized.** The release app is signed with the project's Developer ID Application
certificate (team 9B5Z3H3KLW), every part from the inside out (Sparkle's XPC services, Autoupdate and Updater.app, the
framework, then the app), with the hardened runtime and a secure timestamp. Apple's notary service accepted it and the
ticket is stapled to the app, so Gatekeeper lets a downloaded copy open after one "Open" click, also offline. macOS's
privacy settings now know SofaPad by its team and bundle id instead of the hash of its code: the Accessibility
permission has to be given once more after the update from 4.5.0 or older, and later updates keep it. The EdDSA key
and the feed are unchanged, so 4.5.0 updates itself to 4.5.1. No change to the app, the page or the protocol.

Docs: the release notes, the README (both languages) and `docs/INSTALL.md` say how a notarized release opens and when
the permission is needed again; `docs/RELEASING.md` §3 is how the release was made, including the Keychain prompt the
first time `codesign` uses the Developer ID key.

Tests: `tools/sofa12-update-e2e.mjs --new-identity "Developer ID Application: …"` signs the test 4.5.1 with that
identity and runs the update part alone: an ad-hoc 4.5.0 updates itself to a Developer ID 4.5.1 (20/20), and the test
now waits for the new app's own first log line. `tools/sofa12-follow.mjs` updates the Mac to the next two versions
after the source's own, not to a fixed 4.5.1 and 4.5.2.

## 4.5.0 (2026-11-01)

**SofaPad updates itself**, with Sparkle 2.10.0 (MIT, the one dependency, built in by SwiftPM and pinned in
`mac/Package.swift`). It checks at every launch and once a day; 檢查更新… (Check for Updates) in the menu checks now.
Sparkle's window shows the release notes (the English or Chinese half of `docs/release/<version>.md`, by the Mac's
language), downloads, checks the update and installs it, and SofaPad opens again. The feed is `appcast.xml` on the
latest GitHub release; the zip and the feed are both signed with SofaPad's EdDSA key, made with Sparkle's
`generate_keys` and kept in the login Keychain (public half: `tools/sparkle-public-key.txt`), and the app verifies the
zip before unpacking it and refuses a feed changed after signing. Updates are never installed without a click
(`SUAllowsAutomaticUpdates` off: with ad-hoc signing a silent update would also silently drop the Accessibility
permission). While a phone is connected, an update found by a check opens no window, which would take what the phone
types; the menu-bar icon gets a ↑ and the menu offers ⬆︎ 安裝新版本 …. The command-line runs (tests, `--no-ui`) have no
updater.

**The phone page follows the Mac app.** On every connection the Mac's `hello` carries its version and build; when they
differ from the page's, the page reloads itself (`web/js/follow.js`), keeping a Batch draft, and says it was updated.
At most two reloads for the same Mac version (a mark in the address, `?follow=n~version`, so it needs no storage);
then it stops and tells the user to close and reopen the page. The Mac now serves every page file with
`Cache-Control: no-store`, so neither Safari nor a Home Screen web app can keep an old one.

**A versioned protocol** (`docs/PROTOCOL.md`, written for a native iPhone app next to the page). Protocol version 2:
`hello` has `v` and `vmin`, clients send `v` in `pair_request` and `auth`, and the Mac accepts its version and the
previous one (a client without `v` speaks 1, like the 4.4 page). Any other version gets `auth_fail` "protocol" and
close code 4426. The page shows a clear message in English or Chinese, saying whether the Mac or the page needs
updating, logs in only when the versions fit, and looks again every 5 s. The pairing and the security model are
unchanged.

**Releases**: `tools/release.sh <version> [--identity "Developer ID Application: …" --notary-profile NAME]` bumps the
version, runs the tests, builds, signs (ad-hoc unless an identity is given; with one: hardened runtime, notarization,
stapling), packages, signs the zip and writes and signs `appcast.xml`, writes the release notes and prints the
`gh release create` command. It never pushes, tags or publishes. `tools/build-app.sh` embeds and signs Sparkle, takes
`--identity`, and refuses a release build that carries a test switch. The build number (`CFBundleVersion`) is now to
the second. `docs/RELEASING.md`: the release steps, backing up the key, and phase 2 (Developer ID) for the owner.

Tests: Swift `SOFA12Tests` (versions, refusal, no-store, the protocol document names every message); JS
`web/test/follow.test.mjs`; `tools/sofa12-follow.mjs` (the page follows a restarted Mac of another version, nothing from
a cache, the reload limit, both protocol mismatches in both languages, a client speaking 9 turned away, the real 4.4.0
page pairs with 4.5); `tools/sofa12-update-e2e.mjs` (4.5.0 updates itself to a test 4.5.1 through Sparkle's windows on
this Mac, the phone follows, a phone connected keeps the update in the menu, a tampered zip and an edited feed are
refused).

## 4.4.0 (2026-10-31)

**The phone page in English and Chinese.** Every text on the phone, from the key row to the settings, the editors,
pairing, the banners and the screen-reader labels, is in both languages. It opens in the phone's language (Chinese
when the browser's first language is Chinese, English otherwise); ⚙︎ → Language (Auto, English, 中文) changes it at
once, without a reload and without dropping the connection, and the phone remembers it. `<html lang>` follows. The
texts live in two dictionaries, `web/js/lang/en.js` and `web/js/lang/zh.js` (the Chinese one is 4.3.0's wording); a
test fails if a key is missing in either, and another if anything Chinese is left on screen in English.

**Light and dark theme.** ⚙︎ → Theme: System (the default, follows the phone's appearance, also while the page is
open), Light or Dark; applied at once and remembered. The page is drawn in the right theme from its first frame
(`web/js/boot.js` runs before the stylesheet), and the browser bar colour follows; on a Home Screen app the iPhone's
status bar takes the theme the next time the app opens. Colours are CSS custom properties: the light theme on `:root`,
the dark one (4.3.0's colours) under `[data-theme="dark"]`. Every text meets WCAG AA in both themes; the one change
to the dark colours is the filled blue (Send, the selected tab, drag lock on, an armed modifier), a little deeper
(`#2f6fe4`), because white on 4.3.0's `#4f8cff` was 3.2:1.

Nothing else changed: layouts, gestures, typing, dictation, emptying the box after each piece, the cursor pad and the
rows behave as in 4.3.0. The 4.3 suites run as before, with the page in Chinese and dark as they were written for.

Tests: `web/test/i18n.test.mjs` (the dictionaries, no text left in the markup or code, the start-up language and
theme); `tools/sofa10-i18n-theme.mjs` (switching on a live connection, every screen in English with no Chinese left,
the first frame's theme, contrast of every visible text in both themes and languages, screenshots in
`design/screenshots/sofa10/`). The English demo page and recording script quote the phone's English labels now
("Batch" instead of "Whole").

## 4.3.0 (2026-10-30)

**New layout in portrait: the text box takes half the width.** The other half has the cursor pad "◀ 游標 ▶" (wider
than in 4.2, and nearer the middle, so it can be dragged further to the right) and ⏎ to its right. ⏎ sends what is
still waiting, then presses Enter, and the keyboard stays up.

**Everything next to the text box and on the key row can be edited.** "✎ 編輯" has three tabs: the text row (next to
the box, up to 6 cells), the key row, and the landscape panel. Drag ≡ to reorder, ✕ to remove, tap the list to add.
"⇧ 選取" is an ordinary key now: move it or take it out (a second finger tapping during a cursor drag still selects).
The cursor pad is a cell too, so it can go to the key row. "全部恢復預設" restores all three rows. A key row customized
in 4.2 is kept as it was, with ⇧ 選取 in front where 4.2 had it fixed; 4.2's own saved row is left untouched.

**New in landscape: trackpad and side panel.** The trackpad keeps the full height on one side (at least as wide as in
portrait); the side panel has the status, keyboard, drag-lock and settings buttons, the text box with the cursor pad and
⏎, and a grid of keys: the key row plus landscape-only shortcuts (⌘C ⌘V ⌘X ⌘Z ⇧⌘Z ⌘A ⌘Tab, Mission Control, the
desktop to the left / right, screenshot to the clipboard, ⌘S). While typing, the trackpad keeps all the height above
the keyboard (190 px with a 200 px keyboard, 128 px in 4.2). "‹" closes the panel for 4.2's full-screen trackpad; it
comes back while typing. In left-handed mode the panel is on the right.

**New: demo page and recording script.** [`demo/playground.html`](demo/playground.html) is a page for the Mac with
one stage per feature that ticks itself when it sees the feature work, a recording mode and a summary.
[`docs/DEMO-SCRIPT.md`](docs/DEMO-SCRIPT.md) ([中文](docs/DEMO-SCRIPT.zh-TW.md)) has a 2–3 minute and a 60-second
script. The page is in English by default; `?lang=zh` or its 中文 button switches to Chinese. On the English page the
live-mode sentence is English, made for swipe typing (a word picked wrong is named); dictation counts in Chinese or
English. `?video=1` is a shorter recording version: stages 1, 2, 5, 6 and 7, with only English live typing and
dictation in stage 2.

Tests: `tools/sofa8-layout.mjs` (portrait, editor, conversion from 4.2, landscape, other phone sizes),
`tools/sofa8-playground.mjs` (every stage of the demo page from the phone page through a dry-run Mac), and the 4.2
suites, with the checks about the old landscape layout and the old default key row updated.

**Defaults settled after trying 4.3.0 on an iPhone:** the key row has no ⏎ of its own (it is next to the cursor pad;
add one in "✎ 編輯" if you want it); in portrait, live mode keeps the text box to one line while typing so the trackpad
keeps at least 290 px (batch mode still gets two lines); the landscape panel is on the left, on the right in
left-handed mode. The release zip also has the demo page (`playground.html`) and the recording scripts.

## 4.2.0 (2026-10-29)

**Fixed: old text left in the text box (live mode).** If you finished typing without pressing Enter — clicked a
Mac app's own Send button with the trackpad, tapped elsewhere, switched apps — the words stayed in the phone's box.
The next edit in that box (a tap in the middle of it, iOS's space-bar cursor, a candidate replacing a word) sent
Backspaces and part of the old text again, into whatever window was in front by then. Now a click, a key or shortcut,
a gesture, the cursor pad, closing the keyboard or switching apps ends the piece: what is still waiting goes to the
Mac first, then the box empties. Never in the middle of a Zhuyin / Pinyin composition: then the box empties once the
chosen characters are sent.

**Fixed: typing stuck after Zhuyin was interrupted.** Closing the keyboard in the middle of a composition could leave
the page waiting for a composition end that never came, and nothing more was sent. The page now notices (an input
that is not part of a composition, or 0.3 s after the keyboard closed) and goes on. An acknowledgement that never
arrives no longer holds the typing either: after 3 s the next piece goes anyway.

**Fixed: "Send (送出)" in batch mode while Zhuyin was composing** sent the marked bopomofo (ㄋㄧˇ) and lost the
character. It now waits for the input method to commit, then sends the whole text once.

**New: cursor pad.** "◀ 游標 ▶" next to the text box: hold it for 0.3 s, then drag (the finger may leave it) to move
the Mac's text cursor with the arrow keys (at most 30 presses a second, stops the moment the finger lifts; a quick
flick jumps a word with ⌥←→). "⇧ 選取" on the key row, or a second finger tapping while dragging, selects with
Shift + arrows. It sits in the text box's row, so the trackpad keeps its size while typing. The Mac accepts only
the four arrow keys with Shift and Option from it. iOS's own space-bar cursor only moves inside the phone's text box,
which the Mac never sees.

Tests: `tools/sofa6-commit.mjs` (the same 35 checks: 4.1 passes 16, 4.2 all 35), `tools/sofa6-caret.mjs`,
`web/test/caret.test.mjs`, `mac/Tests/PKMCoreTests/SOFA6Tests.swift`, and `tools/sofa6-textedit.mjs` with real
injection into a TextEdit test window (6 of 6: move, select, replace, word jump, line up).

## 4.1.0 (2026-10-28)

- A phone outside the Mac's local network gets a short page saying why (403, Chinese and English) instead of a blank
  Safari; the menu bar shows the last refused address.
- IPv6 addresses in the Mac's own /64 count as the local network.
- Menu bar switch "允許 Tailscale 裝置" (allow Tailscale devices, 100.64.0.0/10 and fd7a:115c:a1e0::/48), off by
  default; such phones still have to pair.
- When the Mac's IP changes, the QR codes, the menu and the pairing window follow by themselves.

## 4.0.0 (2026-10-28)

First version under the SofaPad name in this repository (was Phone KeyMouse v1–v3, Swift). The voice key is gone;
stale text jumping into the next window and typing lag fixed; one QR code. See [`docs/COMPARISON.md`](docs/COMPARISON.md)
for how it relates to the earlier Python SofaPad (v0.2, in `legacy/`).
