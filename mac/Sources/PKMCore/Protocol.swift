import Foundation

public enum MouseButton: String, Equatable {
    case left, right, middle
}

/// Version of the Mac ↔ phone protocol (docs/PROTOCOL.md): an integer of its own, not the app version (SOFA-12).
/// The Mac says which version it speaks in `hello` (`v`, and `vmin`, the oldest it still accepts); a client says which
/// one it speaks in `pair_request` and `auth` (`v`). The Mac accepts its own version and the one before it. A client
/// that sends no `v` is a phone page from before 4.5: it speaks version 1.
public enum ProtocolVersion {
    /// 1: SofaPad 4.0–4.4. 2: SofaPad 4.5 (clients send `v`; `hello` has `vmin`; auth_fail reason "protocol", 4426).
    public static let current: Int = {
        #if DEBUG
        // tests only: a Mac that speaks another version (tools/sofa12-follow.mjs); not in release builds
        if let s = ProcessInfo.processInfo.environment["PKM_TEST_PROTOCOL"], let v = Int(s) { return v }
        #endif
        return 2
    }()
    public static var oldest: Int { current - 1 }
    public static func accepts(_ v: Int) -> Bool { v >= oldest && v <= current }
}

/// Messages from the phone. JSON objects with a short "t" type field (see design/SPEC.md §4).
public enum ClientMessage: Equatable {
    /// `v`: the protocol version the client speaks (1 when it sends none).
    case pairRequest(device: String, v: Int)
    case auth(code: String?, proof: String?, device: String, sid: String, v: Int)
    case move(dx: Double, dy: Double)
    /// Absolute jump on the mini-map: x, y in 0…1 of the display under the cursor.
    case jump(x: Double, y: Double)
    case scroll(dx: Double, dy: Double)
    case click(MouseButton)
    case down(MouseButton)
    case up(MouseButton)
    case text(id: Int, text: String)
    case key(id: Int, name: String, mods: [String], repeat: Int)
    /// SOFA-6 cursor pad: an arrow key with Shift and/or Option only (CaretPolicy). Not acked, like a move.
    case caret(key: String, mods: [Modifier], repeat: Int)
    case releaseAll
    case ping(ts: Double)

    public enum DecodeError: Error, Equatable {
        case notJSON
        case missingType
        case unknownType(String)
        case badField(String)
    }

    public static func decode(_ text: String) throws -> ClientMessage {
        guard let data = text.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw DecodeError.notJSON }
        guard let t = obj["t"] as? String else { throw DecodeError.missingType }

        func num(_ k: String) throws -> Double {
            guard let v = obj[k] as? NSNumber, CFGetTypeID(v) != CFBooleanGetTypeID(), v.doubleValue.isFinite else {
                throw DecodeError.badField(k)
            }
            return v.doubleValue
        }
        func int(_ k: String) throws -> Int {
            let d = try num(k)
            guard d == d.rounded(), abs(d) < 9e15 else { throw DecodeError.badField(k) }
            return Int(d)
        }
        func str(_ k: String) throws -> String {
            guard let v = obj[k] as? String else { throw DecodeError.badField(k) }
            return v
        }
        func button() throws -> MouseButton {
            let raw = (obj["b"] as? String) ?? "left"
            guard let b = MouseButton(rawValue: raw) else { throw DecodeError.badField("b") }
            return b
        }

        switch t {
        case "pair_request":
            return .pairRequest(device: (obj["device"] as? String) ?? "", v: obj["v"] == nil ? 1 : try int("v"))
        case "auth":
            let code = obj["code"] as? String
            let proof = obj["proof"] as? String
            guard code != nil || proof != nil else { throw DecodeError.badField("code/proof") }
            return .auth(code: code, proof: proof, device: (obj["device"] as? String) ?? "", sid: (obj["sid"] as? String) ?? "",
                         v: obj["v"] == nil ? 1 : try int("v"))
        case "move": return .move(dx: try num("dx"), dy: try num("dy"))
        case "jump": return .jump(x: try num("x"), y: try num("y"))
        case "scroll": return .scroll(dx: (try? num("dx")) ?? 0, dy: try num("dy"))
        case "click": return .click(try button())
        case "down": return .down(try button())
        case "up": return .up(try button())
        case "text": return .text(id: try int("id"), text: try str("s"))
        case "key":
            let mods = (obj["mods"] as? [String]) ?? []
            let n = obj["n"] == nil ? 1 : try int("n")
            guard (1...200).contains(n) else { throw DecodeError.badField("n") }
            return .key(id: try int("id"), name: try str("k"), mods: mods, repeat: n)
        case "caret":
            let k = try str("k")
            guard CaretPolicy.keys.contains(k) else { throw DecodeError.badField("k") }
            var mods: [Modifier] = []
            for raw in (obj["mods"] as? [String]) ?? [] {
                guard let m = Modifier.parse(raw), CaretPolicy.modifiers.contains(m) else { throw DecodeError.badField("mods") }
                if !mods.contains(m) { mods.append(m) }
            }
            let n = obj["n"] == nil ? 1 : try int("n")
            guard (1...CaretPolicy.maxRepeat).contains(n) else { throw DecodeError.badField("n") }
            return .caret(key: k, mods: mods, repeat: n)
        case "release_all": return .releaseAll
        case "ping": return .ping(ts: try num("ts"))
        default: throw DecodeError.unknownType(t)
        }
    }
}

