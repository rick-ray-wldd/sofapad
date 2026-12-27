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
}
