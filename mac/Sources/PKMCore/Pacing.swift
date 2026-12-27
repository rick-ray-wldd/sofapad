import Foundation

/// Spacing between the parts of live typing on the Mac (I-21). With an input method such as Zhuyin active, text
/// goes in as clipboard + ⌘V. A receiving app (a terminal, an Electron app) can take "⌫⌫ then ⌘V" that arrive
/// together as one chunk and lose the ⌫ — the old word stays and the new one is pasted after it (Ray's 疊字).
/// A slow app also reads the clipboard for a ⌘V late, after the next paste has already replaced it.
/// So: text waits a moment after keys, keys wait after a paste, and a paste waits after the previous paste.
/// Key after key (holding ⌫) and text after text are not slowed down.
public struct InjectionPacer {
    public enum Kind: Equatable { case key, text, paste }

    public var keyToText: TimeInterval = 0.05
    public var pasteToKey: TimeInterval = 0.05
    public var pasteToPaste: TimeInterval = 0.15
    private var last: (kind: Kind, at: TimeInterval)?

    public init() {}

    /// Seconds to wait before doing `kind` at `now` (0 when it can go right away).
    public func wait(before kind: Kind, now: TimeInterval) -> TimeInterval {
        guard let last else { return 0 }
        let gap: TimeInterval
        switch (last.kind, kind) {
        case (.key, .text), (.key, .paste): gap = keyToText
        case (.paste, .key), (.paste, .text): gap = pasteToKey
        case (.paste, .paste): gap = pasteToPaste
        default: gap = 0
        }
        return max(0, gap - (now - last.at))
    }

    /// Record that `kind` finished at `at`.
    public mutating func did(_ kind: Kind, at: TimeInterval) {
        last = (kind, at)
    }
}

/// What the clipboard should go back to after a paste (I-21). Within a burst of pastes the clipboard still holds
/// our own temporary item from the previous paste; saving that would put dictated text on the clipboard at the end
/// and lose what the user had copied. So a paste that finds our item still there keeps the earlier snapshot.
public struct ClipboardKeeper<Snapshot> {
    private var held: (changeCount: Int, snapshot: Snapshot)?

    public init() {}

    /// The snapshot to restore after this paste. `changeCount` is the clipboard's count before writing.
    public mutating func snapshotForPaste(changeCount: Int, current: () -> Snapshot) -> Snapshot {
        if let held, held.changeCount == changeCount { return held.snapshot }
        return current()
    }

    /// Our item is on the clipboard now, with this change count.
    public mutating func wrote(changeCount: Int, restoring snapshot: Snapshot) {
        held = (changeCount, snapshot)
    }

    /// Restore only if nobody (us or the user) has written to the clipboard since this paste.
    public mutating func shouldRestore(ours: Int, now changeCount: Int) -> Bool {
        guard ours == changeCount else { return false }
        held = nil
        return true
    }
}

/// SOFA-14 reviews 3–4: the steps of a paste that touch the clipboard, apart from NSPasteboard so they can be tested.
/// `makeBackup` builds what the clipboard held as new items and checks every piece went in (nil if one did not);
/// it is called, and must succeed, before each clear. `clear` empties the clipboard and returns its new change count:
/// that generation is ours. Anything else writing to the clipboard ends our ownership, and nothing more is written.
public enum ClipboardSteps {
    /// Review 5: every format of every item read, or nil when one could not be — a backup missing a format would be
    /// put back as if whole.
    public static func whole<T>(_ items: [[(T, Data?)]]) -> [[(T, Data)]]? {
        var out: [[(T, Data)]] = []
        for item in items {
            var pairs: [(T, Data)] = []
            for (t, d) in item {
                guard let d else { return nil }
                pairs.append((t, d))
            }
            out.append(pairs)
        }
        return out
    }

    public enum Back: Equatable {
        case restored   // what it held is back
        case theirs     // something else wrote to it before we did anything: left alone
        case failed     // not back (could not be rebuilt or written, or something else wrote in between)
    }

    /// Puts the text's item on the clipboard. Both the item and a full backup are made and checked first: if either
    /// cannot be made, the clipboard is not touched. When writing the item fails, the backup goes back.
    /// - Returns: nil when the item is on the clipboard; else why not: `clipboard` (nothing lost) or `clipboard-lost`.
    /// `captured`: the change count when the clipboard was read for the backup (review 5) — if anything wrote to it
    /// since, the backup is not what it holds, and it is not cleared.
    public static func put<Item, Backup>(prepare: () -> Item?, makeBackup: () -> Backup?, captured: Int,
                                         clear: () -> Int, write: (Item) -> Bool, writeBack: (Backup) -> Bool,
                                         changeCount: () -> Int) -> String? {
        guard let item = prepare(), makeBackup() != nil, changeCount() == captured else { return "clipboard" }
        let ours = clear()
        if write(item) { return nil }
        return restore(makeBackup: makeBackup, ours: ours, clear: clear, writeBack: writeBack,
                       changeCount: changeCount) == .restored ? "clipboard" : "clipboard-lost"
    }

    /// Puts the backup back while the clipboard is still at generation `ours` (as this paste left it); tried twice,
    /// each time only if nothing else wrote to it since our last clear.
    public static func restore<Backup>(makeBackup: () -> Backup?, ours: Int, clear: () -> Int,
                                       writeBack: (Backup) -> Bool, changeCount: () -> Int) -> Back {
        guard changeCount() == ours else { return .theirs }
        var generation = ours
        for _ in 0..<2 {
            guard let backup = makeBackup() else { return .failed }   // nothing cleared for this try
            guard changeCount() == generation else { return .failed }  // someone else's now: stop
            generation = clear()
            if writeBack(backup) { return .restored }
        }
        return .failed
    }
}
