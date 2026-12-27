<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/brand/sofapad-lockup-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="design/brand/sofapad-lockup-light.svg">
    <img src="design/brand/sofapad-lockup-light.svg" alt="SofaPad: your iPhone as a Mac keyboard and trackpad" width="440">
  </picture>
</p>

<p align="center"><strong>Sofa mode on.</strong> Your iPhone becomes the Mac’s keyboard and trackpad.</p>

<p align="center">
  <a href="https://github.com/rick-ray-wldd/sofapad/releases/latest"><img src="https://img.shields.io/github/v/release/rick-ray-wldd/sofapad?label=release&amp;color=2D5BFF" alt="Latest release"></a>
  <a href="docs/INSTALL.md"><img src="https://img.shields.io/badge/macOS-13%2B%20%C2%B7%20Apple%20silicon-2D5BFF" alt="macOS 13 or later, Apple silicon"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2D5BFF" alt="License: MIT"></a>
</p>

<p align="center"><b>English</b> · <a href="README.zh-TW.md">繁體中文</a></p>

This is for people who work from the sofa in Vision Pro with Mac Virtual Display. Rest the phone on your chest or lap and type with the **phone's normal keyboard** (Zhuyin, Pinyin, English, and the keyboard's dictation all work). The text shows up on the Mac. The other half of the phone is a trackpad: with one hand you can move the pointer, click, right-click, scroll, drag, and switch desktops with three fingers.

