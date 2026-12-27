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

/// Review 3: the clipboard steps of a paste (CGInjector uses them with NSPasteboard).
final class SOFA14ClipboardTests: XCTestCase {
    /// An item that cannot be made: the clipboard is not cleared at all.
    func testAnItemThatCannotBeMadeLeavesTheClipboardUntouched() {
        var cleared = 0
        let why = ClipboardSteps.put(prepare: { () -> String? in nil }, replace: { _ in cleared += 1; return true },
                                     putBack: { cleared += 1; return (true, 0) }, changeCount: { 0 })
        XCTAssertEqual(why, "clipboard")
        XCTAssertEqual(cleared, 0)
    }

    /// The write fails and so does the first put-back: tried again while the clipboard is as that try left it, and a
    /// second failure is said ("clipboard-lost"), not hidden.
    func testAFailedPutBackIsRetriedWhileOursAndThenSaid() {
        var count = 10
        var tries = 0
        let lost = ClipboardSteps.put(prepare: { "text" }, replace: { _ in count += 1; return false },
                                      putBack: { tries += 1; count += 1; return (false, count) }, changeCount: { count })
        XCTAssertEqual(lost, "clipboard-lost")
        XCTAssertEqual(tries, 2)
        tries = 0
        let back = ClipboardSteps.put(prepare: { "text" }, replace: { _ in false },
                                      putBack: { tries += 1; return (tries == 2, count) }, changeCount: { count })
        XCTAssertEqual(back, "clipboard", "back on the second try")
    }

    /// Someone copied something between the failed put-back and the retry: theirs stays.
    func testNoRetryOnceSomethingElseWroteToTheClipboard() {
        var count = 10
        var tries = 0
        let ok = ClipboardSteps.restore(putBack: { tries += 1; count += 1; let c = count; count += 1; return (false, c) },
                                        changeCount: { count })
        XCTAssertFalse(ok)
        XCTAssertEqual(tries, 1)
    }
}
