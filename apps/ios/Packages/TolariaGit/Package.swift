// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "TolariaGit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "TolariaGit", targets: ["TolariaGit"])],
    targets: [
        .binaryTarget(name: "CLibgit2", path: "CLibgit2.xcframework"),
        .target(name: "TolariaGit", dependencies: ["CLibgit2"], linkerSettings: [
            .linkedFramework("Security"), .linkedFramework("CoreFoundation"), .linkedLibrary("iconv")
        ]),
        .testTarget(name: "TolariaGitTests", dependencies: ["TolariaGit"])
    ]
)