- **Mac side**: a menu-bar app, `SofaPad.app` (Swift; one dependency, [Sparkle](https://sparkle-project.org), for updates: see [Updates](#updates-45)).
- **Phone side**: a web page, so there's no app to install. Open it in Safari, or add it to the Home Screen. The 5.0 page needs Safari 14.1 or later (iOS / iPadOS 14.5): a scan of its code checks that nothing newer is used (`web/test/compat.test.mjs`); it has been tried on iOS 27 only.
- Home Wi-Fi only, nothing goes through a cloud, and you have to pair before you can control anything.
- Before 4.0 this was called **Phone KeyMouse**. The older Python version (v0.2) is in [`legacy/v0.2-python/`](legacy/v0.2-python/). For the differences between the two, see [`docs/COMPARISON.md`](docs/COMPARISON.md).

## Try the demo page

![The demo page in recording mode: stage 1, the trackpad, with its checks ticking](design/screenshots/v4/playground-en.png)

Open [`demo/playground.html`](demo/playground.html) in a browser on the Mac (it works offline and collects nothing), then play it stage by stage from the phone. Each stage ticks itself when the page sees you do it. **English by default**; `?lang=zh` at the end of the address, or the 中文 button, switches it to Chinese.

1. **Trackpad**: move, click, right-click, two-finger scroll, long-press drag, drag lock.
2. **Typing**: live mode (on the English page an English sentence you can swipe; a word picked wrong is pointed out), batch mode with Send, Zhuyin, and dictation with the keyboard's 🎤 (nothing doubled).
3. **The box empties after you send.**
4. **Cursor pad**: arrow keys, a word at a time, ⇧ Select to fix a typo.
5. **Shortcuts**: ⌘A ⌘C ⌘V ⌘Z, and a screenshot pasted in (⌃⇧⌘4).
6. **Zoom and desktops**: pinch, three-finger swipes, Mission Control.
7. **The 4.3 layout**: ⏎ next to the cursor pad, editing the rows, the landscape panel.

At the end, a summary of every check and when it was done. Recording mode (`?rec=1`) hides the small print for a video. For a short video there is a recording version, `?video=1`: stages 1, 2, 5, 6 and 7 only, with English swipe typing and dictation in stage 2. Scripts for a 2–3 minute and a 60-second video: [`docs/DEMO-SCRIPT.md`](docs/DEMO-SCRIPT.md) ([中文](docs/DEMO-SCRIPT.zh-TW.md)). The release zip has the page too (`playground.html`).

## Latest version: 4.5.2 (5.0.0 coming)

- **Download**: [GitHub Releases → SofaPad 4.5.2](https://github.com/rick-ray-wldd/sofapad/releases/tag/v4.5.2) (`SofaPad-4.5.2-macOS.zip`, macOS 13 or later, Apple silicon). Install: [`docs/INSTALL.md`](docs/INSTALL.md). 5.0.0 is not published yet; this link changes when it is.
- **Coming in 5.0** (described in "Using it" below; not published yet): **a phone page laid out like a TV remote, and shortcuts you set up on the phone.** One big trackpad, four round buttons with small captions (left click, right click, drag lock, typing), and one row of shortcuts with "✎ Edit" at its end. The row starts with eight shortcuts for AI chat and coding tools (Send, New line, Stop, Interrupt, Continue, /command, Previous, the cursor pad); each one is a key combination, a text, or a text followed by Enter, and you add, change, rename, reorder and delete them on the phone. 4.5.2's editing keys (copy, paste, cut, undo, select all, arrows) come back in one tap from the list. The keys you set up in the 4.5 rows start the new row, in their order; the 4.5 data stays on the phone. Landscape's collapsible side panel is gone. The Mac app only answers "not sent" now when it knows a text or key did not go out; the protocol's messages did not change.
- **New in 4.5.2**: **a compatibility fix for the squeezed page when typing on an upright iPhone.** On an iPhone with an iOS 27 beta, tapping the text box showed the landscape layout at the top of the screen, with an empty band above the keyboard. The page asked the browser to resize the whole page for the keyboard; if a browser starts honoring that, the page can become wider than tall and get the landscape layout, which matches the screenshot, but this was not confirmed on the reported iPhone. Now the page asks for only the visible part to shrink, as designed. Checked by replaying the keyboard in a simulated phone page and in the iOS 27.0 simulator; a check on the affected beta iPhone is still to come. Nothing else changed.
- **New in 4.5.1**: **signed with an Apple Developer ID and notarized by Apple.** A downloaded copy opens with a double-click (click **Open** once), with no trip to System Settings. macOS now knows SofaPad by its developer, so the Accessibility permission stays across updates; after the update from 4.5.0, give it once more (step 3). Nothing else changed.
- **New in 4.5**: **SofaPad updates itself.** It checks when it opens and once a day, shows what's new, and with one click installs the new version and opens again ("檢查更新…", Check for Updates, in the menu). **The phone page follows the Mac**: after an update, an open page reloads itself to the new version. The Mac and the phone now say which **protocol version** they speak, so a mismatch is explained instead of failing silently, and an iPhone app can join later. See [Updates](#updates-45).
- **New in 4.4**: the phone page in **English or Chinese** (it follows the phone's language; switch in ⚙︎ → Language) and a **light or dark theme** (⚙︎ → Theme: System, Light or Dark). Both apply at once, without a reload, and are remembered on the phone. Nothing else changed.
- **New in 4.3**: the text box takes half the width, with the cursor pad and ⏎ next to it; the text row, the key row and the landscape panel can be edited; landscape has a side panel and a full-height trackpad; the demo page.
- **Defaults in 4.3**: no ⏎ on the key row (it's next to the cursor pad; add one in ✎ Edit if you want it); in portrait live mode the text box stays one line while you type, so the trackpad keeps at least 290 px; the landscape panel is on the left (on the right in left-handed mode).
- All changes: [`CHANGELOG.md`](CHANGELOG.md). Release notes: [`docs/release/4.5.2.md`](docs/release/4.5.2.md); 5.0.0 draft: [`docs/release/5.0.0.md`](docs/release/5.0.0.md).

---

## First-time setup (about 10 minutes)

Every step says what you'll see. Screen names follow macOS 15 / 26 / 27 (English names are used here).

### 1. Get the app

**A. Build it yourself** (an app you build yourself isn't blocked by Gatekeeper; it needs the Accessibility permission again after each rebuild)

1. Open Terminal and run `swift --version`.
   - **You'll see** a version number, and you can go to the next step. If a prompt says the command line developer tools need to be installed, click Install and wait for it to finish (about 5-10 minutes).
2. Download and build:
   ```bash
   git clone https://github.com/rick-ray-wldd/sofapad.git
   cd sofapad
   ./tools/build-app.sh
   ```
   - **You'll see** `Built …/dist/SofaPad.app` on the last line.
   - The first build also downloads Sparkle 2.10.0, the update framework ([Updates](#updates-45)), with Swift Package Manager, so it needs the internet that once. A self-built app updates itself too, to the release on GitHub.
3. In Finder, drag `dist/SofaPad.app` into the Applications folder (permissions are more reliable that way).

**B. Download the release** (`SofaPad-<version>-macOS.zip`, Apple silicon; the latest is [4.5.2](https://github.com/rick-ray-wldd/sofapad/releases/tag/v4.5.2)): from 4.5.1 it is signed with an Apple Developer ID and notarized, so it opens with a double-click. Steps, and how to check its SHA-256: [`docs/INSTALL.md`](docs/INSTALL.md). A `SofaPad.app` someone else built (AirDrop) works too, but macOS blocks it the first time: step 2.

### 2. Open the app the first time

1. In Applications, double-click **SofaPad**.
   - **You'll see** `⌨︎🖱` appear in the menu bar at the top right, and a small "**SofaPad Pairing (SofaPad 配對)**" window in the middle of the screen with a 6-digit pairing code and a QR code. There's no Dock icon, and that's normal.
   - The release zip (4.5.1 or later): macOS first asks whether you want to open an app downloaded from the internet. Click **Open**. It asks once.
2. Only an app that isn't notarized (a zip older than 4.5.1, or a copy someone else built) gets "**"SofaPad" Not Opened** / Apple could not verify… is free of malware". Then:
   1. Click Done. Don't click Move to Trash.
   2. Open **System Settings > Privacy & Security**, and scroll to the Security section at the bottom.
   3. **You'll see** "SofaPad was blocked to protect your Mac." Click "**Open Anyway**", then enter your password or use Touch ID.
   4. Double-click SofaPad again, and click Open in the window that appears.
   - On recent macOS, right-click > Open no longer skips this check, so use the method above. You only need to do it once.

### 3. Grant Accessibility permission (only you can turn it on, about 1 minute)

macOS requires you to allow any program that presses keys or moves the mouse for you.

1. The first time you open the app, **you'll see** ""SofaPad" would like to control this computer using accessibility features." Click "**Open System Settings**".
   - If you don't see that dialog, click `⌨︎🖱` in the menu bar, then "⚠️ Accessibility permission isn't on yet: Open System Settings… (尚未開啟『輔助使用』權限：打開系統設定…)".
2. **System Settings > Privacy & Security > Accessibility** → turn on the switch for **SofaPad** (it asks for your password or Touch ID).
   - If it's not in the list, click **+** at the bottom and choose `SofaPad.app` in Applications.
3. You don't need to restart the app. **You'll see** the ⚠️ in the menu bar go away, and the red notice on the phone disappears by itself.

> macOS identifies an app by its signature. The release is signed with a Developer ID from 4.5.1, the same for every version, so its updates keep the permission. The phone may say "The Mac hasn't turned on Accessibility permission" again after the update from 4.5.0 or older to 4.5.1 (once), and after you rebuild an app yourself (its ad-hoc signature changes with every build). Then, in the same list, select SofaPad, click **-** to remove it, and add it again with **+**.

### 4. Firewall and Local Network

- **macOS firewall** (System Settings > Network > Firewall), if it's on: the first time the phone connects, **you'll see** "Do you want the application "SofaPad" to accept incoming network connections?" Click "**Allow**". If the firewall is off, it won't ask. If you clicked "Deny" before, the phone keeps loading after you scan the QR code: in Firewall > Options, set SofaPad to allow incoming connections.
- **Local Network** (System Settings > Privacy & Security > Local Network): SofaPad only accepts connections from your phone. It doesn't connect out to other devices, so macOS doesn't ask about this (Apple TN3179). If SofaPad is listed there, it doesn't matter whether it's on or off.

### 5. Start at login (optional)

**System Settings > General > Login Items & Extensions** (Login Items) → under "Open at Login", click **+** and choose `SofaPad.app` in Applications.

### 6. Scan with the iPhone, pair, and add to the Home Screen

1. Put the iPhone and the Mac on the **same Wi-Fi** (guest networks often block devices from reaching each other).
2. Point the iPhone **camera** at the QR code in the "SofaPad Pairing" window on the Mac, then tap the address that pops up.
   - **You'll see** Safari open SofaPad with a **green dot** and the Mac's name at the top left. That means you're paired. (The QR code contains a one-time pairing code, valid for 10 minutes.)
   - If the pairing window is already closed: click `⌨︎🖱` in the menu bar, then "**Pair a new phone (配對新手機)**", and a new pairing window opens.
   - If you're not at the Mac (for example, you're wearing Vision Pro): open the page on the phone and tap "**Show a code on the Mac**". A 6-digit code appears on the Mac screen (the virtual display in Vision Pro). Type it in.
3. **Add to Home Screen** (recommended): in Safari, tap Share at the bottom, then "**Add to Home Screen**", name it SofaPad, and tap Add. After that, opening it from the Home Screen is full screen.
   - A Home Screen app stores its data separately from Safari, so **the first time you open it from the Home Screen you have to pair again**: tap "Ask the Mac for a pairing code" and type the 6 digits shown on the Mac.
4. After that, it connects automatically when you open it, with no code to enter.

**There is only one address**: the QR code holds the Mac's IP address (for example `http://192.168.1.23:8765/`), so scanning it always works. The menu bar adds just one more address, using the `.local` name, for when the router has changed the Mac's IP and the old address no longer opens. Addresses for the other network interfaces are tucked under "**Advanced (進階)**" in the menu bar. You won't normally need them.

### 7. Check the version

- **Mac**: click `⌨︎🖱` in the menu bar. The first line is the version, for example "SofaPad 4.5.2 (build 2026-11-19 21:00)".
- **iPhone**: tap ⚙︎ at the top right (in landscape, at the top of the button column). The top line reads "Web page 4.5.2 (build …) · Mac app 4.5.2 (build …)" (網頁 4.5.2（建置 …）・Mac App 4.5.2（建置 …） in Chinese); the two numbers match.
- From 4.5 the page reloads itself when the Mac app changes version, so the two match. If they still differ, or it says "old (no version information)": close the page and open it again. For the Home Screen app, swipe it away in the app switcher and open it again.

### 8. Common problems

| Problem | What to do |
|---|---|
| The phone can't open the page | Are both on the same Wi-Fi? Is SofaPad running on the Mac? Try the `.local` address in the menu bar. If it still fails, see Troubleshooting below |
| The phone says "The Mac hasn't given SofaPad the Accessibility permission yet" | Step 3. After a new version, remove it and add it again |
| The phone says "The Mac is on its lock screen" | Unlock the Mac first. While it's locked, the phone's input is paused for safety |
| After an update the phone says the Mac hasn't given SofaPad the Accessibility permission | Step 3: remove SofaPad from the list and add it again (needed once after the update to 4.5.1, the first version with a Developer ID signature, and after each rebuild of an app you build yourself) |
| The phone says the page and SofaPad on the Mac "can't connect" (versions don't fit) | Update SofaPad on the Mac (`⌨︎🖱` → 檢查更新…), then close the page and open it again |
| The top left turns into a yellow dot, "Reconnecting…" | It reconnects by itself (it tries up to once every 2 seconds). Text you type while disconnected is **not** sent after it reconnects (so it can't end up in another window), and the phone tells you what wasn't sent |
| You want to check you have the new version | Step 7 |

---

## Updates (4.5)

SofaPad updates itself with [Sparkle](https://sparkle-project.org), the framework many Mac apps use for this.

- **When**: it checks when it opens and once a day. To check now: `⌨︎🖱` → "**檢查更新…**" (Check for Updates).
- **What you'll see**: a window with the new version's notes (in English or Chinese, following the Mac's language) and **Install Update**. It downloads the update and checks its signature; **Install and Relaunch** then puts the new SofaPad in place of the old one and opens it. Nothing is installed until you click.
- **While a phone is connected**, an update that is found doesn't open a window (the window would take what you type from the phone). The menu-bar icon gets a ↑, and the menu offers "**⬆︎ 安裝新版本 …**" (Install the new version).
- **The phone follows**: when the Mac app has changed version, an open phone page, also the Home Screen app, reloads itself to the new page and says so. A Batch draft stays in the box. If reloading doesn't bring the new page, the page tells you to close it and open it again.
- **Is it safe**: every update is signed with SofaPad's EdDSA key, and so is the list of updates; SofaPad refuses anything that doesn't match the key built into it, and refuses a list that was changed. The list is read over HTTPS from this repository's GitHub releases. The check sends nothing about you beyond what any download sends (the app's name and version).
- **The Accessibility permission**: from 4.5.1 the release is signed with a Developer ID, and macOS knows SofaPad by it, so updates keep the permission. The update from 4.5.0 (signed ad-hoc, known by the hash of its code) to 4.5.1 needs it once more: step 3 (remove SofaPad from the list, add it again). Making releases: [`docs/RELEASING.md`](docs/RELEASING.md).

**Why SofaPad now has a dependency.** Up to 4.4 the app used only Apple's own frameworks. Updating an app safely means downloading it, checking its signature, replacing an app that is running and opening it again, with every way that can fail handled. Sparkle has done exactly that for many Mac apps for years, and it's open source (MIT). It's the only dependency: pinned to version 2.10.0, built in by Swift Package Manager (`mac/Package.swift`), and its licence ships in the app and in the zip. The phone page uses nothing from outside this repository.

## Upgrading from Phone KeyMouse (the old name) to SofaPad

After the rename, macOS treats the app as a new one, so you have to grant Accessibility permission again.

1. **Quit the old one**: click `⌨︎🖱` in the menu bar, then "Quit Phone KeyMouse (結束 Phone KeyMouse)".
2. Move `PhoneKeyMouse.app` from Applications to the Trash. If you set it to start at login, remove it from Login Items.
3. **System Settings > Privacy & Security > Accessibility**: select "Phone KeyMouse" and click **-** to remove it.
4. Open `SofaPad.app` and turn on **SofaPad** as in step 3 above.
5. **Phones that are already paired don't need to pair again**: the first time SofaPad starts, it copies over Phone KeyMouse's pairing data (only `devices.json`). The address and port haven't changed, so reloading the page on the phone is enough.
6. The Home Screen icon is still named "KeyMouse": delete the icon and use "Add to Home Screen" again, and it becomes SofaPad (you'll have to pair again).
7. **What the old 🎤 voice key left behind** (only in v3; 4.0 removed the voice key. Clean these up yourself if you don't need them, because SofaPad won't touch them):
   - iPhone: **Settings > General > VPN & Device Management** → tap the "Phone KeyMouse (your Mac's name)" profile → "**Remove Profile**".
   - Mac: delete the folder `~/Library/Application Support/PhoneKeyMouse/` (its `tls/` holds the certificate and private key from back then) and `~/Library/Logs/PhoneKeyMouse.log`.

---

## 3-minute real-device check: "the last sentence jumps into the next window" no longer happens

Before 4.0, after you sent some text and switched to another window, the previous text could sometimes be typed again into the new window (for example, what you wrote in Orca ended up in LINE), and typing stuttered. For how 4.0 fixes this, see [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md#40-stale-text-and-lag). Do the following once to confirm:

**Prepare** (don't use a real chat, so you don't send the test sentence to someone): open two windows on the Mac to stand in for "Orca" and "LINE", for example a new note in Notes and a new document in TextEdit. First check with step 7 that the phone and the Mac are both 4.0.0 or later.

1. **Batch mode + dictation** (about 1 minute): click into Notes. On the phone, switch to "Batch", tap 🎤 on the keyboard and say "This is the first paragraph; it must not appear in the second window." (Chinese dictation works too.) Tap "Send". Right away, use the phone's trackpad to click into TextEdit, type a single "OK" on the phone, and tap "Send".
   - **Correct**: TextEdit contains only "OK".
2. **Live mode** (about 1 minute): switch back to "Live". Click into Notes, type or say a sentence, and press return. Switch to TextEdit right away (with the trackpad, or by looking and tapping in Vision Pro), and type a single "OK".
   - **Correct**: TextEdit contains only "OK".
3. **Switching apps, undo gestures, disconnecting** (about 1 minute):
   - Swipe up from the bottom edge of the phone to the Home Screen, then go back to SofaPad and type one character → no old text appears.
   - With the keyboard open, swipe left or right with three fingers on the trackpad, or shake the phone: **you'll see** "The phone's text box has no undo / redo" at the top of the phone, and no extra text appears on the Mac.
   - Quit SofaPad on the Mac and open it again: the phone **shows** "Reconnecting…", turns back to a green dot within a few seconds, and shows "Reconnected to the Mac". Text you type during those few seconds of disconnect isn't sent later, and the phone tells you what wasn't sent.

If any step shows old text: ⚙︎ → "Input log" → "Select all" → copy it and send it to the developer (the log stays on your phone and is never uploaded automatically).

---

## Using it

This part describes 5.0.0 (not published yet; with 4.5.2, see [its README](https://github.com/rick-ray-wldd/sofapad/blob/v4.5.2/README.md#using-it)).

First **unlock the Mac**, put on Vision Pro and connect to Mac Virtual Display, and open SofaPad from the Home Screen. The **green dot** at the top left means connected (tap the Mac's name to reconnect). The latency (ms) is in ⚙︎; it shows next to the name only when it is slow (over 150 ms).

**Recommended posture**: lie back or half-recline, rest the phone flat on your chest or belly, rest your elbows on the sofa or a cushion, and move only your thumb.

### Trackpad

| To do this | Do this |
|---|---|
| Move the pointer | Slide one finger. Slow slides are precise, and one quick flick crosses a whole wide screen |
| Left click | Tap once (tap twice to double-click) |
| Right click | Tap once with two fingers together, or press the round "R" button |
| Scroll | Slide two fingers up or down. With one hand, use the ⇵ strip on the right. It coasts for a bit after you let go |
| Drag | Press and hold for about half a second until "Dragging" appears, then slide. Or press the round 🔒 button (Drag lock) → slide (you can do it in several strokes) → press again to release |
| Switch desktops | Swipe three fingers left → the desktop on the right. Swipe right → the desktop on the left (same direction as a Mac trackpad) |
| Mission Control / App Exposé | Swipe three fingers up / down |
| Zoom in and out | Spread two fingers = ⌘=, pinch = ⌘− |
| Back / forward (off by default) | After you turn on "Two-finger quick swipe left / right" in ⚙︎, swipe two fingers quickly right = ⌘[, left = ⌘] |

> The three-finger gestures are recognized on the phone, which then sends shortcuts the Mac already has (⌃← ⌃→ ⌃↑ ⌃↓). Those shortcuts have to be turned on in macOS: **System Settings > Keyboard > Keyboard Shortcuts… > Mission Control**, and check "Mission Control", "Application windows", "Move left a space", and "Move right a space". If a three-finger swipe does nothing, the phone tells you why (the shortcuts are turned off, or the Mac has only one desktop).

### Typing

- Tap the round ⌨︎ button (Typing) and type on the phone's keyboard as usual. While you type, the row right above the keyboard has Live/Batch, the text box and ⏎ (Send in Batch mode), with your shortcut row under it; ⌄ at the top right closes the keyboard. The Mac's name and ⌄ float in the trackpad's top corners then, so the trackpad keeps the room.
- **Live mode** (the default): each character you pick appears on the Mac. While Zhuyin is still composing, nothing is sent. Delete on the phone and the Mac deletes too. The keyboard's return key is the Mac's Enter.
  - **Keyboard dictation (🎤)**: dictation keeps revising words as you speak, so SofaPad waits until you **pause for about 0.7 seconds** and then sends the corrected whole passage (to avoid doubled text on the Mac). If you tap the trackpad, press a shortcut, or make a gesture within that 0.7 seconds, the text is sent first and then the action runs, so the text always lands in the original window.
  - If the Mac is still typing the previous passage (for example, the Mac has Zhuyin turned on, so every passage has to be pasted), text you type in the meantime waits for it to finish and is then sent in one go. It doesn't pile up on the Mac.
  - **When the text box empties** (4.2): pressing Enter, tapping the trackpad (for example, clicking a "Send" button in a Mac app with it), pressing a shortcut, a gesture, the cursor pad, closing the keyboard or switching to another app all mean "this piece is done": anything not sent yet goes to the Mac first, then the box empties, and you start the next piece from an empty box. Old text is never sent again. After Enter, a trackpad tap or a key, the keyboard stays up so you can keep typing. While Zhuyin is still composing, the box isn't emptied; that happens once the chosen characters are sent.
- **Batch mode**: tap "Live", left of the text box, to switch to "Batch". Type and edit on the phone first, then tap "Send" (which also dismisses the keyboard; if Zhuyin is still composing, it waits until the chosen characters are in the box and sends them too). The keyboard's own send key also sends, and keeps the keyboard up. If you close the keyboard without sending, the text stays in the box as a draft, and the text row stays on screen so Send is one tap away. It suits long paragraphs and dictation, and in settings you can choose to press Enter automatically after sending. Switching between Live and Batch does **not** send the text in the box.
- **⏎ next to the text box**: in Live mode it sends what's still waiting, then presses Enter on the Mac, and the keyboard stays up.
- **Cursor pad** (4.2): "◀ Cursor ▶", an item of the shortcut row (the last of the defaults). Hold it for about 0.3 seconds (the phone gives a short buzz), then drag left, right, up or down (your finger can leave the pad): the text cursor on the Mac follows with the arrow keys, at most about 30 presses a second, and stops the moment you lift your finger. A quick flick jumps a word at a time (⌥←→). Tap "⇧ Select" (add it to the row from ✎ Edit), or tap with a second finger while dragging (works even without the key), to select text with Shift + arrows; type to replace the selection. The iPhone keyboard's own "hold the space bar to move the cursor" only moves the cursor inside the phone's text box, which the Mac never sees, so SofaPad has its own pad.
- **Text that was already sent isn't sent again**: after you send or press Enter, if the iPhone puts the text you just sent back into the box, SofaPad removes it right away. The phone's input box also has "undo / redo" turned off (shake, three-finger swipe, ⌘Z), because it would bring back text you already sent. To undo on the Mac, add ⌘Z to the shortcut row (✎ Edit → 4.5.2's editing keys).
### The shortcut row (5.0)

One row of buttons under the round buttons (right above the keyboard while you type; a two-column grid in landscape). Each one does one thing:

| Kind | What a tap does | Examples (the defaults) |
|---|---|---|
| Key combination | Presses the keys on the Mac (an armed ⌘ ⌥ ⌃ ⇧ joins it) | Send ⏎, New line ⇧⏎, Stop esc, Interrupt ⌃C, Previous ↑ |
| Text | Types the text on the Mac | /command types "/" |
| Text + Enter | Types the text, then presses Enter | Continue types "continue" and sends it |
| Special | The cursor pad, ⇧ Select, ⌘ ⌥ ⌃ ⇧ (tap so it lights up, then the next key gets it) | ◀ Cursor ▶ |

The row scrolls sideways when it is longer than the screen; a swipe that starts on a button scrolls and presses nothing. Keys are sent when you lift your finger; ⌫ and the arrow keys repeat while held. Text that is still waiting goes to the Mac first.

**✎ Edit** (fixed at the end of the row, also ⚙︎ → "Edit shortcuts…"): the list of your shortcuts. Tap a line to change it (name, keys or text, and whether Enter follows), hold ≡ and drag to reorder, − to delete (with Undo), "+ Add shortcut" for a new one. Below, **Add from the list**: tap an item to add it at the end, or "Add all" for a group: the eight AI shortcuts, **4.5.2's editing keys** (copy, paste, cut, undo, redo, select all, ← ↑ ↓ →), 4.5.2's whole rows (key row and landscape panel), and the other keys and shortcuts the list offers (screenshots, switching, F1–F12…; not every key the Mac has — Caps Lock, for one, is not in it). Items with ✓ are already in the row. Export / import (JSON, for another phone; 4.x exports work too) and "Restore defaults" (tap twice) are at the bottom. The row is saved on this phone, in the page's local storage (`pkm.quick`).

A text shortcut is one line: no newline or tab in it (the Mac's typing mode would turn them into a real Return or Tab); for Enter, tick "Then press Enter". Enter is pressed only after the Mac says it sent the text on (typed or pasted it), and only if nothing else was sent in between; two shortcuts tapped quickly run one after the other; typing, composing, a pad tap or letting go of drag lock while the text waits drops the Enter, and so does no answer from the Mac in 15 s. The Mac cannot see whether the window in front took the text (an app may ignore a paste), so glance at the screen; when the Mac knows it failed (no Accessibility permission, the clipboard or an event failed), no Enter follows and the phone says so. A saved shortcut that breaks these rules is shown off (⚠) and never sent; fix or delete it in ✎ Edit. A lone letter (4.5.2 could save one) keeps working and can be renamed. Import takes SofaPad's own exports only, and says why an entry was skipped. If the saved row can't be read (damaged, or saved by a newer SofaPad), the phone shows the default row and leaves the saved data alone until you tap "Use this row" in ✎ Edit (a copy is kept).

**From 4.5**: on the first start of 5.0, the phone turns what you had into the new row. If you never changed the 4.5 rows, you get the eight AI shortcuts, then your own shortcuts (one with the same keys as a built-in but a name of its own stays as a second button). If you changed them, you get every key of the text row, the key row and the landscape panel in that order (each once), then your own shortcuts that were in no row. The 4.5 data stays on the phone as it was (4.5 is not deleted from the phone's storage), and a note says what happened. If SofaPad on the Mac goes back to 4.5.2, the page follows it and finds its 4.5 rows. 4.5's "collapse the side panel" setting no longer does anything (the landscape column is always there).

### Landscape

Turn the phone sideways: the trackpad (with the scroll bar on its right edge) on one side at full height, and a column with the Mac's name and ⚙︎, the four round buttons and the shortcuts as a grid, with ✎ Edit under it. The column is on the left; in left-handed mode it's on the right. While you type, the text row comes into the column and the trackpad keeps the full height above the keyboard. For full screen without Safari's address bar, open it from the Home Screen (where the browser can do it, ⚙︎ also has "Full screen").

### Settings (⚙︎)

The version is at the top, then the latency. Then **Language** (Auto, English, 中文) and **Theme** (System, Light, Dark), both 4.4: Auto follows the phone's language (Chinese if it is Chinese, English otherwise) and System follows the phone's light or dark appearance, also while the page is open. A change applies at once, without reloading or dropping the connection (text in the box stays), and is remembered on this phone. On a Home Screen app the iPhone's status bar takes the new theme the next time the app opens. Then: pointer speed, acceleration, scroll speed, reverse scrolling, left-handed mode, long-press drag, three-finger swipe (on by default), pinch to zoom (on by default), two-finger quick swipe left/right (off by default), haptic feedback, phone autocorrect, edit shortcuts, full screen (only where the browser can), the gesture help, input log (stored only on the phone, for the developer to debug), and make this phone forget the pairing.

### Small tips

- A web page can't keep the phone screen awake. If the phone keeps auto-locking, raise the time under iPhone **Settings > Display & Brightness > Auto-Lock**.
- Only one phone can control the Mac at a time. When another phone signs in, the original one shows "Another phone has taken over", and you can tap the status bar at the top to take it back.
- When the phone switches to another app or locks, any mouse button held down on the Mac is released automatically.

---

## Security

- It only accepts connections from the same local network (home Wi-Fi, a hotspot). The internet can't reach it, and nothing goes through a cloud. For IPv6, only addresses in the Mac's own network (/64) are accepted. A device outside the local network only gets a short explanation page (403) and can't control the Mac.
- **Tailscale**: when the phone has Tailscale on, its connection may arrive from a Tailscale address (100.64.0.0/10), which is refused by default. If the phone has Tailscale on, turn it off, or turn on "允許 Tailscale 裝置" (Allow Tailscale devices) in the Mac's menu bar (off by default). With it on, Tailscale devices are accepted too, but they still have to pair; every device in the same tailnet can reach the pairing screen, so turn it off when you don't need it.
- The first time, you enter the pairing code shown on the Mac screen (or scan the QR code in the pairing window; the code is valid for 10 minutes). After that, the phone proves its identity with a one-time challenge (HMAC), and the long-term secret never appears on the Wi-Fi again. The QR code under "Scan with iPhone (用 iPhone 掃描)" in the menu bar contains only the address, not the pairing code.
- Five wrong pairing codes lock it for 30 seconds, and the lockout doubles after that. After too many wrong tries, the Mac changes the code automatically and closes pairing. In the menu bar you can "Forget all paired phones (忘記所有已配對手機)".
- While the Mac is locked, it types nothing. Text that reaches the Mac more than 3 seconds late (a stalled connection) isn't typed, so it can't land in a window you've already switched to.
- Updates (4.5) are signed with SofaPad's EdDSA key; the app checks the update and the list of updates against the key built into it before installing anything ([Updates](#updates-45)).
- **Limitation**: the connection is plain http / ws, with no encryption (4.0 removed the https that v3 added for the voice key). If someone on the same Wi-Fi attacks actively, they could in theory see or hijack the connection. Use it at home or on a network you trust, and on public Wi-Fi use your phone's hotspot instead.

---

## Troubleshooting

| Problem | What to do |
|---|---|
| The phone can't open the page | Same Wi-Fi? Is the app running on the Mac? Try the `.local` address. "Advanced" in the menu bar shows the status of each network interface (for example, "169.254 means it didn't get an IP from the router") |
| You scanned the QR code and Safari keeps loading or stays black | The phone can't reach the Mac. Three common causes: **(1) VPN on the phone**: with Tailscale (or another VPN) on, the phone's connection may go through the VPN instead of the Wi-Fi. If the phone has Tailscale on, turn it off, or turn on "允許 Tailscale 裝置（100.64.0.0/10，仍要配對）" (Allow Tailscale devices; they still have to pair) in the SofaPad menu on the Mac (off by default). **(2) Not on the same network**: the phone is on a guest network, on cellular or on another Wi-Fi, or the router has AP isolation (client isolation) on, so devices on the same Wi-Fi can't reach each other. **(3) The Mac changed networks and its IP changed**: from 4.1, the QR code, the menu and the pairing window switch to the new IP by themselves; just scan again. Also check that the macOS firewall allows SofaPad (step 4). **How to tell**: if the phone shows the page "Your phone is not on the Mac's local network (你的手機不在 Mac 的區網裡)", the Mac refused it, and the menu bar shows "最近拒絕的連線" (last refused connection) with the address. If nothing shows on the Mac and Safari keeps loading, the connection never reached the Mac (VPN route, guest network, AP isolation, firewall). **Log**: `~/Library/Logs/SofaPad.log`; look for "拒絕非區網來源" (refused) and "網路變了" (network changed) |
| Old text jumps out when you type somewhere else, or typing doesn't reach the Mac | Check that the phone and the Mac are both 4.2 or later (step 7). From 4.2 the text box empties after a trackpad tap, a key or closing the keyboard, so old text is never sent again, and closing the keyboard in the middle of Zhuyin no longer gets stuck. If it still happens, open ⚙︎ → "Input log", select all, and send it to the developer |
| "Scan with iPhone" in the menu bar says "Can't find a local network IP" | The Mac isn't on Wi-Fi yet, or is on a network that can't be used. The QR code uses the `.local` name at first. Once you're on Wi-Fi, reopen the menu and it switches to the IP |
| A "Secure Input" notice appears while typing | The Mac is taking a password (a password field, or Terminal's "Secure Keyboard Entry"). macOS blocks simulated keyboard input, but the mouse still works |
| The Mac also has Zhuyin turned on | SofaPad switches to sending text by "paste" automatically (and restores the clipboard afterwards). The smoothest setup: keep the Mac on ABC and type all Chinese on the phone |
| An app can't type Chinese | A few apps ignore simulated Unicode key events. Use Batch mode and type more than 200 characters (that uses paste), or start from Terminal with `--text-mode paste` |
| The phone says "What you typed while disconnected didn't reach the Mac" or "… didn't reach the Mac and won't be sent later" | That text didn't reach the Mac and isn't resent automatically. In Batch mode the text goes back into the box: check which window on the Mac should get it, then tap "Send" again. Live mode clears the box, so continue typing from where the Mac is now |
| The phone says "The phone's text box has no undo / redo" | That's normal: the iPhone's undo (shake, three-finger swipe or double-tap, ⌘Z) would bring back text you already sent, so it's turned off. To undo on the Mac, use the ⌘Z key |
| Doubled text on the Mac during dictation ("然後然後") | Check that you're on 4.0 (step 7). In Live mode, tap 🎤 on the keyboard and say "然後現在需要按步驟，先按鍵盤打開來，然後鍵盤內建的錄音功能可以直接用。" (a Chinese test sentence: "Then now we need to go step by step: first open the keyboard, then the keyboard's built-in dictation can be used directly."), pause, and see whether the Mac shows it word for word. If not, copy the "Input log" and send it to the developer; in the meantime switch to Batch mode |
| Three-finger swipe doesn't switch desktops | The phone says why: the shortcuts are turned off (System Settings > Keyboard > Keyboard Shortcuts… > Mission Control), or there's only one desktop (swipe three fingers up to open Mission Control and click "+" at the top to add one) |
| The latency number is large (> 50 ms) | Weak Wi-Fi signal or a router power-saving mode. Move closer to the router, or switch to 5 GHz |
| The update window says "Update Error!" (… improperly signed and could not be validated) | Don't install that file another way: it was changed or damaged on the way. Try again later; if it keeps happening, open an issue on GitHub |
| Where's the log file | `~/Library/Logs/SofaPad.log` (when the app is opened from Finder). Each launch records the version and "Network interfaces: …"; updates are logged too ("有新版本", "安裝新版本", "更新中止") |

---

## Showing it to someone (demo page)

See [Try the demo page](#try-the-demo-page) at the top.

## Development

To run it from Terminal, run the tests, and see the file layout: [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). Making a release: [`docs/RELEASING.md`](docs/RELEASING.md). The Mac ↔ phone protocol, for an iPhone app later: [`docs/PROTOCOL.md`](docs/PROTOCOL.md). The development process is recorded in [`process/`](process/) (in Chinese).

## License

MIT. See [LICENSE](LICENSE).
