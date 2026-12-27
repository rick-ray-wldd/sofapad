import XCTest
@testable import PKMCore

/// SOFA-14 (5.0) review: a text shortcut must type the same characters whichever way the Mac puts text in.
/// Paste mode (long text, or an input method active) inserts the characters as they are; typing mode (TextPlanner)
/// turns "\n" and "\t" into real Return / Tab presses — which would send a message or move to the next field. The
/// phone therefore refuses control characters in a text shortcut (web/js/quick.js `problem`); these are the texts
/// it accepts, and for them both modes give exactly the text, with no key press.
final class SOFA14Tests: XCTestCase {
    /// What the phone accepts in a text shortcut: no U+0000–U+001F, no U+007F.
    private func phoneAccepts(_ s: String) -> Bool {
        !s.unicodeScalars.contains { $0.value < 0x20 || $0.value == 0x7F }
    }

    private func typedAsText(_ steps: [TextStep]) -> String? {
        var out = ""
        for step in steps {
            guard case .unicode(let u) = step else { return nil }   // a Return / Tab press: not the same as pasting
            out += u
        }
        return out
    }

    func testAcceptedShortcutTextsTypeTheSameAsPaste() {
        let samples = ["continue", "/", "請用三句話解釋上面的內容", "LGTM 👍", "👨‍👩‍👧 family", "a  b", "x = 1; y = 2",
                       String(repeating: "長", count: 2000)]
        for s in samples {
            XCTAssertTrue(phoneAccepts(s), s)
            for maxUTF16 in [1, 20] {
                XCTAssertEqual(typedAsText(TextPlanner.plan(s, maxUTF16: maxUTF16)), s, "typing mode types exactly the text (\(maxUTF16))")
            }
        }
    }

    func testNewlineAndTabAreKeyPressesInTypingModeSoThePhoneRefusesThem() {
        for s in ["line1\nline2", "a\tb", "a\r\nb", "a\rb"] {
            XCTAssertFalse(phoneAccepts(s), s.debugDescription)
            XCTAssertNil(typedAsText(TextPlanner.plan(s)), "typing mode presses Return / Tab for \(s.debugDescription)")
        }
    }
}

/// SOFA-14 review 2: an ack says the Mac sent the text or key on. When the Mac knows it did not — no Accessibility
/// permission (macOS drops the events), an event it could not make or that was held back, a clipboard it could not
/// write — the ack is negative, so the phone does not press the ⏎ that would follow a text shortcut.
final class SOFA14AckTests: XCTestCase {
    var sent: [[String: Any]] = []
    let injector = RecordingInjector()
    let pairing = PairingManager(storeURL: nil)

