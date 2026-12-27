// Run from macOS against a booted, disposable Tolaria development simulator.
// XCTest can drop Escape on iOS 18. Exercise the hardware event through AXe.
import Foundation

struct CheckFailure: Error, CustomStringConvertible {
    let description: String

    init(_ message: String) {
        description = message
    }
}

func output(_ tool: String, _ arguments: [String]) throws -> Data {
    let task = Process()
    task.executableURL = URL(fileURLWithPath: tool)
    task.arguments = arguments
    let pipe = Pipe()
    task.standardOutput = pipe
    try task.run()
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    guard task.terminationStatus == 0 else { throw CheckFailure("Command failed in \(tool)") }
    return data
}

struct Screen {
    let elements: [[String: Any]]

    init(data: Data, process: Int) throws {
        let objects = try JSONSerialization.jsonObject(with: data)
        guard let roots = objects as? [[String: Any]], roots.first?["pid"] as? Int == process else {
            throw CheckFailure("The Tolaria development app must stay in front")
        }
        elements = roots.flatMap(Self.flatten)
    }

    private static func flatten(_ node: [String: Any]) -> [[String: Any]] {
        let children = node["children"] as? [[String: Any]] ?? []
        return [node] + children.flatMap(flatten)
    }

    var hasSearch: Bool {
        elements.contains { ["TextField", "SearchField"].contains($0["type"] as? String ?? "") }
    }

    var inbox: Bool {
        !hasSearch && elements.contains { $0["AXUniqueId"] as? String == "library.search" }
            && elements.contains { $0["AXLabel"] as? String == "Inbox" }
    }

    func shows(_ value: String, result: String) -> Bool {
        hasSearch && elements.contains { $0["AXValue"] as? String == value }
            && elements.contains { ($0["AXLabel"] as? String)?.contains(result) == true }
    }
}

struct EscapeCheck {
    let device: String
    let axe: String
    let process: Int

    init() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let device = environment["MOBILE_QA_SIMULATOR_UDID"], UUID(uuidString: device) != nil,
              let axe = environment["MOBILE_QA_AXE_PATH"] else {
            throw CheckFailure("Set MOBILE_QA_SIMULATOR_UDID and MOBILE_QA_AXE_PATH")
        }
        self.device = device
        self.axe = axe
        let launch = try output("/usr/bin/xcrun", ["simctl", "launch", device, "md.tolaria.mobile.swift.dev",
                                                   "-AppleLanguages", "(en)", "-AppleLocale", "en_US"])
        guard let receipt = String(data: launch, encoding: .utf8),
              let pid = receipt.split(whereSeparator: \.isWhitespace).last.flatMap({ Int($0) }) else {
            throw CheckFailure("Missing simulator process identifier")
        }
        process = pid
        // Allow the application to publish its first accessibility hierarchy.
        Thread.sleep(forTimeInterval: 3)
    }

    private func wait(_ message: String, until ready: (Screen) -> Bool) throws {
        let limit = Date().addingTimeInterval(10)
        repeat {
            let data = try output(axe, ["describe-ui", "--udid", device])
            if try ready(Screen(data: data, process: process)) { return }
            Thread.sleep(forTimeInterval: 0.2)
        } while Date() < limit
        throw CheckFailure(message)
    }

    func verify(_ name: String, command: String, query: String, result: String) throws {
        try wait("Start in Inbox") { $0.inbox }
        _ = try output(axe, ["key-combo", "--modifiers", "227", "--key", command, "--udid", device])
        try wait("\(name) failed to open") { $0.hasSearch }
        _ = try output(axe, ["type", query, "--udid", device])
        try wait("Missing query or result in \(name)") { $0.shows(query, result: result) }
        _ = try output(axe, ["key", "41", "--udid", device])
        try wait("One Escape must close \(name) and restore Inbox") { $0.inbox }
        print("PASS  \(name) returned to Inbox after one Escape")
    }
}

do {
    let check = try EscapeCheck()
    try check.verify("Quick Open", command: "18", query: "project", result: "project-dashboard.md")
    try check.verify("Command Palette", command: "14", query: "Go to A", result: "Go to Archived")
    try check.verify("Quick Open via Command–P", command: "19", query: "project", result: "project-dashboard.md")
} catch {
    print("FAIL  \(error)")
    exit(1)
}
