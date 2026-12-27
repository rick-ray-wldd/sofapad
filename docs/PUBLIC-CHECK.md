# Public release check

SofaPad 4.0 was developed as "Phone KeyMouse" in a private repository. This repository received it as **one import
commit**, not its history: that history (54 commits) contains private details in every revision, including the
author's email in the commit metadata. The private history stays with the owner.

Checked on 2026-10-28 before the import: the whole private working tree and all of its git history were scanned; the
exported tree was scanned again afterwards.

## What was never in the history

No API keys, private keys, certificates, tokens, passwords or real pairing codes were ever committed (server logs
print the pairing code as `******`; codes in the tests are fixed fakes).

## What was changed or left out

| Category | Treatment | Places |
|---|---|---|
| Computer names (hostnames) | replaced with `<desktop>.local` / `<laptop>`; in code and tests with example names | 7 |
| The real LAN IP address | `192.168.x.x` in the records; `192.168.1.20` in code and tests | 24 |
| A public IP used as a test example | documentation range `203.0.113.5` / `x.x.x.x` | 2 |
| User name and local paths | `user`, `~/…`, or the repository name | 33 |
| IDs of the owner's personal-assistant system (station, task, project, run, terminal) and its file names | replaced with `S-…`, `T-…`, or a short description | 39 |
| Email addresses and account names | removed | 3 |
| Names of other people; the owner's unrelated work | removed or replaced with a short description | 4 |
| A user prompt about a conversation with another person (P-22) | replaced with a summary, as noted in the file | 1 |
| Test logs listing local paths, other running apps and their process ids | not included (the results files are) | 9 files |
| Three screenshots showing real network addresses | not included; 4.0 has the same window drawn with example addresses | 3 files |
| A planning note unrelated to the product, with a third party's email | not included | 1 file |
| A VPN (Tailscale) address in the test logs | `100.x.x.x` | 23 |
| One-time pairing codes printed by the test servers (expired, made for one run) | `******`, as the app's own log prints them | 23 |
| What the coordinator was busy with at the time | "busy with other work" | 3 |

Every process file in `process/` starts with a note saying it is the public version. The owner's own prompts are
kept word for word (as in the earlier SofaPad records), apart from the items above.

Kept on purpose: the owner's first name and prompts, the model names "Mac mini" and "MacBook Neo" (not network
names), the description of how the work was coordinated (with the ids removed), the coordinator's log, the plan to
share the project, and process ids and window numbers in the test logs.

## Final search (2026-10-28)

A search of this tree outside `legacy/` for every removed value — user and computer names, the LAN and campus
addresses, the whole 100.64.0.0/10 range, local paths, assistant-system ids and files, email and account names,
other people's names, the coordinator's other work, and six-digit pairing codes — finds 5 lines in 4 files (and
this file, which quotes them), none of them private:

| File | What matches | Why it stays |
|---|---|---|
| `mac/Tests/PKMCoreTests/ParsingTests.swift` | `100.64.0.1` | made-up example: addresses in this range must be refused |
| `mac/Tests/PKMCoreTests/LANURLsTests.swift` | `100.96.4.2`; `#pair=123456` | made-up examples: a VPN interface is not offered; the shape of a pairing link |
| `process/dispatch/DISPATCH-PKM-4.md`, `process/ISSUES.md` | `100.64.0.0/10` | the name of the range, not an address |

The same search over `legacy/` finds nothing.

The Python version in `legacy/v0.2-python/` was moved as it was; its own history in this repository is unchanged.

## 4.1 (2026-10-28)

Before the 4.1 commit, the same search over the whole tree, plus the computer's own local host name, LAN address and
Tailscale addresses (IPv4 and IPv6) read from its interfaces at the time, finds none of those real values. Besides the
lines in the table above it finds only made-up test values:

| File | What matches | Why it stays |
|---|---|---|
| `mac/Tests/PKMCoreTests/SOFA5Tests.swift` | `100.64.0.1`, `100.127.255.254`, `fd7a:115c:a1e0::1`, `fd7a:115c:a1e0:ab12::5` | made-up examples: the two ends of the Tailscale range, refused until the switch is on |

`100.64.0.0/10` and `fd7a:115c:a1e0::/48` now also appear in the code, README and records as the names of the ranges
that the "允許 Tailscale 裝置" switch covers. The added lines were also checked for every private IPv4 range, IPv6
addresses, `.local` names, local paths, email addresses, six-digit codes and assistant-system ids: only example values
(`192.168.1.20`, `10.0.0.5`, `2001:db8::/32`, `Studio.local`, …). The test logs in `design/evidence/sofa5/` show this
computer's Tailscale address as `100.x.x.x`. The four new screenshots show only example addresses.