    private func paired() -> ControlSession {
        let s = ControlSession(peerIP: "127.0.0.1", injector: injector, pairing: pairing, dedup: DedupStore(),
                               send: { [unowned self] in self.sent.append(try! JSONSerialization.jsonObject(with: Data($0.utf8)) as! [String: Any]) },
                               close: { _, _ in })
        s.start()
        s.handleAndWait(#"{"t":"auth","code":"\#(pairing.code)","sid":"p"}"#)
        return s
    }
    private func ack(_ id: Int) -> [String: Any]? { sent.last { $0["t"] as? String == "ack" && $0["id"] as? Int == id } }

    /// Fails before the fix: the text was acked ok (and the phone pressed ⏎) though macOS dropped every event.
    func testNoPermissionGivesANegativeAckAndInjectsNothing() {
        let s = paired()
        injector.hasPermission = false
        s.handleAndWait(#"{"t":"text","id":1,"s":"continue"}"#)
        XCTAssertEqual(ack(1)?["ok"] as? Bool, false)
        XCTAssertEqual(ack(1)?["err"] as? String, "permission")
        s.handleAndWait(#"{"t":"key","id":2,"k":"enter"}"#)
        XCTAssertEqual(ack(2)?["ok"] as? Bool, false)
        XCTAssertEqual(injector.snapshot, [])
    }

    func testAKnownInjectionFailureGivesANegativeAck() {
        let s = paired()
        injector.failure = "clipboard"
        s.handleAndWait(#"{"t":"text","id":1,"s":"繼續"}"#)
        XCTAssertEqual(ack(1)?["ok"] as? Bool, false)
        XCTAssertEqual(ack(1)?["err"] as? String, "inject")
        XCTAssertEqual(ack(1)?["why"] as? String, "clipboard")
        injector.failure = "guard"
        s.handleAndWait(#"{"t":"key","id":2,"k":"enter"}"#)
        XCTAssertEqual(ack(2)?["err"] as? String, "inject")
        s.handleAndWait(#"{"t":"text","id":3,"s":"ok"}"#)
        XCTAssertEqual(ack(3)?["ok"] as? Bool, true, "a failure is cleared after its ack")
    }

    /// Review 3: fails before the fix. A refused id sent again was answered `ok: true` (dup), and the next login's
    /// `last` covered it with no word of the refusal, so a phone that lost the negative ack took it as typed.
    func testARefusedIdStaysRefusedAndIsReportedOnReconnect() {
        let dedup = DedupStore()
        let make = { () -> ControlSession in
            let s = ControlSession(peerIP: "127.0.0.1", injector: self.injector, pairing: self.pairing, dedup: dedup,
                                   send: { [unowned self] in self.sent.append(try! JSONSerialization.jsonObject(with: Data($0.utf8)) as! [String: Any]) },
                                   close: { _, _ in })
            s.start()
            return s
        }
        let s = make()
        s.handleAndWait(#"{"t":"auth","code":"\#(pairing.code)","sid":"p"}"#)
        let token = sent.first { $0["t"] as? String == "auth_ok" }?["token"] as? String ?? ""
        injector.failure = "clipboard"
        s.handleAndWait(#"{"t":"text","id":5,"s":"繼續"}"#)
        XCTAssertEqual(ack(5)?["err"] as? String, "inject")
        sent.removeAll()
        s.handleAndWait(#"{"t":"text","id":5,"s":"繼續"}"#)
        XCTAssertEqual(ack(5)?["ok"] as? Bool, false, "the same id again: the same answer, not ok")
        XCTAssertEqual(ack(5)?["err"] as? String, "inject")
        XCTAssertEqual(ack(5)?["dup"] as? Bool, true)
        injector.hasPermission = false
        s.handleAndWait(#"{"t":"key","id":6,"k":"enter"}"#)
        injector.hasPermission = true
        s.handleAndWait(#"{"t":"key","id":7,"k":"escape"}"#)
        XCTAssertEqual(ack(7)?["ok"] as? Bool, true)
        // the phone lost those acks and logs in again: 5 and 6 are named as not typed, though `last` is 7
        sent.removeAll()
        let again = make()
        let proof = PairingManager.proof(token: token, nonce: again.nonce)
        again.handleAndWait(#"{"t":"auth","proof":"\#(proof)","sid":"p"}"#)
        let ok = sent.first { $0["t"] as? String == "auth_ok" }
        XCTAssertEqual(ok?["last"] as? Int, 7)
        XCTAssertEqual(Set((ok?["skipped"] as? [Int]) ?? []), [5, 6])
    }
}

/// Reviews 3–4: the clipboard steps of a paste (CGInjector uses them with NSPasteboard), on a model clipboard: a
/// change count, what it holds, and another app that copies something right after one of our clears. Like
/// NSPasteboard, a write only lands while the clipboard is still at the generation our last clear made.
final class SOFA14ClipboardTests: XCTestCase {
    final class Board {
        var count = 10
        var holds = ["Ray's text"]
        var clears = 0
        var otherAppAfterClear: Int?   // after this clear, another app copies "other app"
        var failWrites = 0             // the next writes that fail
        var generation = 10
        func clear() -> Int {
            clears += 1
            holds = []
            count += 1
            generation = count
            if clears == otherAppAfterClear { holds = ["other app"]; count += 1 }
            return generation
        }
        func write(_ x: [String]) -> Bool {
            guard count == generation, failWrites == 0 else { failWrites = max(0, failWrites - 1); return false }
            holds = x
            count += 1
            return true
        }
    }

    private func put(_ b: Board, backup: Bool = true) -> String? {
        let saved = b.holds
        return ClipboardSteps.put(prepare: { ["pasted"] }, makeBackup: { backup ? saved : nil }, captured: b.count, clear: b.clear,
                                  write: b.write, writeBack: b.write, changeCount: { b.count })
    }

    func testABackupThatCannotBeMadeLeavesTheClipboardUntouched() {
        let b = Board()
        XCTAssertEqual(put(b, backup: false), "clipboard")
        XCTAssertEqual(b.clears, 0)
        XCTAssertEqual(b.holds, ["Ray's text"])
    }

    func testAFailedWritePutsTheBackupBack() {
        let b = Board()
        b.failWrites = 1
        XCTAssertEqual(put(b), "clipboard")
        XCTAssertEqual(b.holds, ["Ray's text"])
    }

    /// Fails before the fix: after a failed put-back, the old steps read the change count — by then the other app's —
    /// took it as theirs to retry, and cleared what the other app had just copied.
    func testAnotherAppCopyingDuringThePutBackKeepsItsContent() {
        let b = Board()
        b.failWrites = 2            // the item, then the first put-back
        b.otherAppAfterClear = 2    // right after the put-back's clear
        XCTAssertEqual(put(b), "clipboard-lost", "the old text is not back, and that is said")
        XCTAssertEqual(b.holds, ["other app"], "what the other app copied stays")
        XCTAssertEqual(b.clears, 2, "no clear after the clipboard was someone else's")
    }

    func testTheDelayedRestoreStopsWhenTheBackupCannotBeBuiltOrTheClipboardIsTheirs() {
        let b = Board()
        let ours = b.clear()
        XCTAssertTrue(b.write(["pasted"]))
        let after = b.count
        XCTAssertEqual(ClipboardSteps.restore(makeBackup: { () -> [String]? in nil }, ours: after, clear: b.clear,
                                              writeBack: b.write, changeCount: { b.count }), .failed)
        XCTAssertEqual(b.holds, ["pasted"], "not emptied when there is nothing whole to put back")
        b.holds = ["copied later"]; b.count += 1
        XCTAssertEqual(ClipboardSteps.restore(makeBackup: { ["Ray's text"] }, ours: after, clear: b.clear,
                                              writeBack: b.write, changeCount: { b.count }), .theirs)
        XCTAssertEqual(b.holds, ["copied later"])
        _ = ours
    }

    /// Review 5: a format that cannot be read makes no backup at all (not a partial one put back as if whole).
    func testAFormatThatCannotBeReadMakesNoBackup() {
        XCTAssertNil(ClipboardSteps.whole([[("public.utf8-plain-text", Data("a".utf8)), ("com.app.private", nil)]]))
        XCTAssertEqual(ClipboardSteps.whole([[("t", Data("a".utf8))], []])?.count, 2)
        XCTAssertEqual(ClipboardSteps.whole([[(String, Data?)]]())?.count, 0, "an empty clipboard is a whole backup")
    }

    /// Review 5, fails before the fix: another app copies while the backup is being built (after the clipboard was
    /// read): the first clear wiped what it had just copied.
    func testACopyWhileTheBackupIsBuiltIsNotCleared() {
        let b = Board()
        let captured = b.count
        let why = ClipboardSteps.put(prepare: { ["pasted"] }, makeBackup: { () -> [String]? in
            b.holds = ["other app"]; b.count += 1   // copied meanwhile
            return ["Ray's text"]
        }, captured: captured, clear: b.clear, write: b.write, writeBack: b.write, changeCount: { b.count })
        XCTAssertEqual(why, "clipboard")
        XCTAssertEqual(b.holds, ["other app"])
        XCTAssertEqual(b.clears, 0)
    }

    /// The phone hears of a put-back that failed after its ack went.
    func testANoticeGoesToThePhoneAtTheNextPing() {
        var sent: [[String: Any]] = []
        let injector = RecordingInjector()
        let pairing = PairingManager(storeURL: nil)
        let s = ControlSession(peerIP: "127.0.0.1", injector: injector, pairing: pairing, dedup: DedupStore(),
                               send: { sent.append(try! JSONSerialization.jsonObject(with: Data($0.utf8)) as! [String: Any]) },
                               close: { _, _ in })
        s.start()
        s.handleAndWait(#"{"t":"auth","code":"\#(pairing.code)","sid":"p"}"#)
        injector.notice = "clipboard_lost"
        s.handleAndWait(#"{"t":"ping","ts":1}"#)
        s.pushStatusIfChanged()
        XCTAssertTrue(sent.contains { $0["t"] as? String == "notice" && $0["k"] as? String == "clipboard_lost" })
        XCTAssertNil(injector.takeNotice())
    }
}
