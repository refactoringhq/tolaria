// swift-tools-version: 5.9
import Foundation
import PackageDescription

// The existing Files provider bridge and the native iOS shell share the same
// coordinated writes and recovery implementation. SwiftPM owns no Expo code.
let workspace = "mobile/modules/tolaria-workspace-access/ios"
// Limit discovery to the two Swift source trees, including when a developer
// also has Pods or node_modules installed in the adjacent React Native app.
func siblings(of path: String, preserving names: Set<String>) throws -> [String] {
    let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
    let directory = root.appendingPathComponent(path)
    let children = try FileManager.default.contentsOfDirectory(atPath: directory.path)
    return children.filter { !names.contains($0) }.sorted().map { path.isEmpty ? $0 : path + "/" + $0 }
}

let unrelated = try siblings(of: "", preserving: ["ios", "mobile"])
    + siblings(of: "ios", preserving: ["Sources"])
    + siblings(of: "mobile", preserving: ["modules"])
    + siblings(of: "mobile/modules", preserving: ["tolaria-workspace-access"])
    + siblings(of: "mobile/modules/tolaria-workspace-access", preserving: ["ios"])

let package = Package(
    name: "TolariaCore",
    platforms: [.macOS(.v14), .iOS(.v17)],
    dependencies: [.package(url: "https://github.com/jpsim/Yams.git", exact: "6.4.1")],
    targets: [
        .target(
            name: "TolariaCore",
            dependencies: ["Yams"],
            path: ".",
            exclude: unrelated + [
                workspace + "/TolariaWorkspaceAccessModule.swift",
                workspace + "/TolariaWorkspaceAccess.podspec",
                workspace + "/LinkedWorkspaceBackgroundProof.swift"
            ],
            sources: ["ios/Sources/TolariaCore", workspace]
        ),
        .testTarget(name: "TolariaCoreTests", dependencies: ["TolariaCore"], path: "ios/Tests/TolariaCoreTests")
    ]
)