## 4.2 (2026-10-29)

Before the 4.2 commit, the same search over the whole tree, with the computer's own local host name, LAN address and
Tailscale addresses read from its interfaces at the time: none of those real values, and no new matches besides the
made-up test values listed above (`SOFA6Tests.swift` uses `192.168.1.20` only). The added lines were checked again for
every private IPv4 range, IPv6, `.local` names, local paths, email addresses, six-digit codes, assistant-system ids and
names of other projects: only example values, the names of the Tailscale ranges, and the made-up test sentence of
`tools/pkm33-send-clear.mjs` in its results file. The release zip is built from the same tree (`tools/package.sh`) and
holds the app, the release notes, the install guide and the licence. Every file in it was searched too. The first
search read the executable with `strings`: it found one absolute source path with the user name, compiled in from
`#filePath` since 4.0 (process/ISSUES.md I-46; release builds no longer contain it), but `strings` on macOS skips the
symbol table, where the release build had left 47 more absolute paths as its debug map. The coordinator's scan found
them before anything was uploaded (I-47). `tools/build-app.sh` now keeps that map in a dSYM outside the app, strips it
from the app, and fails if the repo path or the home folder is anywhere in the app. The new zip was searched byte by
byte, every file including the executable, for `/Users/`, the home folder, the account and full name, the computer's
names, its LAN and Tailscale addresses read from its interfaces, any address in the private ranges, email addresses
and the assistant-system ids: none of the real values. The only private-range matches are the self-test's example
`192.168.1.20` and the Tailscale range name `100.64.0.0/10` in the menu text
([`design/evidence/sofa6/release-zip-scan.txt`](../design/evidence/sofa6/release-zip-scan.txt)). The two new
screenshots show only the test page.

## 4.3 (2026-10-30)

Before the push, every line added since 4.2.0 (`origin/main..HEAD`: the 4.3 commits, the demo page, the READMEs,
the records and the test results) was searched, with this computer's account and full name, its computer and local
host names, the git user name and its LAN and Tailscale addresses (IPv4 and IPv6) read from its interfaces at the
time: none of those real values. Also searched: every private IPv4 range and the whole 100.64.0.0/10, Tailscale IPv6,
`.local` names, local paths, email addresses, six-digit numbers and pairing-code patterns, assistant-system ids and
names, and other people's names. What it finds is only:

| Where | What matches | Why it stays |
|---|---|---|
| `design/evidence/sofa8/release-zip-scan.txt`, `design/evidence/sofa9/release-zip-scan.txt` | the range names `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `fd7a:115c:a1e0::/48`; `192.168.1.20`; `/Users/` | the list of what the zip was searched for, with 0 or the known example hits |
| test results in `design/evidence/sofa8/`, `design/evidence/sofa9/` | six-digit numbers | milliseconds and pixel areas, not codes |
| `pkm33-send-clear` results | 「我在 Orca 說的私人內容…」 | the made-up test sentence, as in 4.2 |
| README links | `rick-ray-wldd` | the repository's own address |

One name was taken out before anything was pushed: a SOFA-8 test result named the assistant system's folder; the
unpushed commit was rewritten to describe it instead. The release zip was searched byte by byte again
([`design/evidence/sofa9/release-zip-scan.txt`](../design/evidence/sofa9/release-zip-scan.txt)): the same example
values as 4.2 and nothing real. The new screenshots show only the demo page and the test phone page (example values).

## 4.4 (2026-10-31)

Before the 4.4.0 commit, every line it adds to tracked files and every new file (the dictionaries, `boot.js`,
`i18n.js`, the tests, the release notes, the dispatch, the test results and the 24 new screenshots) was read as raw
bytes and searched, with this computer's account and full name, its computer and local host names, the git user
name, its LAN addresses (IPv4 and IPv6) read from its interfaces at the time and the owner's email address: none of
those real values. Also searched: `/Users/` and the home folder, any email address, every private IPv4 range and the
whole 100.64.0.0/10, Tailscale IPv6, `.local` names, six-digit numbers and pairing-code patterns, assistant-system ids
(station, workspace, project, task, run, message and terminal ids, the session's own ids), the assistant system's name
and files, and token formats. What it finds is only:

| Where | What matches | Why it stays |
|---|---|---|
| `design/evidence/sofa10/pkm33-send-clear-sofa10.json` | 「我在 Orca 說的私人內容…」 | the made-up test sentence, as in 4.2 and 4.3 |
| `process/dispatch/DISPATCH-SOFA-10.md` | `100.64.0.0/10` | the name of the range to search for |
| `design/evidence/sofa10/v2-touch-area-run.json` | six-digit numbers | pixel areas, not codes |

The screenshots show only the test page against the dry-run Mac, whose name is the model's default ("Mac mini").
The release zip was searched byte by byte too
([`design/evidence/sofa10/release-zip-scan.txt`](../design/evidence/sofa10/release-zip-scan.txt)): the same example
values as 4.2 and 4.3 and nothing real; no debug map in the executable.

## SOFA-11: the logo in the README (2026-10-31)

Before the commit, every added line and every new file (the brand SVGs and PNGs, `design/brand/README.md`, the eight
README screenshots, the render results and the dispatch) was read as raw bytes and searched with the same list as 4.4:
none of this computer's or the owner's real values, no local paths, email addresses, private or VPN addresses,
`.local` names, pairing codes, assistant-system ids or token formats. The one "email-like" match is inside a PNG's
compressed image data. `rick-ray-wldd` is the repository's own address (the badge links). The SVGs hold only `svg`,
`g`, `rect` and `path` elements: no metadata, comments, ids, fonts or file paths. The PNGs have no text or EXIF
chunks (IHDR, IDAT, IEND only). The private folder the logo came from is not named anywhere in the repository.

## 4.5 (2026-11-01)

Before the 4.5.0 commits were handed over, all 56 files they add or change (3,498 added lines: the Swift and web code,
the tests, `docs/PROTOCOL.md`, `docs/RELEASING.md`, the release notes, the scripts, the dispatch, the test results and
the screenshots) were read as raw bytes and searched with the same list as 4.4: none of this computer's or the owner's
real values (account, full name, computer and host names, git user name, LAN addresses read from its interfaces,
email address), no local paths. What the added lines match is only:

| Where | What matches | Why it stays |
|---|---|---|
| `design/evidence/sofa12/pkm33-send-clear-sofa12.json` | 「我在 Orca 說的私人內容…」 | the made-up test sentence, as in 4.2–4.4 |
| `process/DECISIONS.md`, `process/TIMELINE.md`, the dispatch | "Orca" | the owner's own words: SofaPad should update itself "like Orca" |
| `web/test/follow.test.mjs`, `SOFA12Tests.swift` | `#pair=123456`, `192.168.1.20` | made-up example values, as in the older tests |
| `docs/PROTOCOL.md` | `100.64.0.0/10`, `fd7a:115c:a1e0::/48` | the Tailscale ranges, described |

**The update key.** SofaPad's EdDSA private key lives only in the login Keychain of the Mac that makes releases. For
this check it was exported by Sparkle's own tool into a private temporary folder, searched for, and the folder removed:
it is in none of the 412 tracked files, nowhere in the whole git history, not in `dist/release/` or the unpacked zip,
and not in `design/`, `docs/` or `process/`. Only its public half is in the repository
(`tools/sparkle-public-key.txt`), as it is meant to be. The end-to-end test signs with a throwaway key made for each
run, kept in `dist/update-test/` (not in git).

**The release zip** (`SofaPad-4.5.0-macOS.zip`, 116 files, now with Sparkle.framework inside the app), `appcast.xml`
and `RELEASE-NOTES-4.5.0.md` were searched byte by byte: nothing real. They match only an email address in
`Sparkle-LICENSE.txt` (a copyright line in Sparkle's licence, which has to ship with it), the example address in the
app's help text and the Tailscale range in its menu (both as in 4.2–4.4), and the word "Orca" in a code comment. The
release executable has none of the test switches (`SofaPadTest…`, `PKM_TEST_…`; `tools/build-app.sh` checks) and no
local paths.

**The end-to-end update test** (2026-11-02, before its results were committed): `update-e2e.json`,
`update-e2e-video.json` and the eight `update-*.png` screenshots were searched the same way. One log line kept in
`update-e2e.json` named the test app's folder, which is under the home folder; the test now writes `~` for the home
folder in everything it saves, and that file was corrected the same way (one place). What remains is only
`127.0.0.1`, the test app's own pairing codes (a throwaway app on 127.0.0.1, gone after the test), and the Tailscale
range in its menu. The screenshots show only the test app's windows and menu (taken by window, nothing behind them)
and the test page; the Mac is the model's default name ("Mac mini"). The video (`dist/sofa12/sofa12-update.mp4`, not
in git) was checked in frames taken every 1.4 s and at its key moments: the recording's backdrop window, the test
app's windows and the test page only.

## 4.5.1 (2026-11-02)

