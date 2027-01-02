import Foundation

/// Device-local display rules, kept out of the vault, its index and the sync configuration.
struct AssetExclusions: Equatable, Sendable {
    let text: String
    private let terms: [String]

    init(_ text: String = "") {
        let terms = text.split(separator: ",").map {
            $0.trimmingCharacters(in: .whitespacesAndNewlines)
        }.filter { !$0.isEmpty }
        self.terms = terms
        self.text = terms.joined(separator: ", ")
    }

    func hides(_ path: String) -> Bool {
        terms.contains { path.range(of: $0, options: .caseInsensitive) != nil }
    }

    func visible(_ paths: [String], including allowed: (String) -> Bool) -> [String] {
        paths.filter { allowed($0) && !hides($0) }
    }

    private static func key(_ vault: String) -> String { "tolaria.library.\(vault).hiddenFileNames" }

    static func load(from vault: String, defaults: UserDefaults = .standard) -> Self {
        Self(defaults.string(forKey: key(vault)) ?? "")
    }

    func save(in vault: String, defaults: UserDefaults = .standard) {
        let key = Self.key(vault)
        if terms.isEmpty {
            defaults.removeObject(forKey: key)
        } else {
            defaults.set(text, forKey: key)
        }
    }
}