public enum ServerMessage {
    public static func encode(_ fields: [String: Any]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: fields, options: [.sortedKeys]),
              let s = String(data: data, encoding: .utf8) else { return "{}" }
        return s
    }
}

/// What the session needs from the operating system. The real implementation posts CGEvents;
/// tests use `RecordingInjector`.
public protocol InputInjector: AnyObject {
    func moveBy(dx: Double, dy: Double)
    /// x, y in 0…1 of the display the cursor is on.
    func jump(x: Double, y: Double)
    func scroll(dx: Double, dy: Double)
    func click(_ button: MouseButton)
    func press(_ button: MouseButton, down: Bool)
    /// Types text. Returns the method actually used ("type" or "paste").
    @discardableResult func type(_ text: String) -> String
    func key(_ stroke: KeyStroke)
    func releaseAll()
    /// nil when unknown. False means events will be dropped by macOS (no Accessibility permission).
    var hasPermission: Bool { get }
    /// True while macOS Secure Input is on (password fields); typed text is blocked then.
    var secureInputActive: Bool { get }
    /// Size in points of the display the cursor is on (for the phone's mini-map).
    var screenSize: (width: Double, height: Double) { get }
    /// True while the Mac shows the lock screen. Nothing is injected then: keys would land in the
    /// login window's password field.
    var screenLocked: Bool { get }
    /// macOS shortcuts the phone's gestures rely on that are switched off (SystemShortcutCheck names).
    var disabledSystemShortcuts: [String] { get }
    /// Spaces (desktops + full-screen apps) on the display that has the most; nil when unknown.
    var spaceCount: Int? { get }
    /// SOFA-14 review: why the last `type` / `key` did not go out, if the Mac knows (an event that could not be made or
    /// was held back, a clipboard that could not be written), and clears it. nil = it went out — which does not mean
    /// the window in front took it (an app may ignore a paste); the Mac cannot know that.
    func takeFailure() -> String?
    /// Review 4: something the phone should be told that happened after its ack went (`clipboard_lost`: the clipboard
    /// could not be put back after a paste), and clears it.
    func takeNotice() -> String?
}

public extension InputInjector {
    var disabledSystemShortcuts: [String] { [] }
    var spaceCount: Int? { nil }
    func takeFailure() -> String? { nil }
    func takeNotice() -> String? { nil }
}

public final class RecordingInjector: InputInjector {
    public enum Event: Equatable {
        case move(Double, Double)
        case jump(Double, Double)
        case scroll(Double, Double)
        case click(MouseButton)
        case press(MouseButton, Bool)
        case type(String)
        case key(KeyStroke)
        case releaseAll
    }

    public private(set) var events: [Event] = []
    public var hasPermission = true
    public var secureInputActive = false
    public var screenSize: (width: Double, height: Double) = (1920, 1080)
    public var screenLocked = false
    public var disabledSystemShortcuts: [String] = []
    public var spaceCount: Int?
    /// Tests: the next `type` / `key` "fails" with this reason (recorded all the same).
    public var failure: String?
    private var failed: String?
    private let lock = NSLock()
    public var onEvent: ((Event) -> Void)?

    public init() {}

    private func record(_ e: Event) {
        lock.lock(); events.append(e); lock.unlock()
        onEvent?(e)
    }

    public var snapshot: [Event] { lock.lock(); defer { lock.unlock() }; return events }
    public func reset() { lock.lock(); events = []; lock.unlock() }

    public func moveBy(dx: Double, dy: Double) { record(.move(dx, dy)) }
    public func jump(x: Double, y: Double) { record(.jump(x, y)) }
    public func scroll(dx: Double, dy: Double) { record(.scroll(dx, dy)) }
    public func click(_ button: MouseButton) { record(.click(button)) }
    public func press(_ button: MouseButton, down: Bool) { record(.press(button, down)) }
    public func type(_ text: String) -> String { record(.type(text)); failNow(); return "type" }
    public func key(_ stroke: KeyStroke) { record(.key(stroke)); failNow() }
    private func failNow() { if let f = failure { failed = f; failure = nil } }
    public func releaseAll() { record(.releaseAll) }
    public func takeFailure() -> String? { defer { failed = nil }; return failed }
    public var notice: String?
    public func takeNotice() -> String? { defer { notice = nil }; return notice }
}