Before the 4.5.1 commits were handed over, all 20 files they add or change since 4.5.0 (255 added lines in tracked
files, this section included, and the new evidence, screenshot and dispatch) were read as raw bytes with the same list as 4.5, plus two
things new in this release: the name of the Developer ID certificate's holder, and anything shaped like an Apple
app-specific password. None of this computer's or the owner's real values, no local paths, no internal addresses, no
pairing codes in the added lines, and none of the two new things. The repository names the team id (`9B5Z3H3KLW`),
which every signed copy carries anyway, and writes the holder's name as `<name>` where an output printed it. What
the new files match is only what 4.5 already had: the update test's throwaway pairing code on 127.0.0.1 and the
Tailscale range in its menu (`update-e2e-devid.json`), and "100.64/10" as words in the dispatch.

**Signing secrets.** The Developer ID private key and the notarization password never left the login Keychain:
`codesign` used the key in place (after the owner allowed it, I-58), and `notarytool` was given only the Keychain
profile's name. The EdDSA key was exported once for this check into a private temporary folder, searched for and the
folder removed: it is in none of the 424 tracked files, none of the new files, nowhere in the git history, not in
`dist/release/` or the unpacked zip, not in `design/`, `docs/` or `process/`.

**The release zip** (`SofaPad-4.5.1-macOS.zip`, 117 files), `appcast.xml` and `RELEASE-NOTES-4.5.1.md`, byte by byte:
the same matches as 4.5.0 (the email address in Sparkle's licence, the example address in the app's help text, the
Tailscale range in its menu, "Orca" in a code comment), and the certificate holder's name inside the code signatures
of the executables: a Developer ID signature carries its certificate, and `codesign -dv` shows the name to anyone.
That is how signing works, and it stays.

**Screenshots and outputs.** `design/screenshots/sofa451/gatekeeper-first-open.png` is macOS's own question, taken by
window: the app's name, "Safari downloaded this file today at 8:21 PM", nothing behind it. In `verify.txt` and
`release-log.txt` the paths are relative to the repository and the holder's name is `<name>`; Apple's HTTP exchange
from `stapler validate -v` (request ids, record names, the ticket's bytes) is left out.

## 5.0.0 (2026-12-27)

Before the 5.0.0 commits were handed over, every line they add since 4.5.2 (about 3,400 added lines: the page, the
shortcut row, the tests and their results, the release notes and docs) was searched with the same list as 4.5.2: none
of this computer's or the owner's real values (account, host and git user names, email addresses), no local paths, no
addresses in 192.168/16, 10/8, 172.16/12 or 100.64/10, no internal ids, and nothing from the owner's private assistant
files. The screenshots were searched as bytes too. They show only what the page shows on 127.0.0.1 against a dry-run
Mac; the Mac's name in them is macOS's default "Mac mini", as in the 4.5.2 screenshots. The design mock
(`design/sofa14/mock.html`) is a static page with made-up text.

The commits' metadata was checked as well, not only their content: the author and committer of every 5.0.0 commit is
the one identity (name and address) the earlier commits on the public main already carry, so pushing publishes no
new name or address; the `Co-Authored-By` line in each message is Anthropic's public noreply address, which the public
main's history already contains. The commit messages were searched with the same list as the files. After the review
fixes (a second round of commits) the files, messages and metadata were searched again; the result is in the
delivery record.

What each search covers (after the fourth review): the **text** of every added line and every commit message, with
the list above; the **screenshots** as bytes with `strings` (file names, metadata and text chunks), which does not
read what the picture shows — what they show was looked at by eye; the **test records** (`design/evidence/*.json`)
with the same list. Those records hold random values a dry-run Mac server on 127.0.0.1 makes up: the `boot` id, made
once when the server starts and shared by every connection to it until it stops, and the pairing `nonce`: each connection
gets one, the challenge for proving the token on that connection. Neither is tied to an account, computer or person, and both are gone
with the test run; they are not the internal ids the list is about.

## 4.5.2 (2026-11-19)

Before the 4.5.2 commits were handed over, all files they add or change since 4.5.1 (about 1,200 added lines: the page
fix, the tests and their results, the screenshots, the release notes and docs, the process records) were searched
with the same list as 4.5.1: none of this computer's or the owner's real values (account, computer and host names, git
user name, email address, the LAN and Tailscale addresses read from its interfaces), no local paths, no addresses in
192.168/16, 10/8 or 100.64/10, and nothing from the owner's private assistant files. The screenshots were searched as
bytes too. They show only what the page shows on 127.0.0.1 (the iOS Simulator's Safari pill reads "127.0.0.1"). The
owner's own screenshot, which shows the phone's LAN address, is not in the repository; the problem is described in
words (process/ISSUES.md I-61).
