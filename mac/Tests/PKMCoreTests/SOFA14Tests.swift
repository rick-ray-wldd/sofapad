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
