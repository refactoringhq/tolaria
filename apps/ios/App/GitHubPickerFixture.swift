#if DEBUG && targetEnvironment(simulator)
import Foundation

/// A disconnected catalog for the UI tests. It never uses the Keychain or the network.
actor GitHubPickerFixture: GitHubTransport {
    private struct Storage: GitHubStorage {
        func read() throws -> GitHubSession? {
            let json = #"{"accessToken":"fixture","userId":1,"login":"river","provider":"github-app"}"#
            return try GitHubSession.decode(Data(json.utf8))
        }

        func save(_ session: GitHubSession) throws { throw GitHubError.denied }
        func clear() throws {}
    }

    private var scenario: String

    private init(_ scenario: String) {
        self.scenario = scenario
    }

    static func account() -> GitHubAccount? {
        guard let value = ProcessInfo.processInfo.environment["TOLARIA_TEST_GITHUB"],
              ["empty", "catalog", "retry"].contains(value) else { return nil }
        return GitHubAccount(transport: GitHubPickerFixture(value), storage: Storage())
    }

    func send(_ request: URLRequest) async throws -> GitHubResponse {
        try await Task.sleep(for: .milliseconds(200))
        if scenario == "retry" {
            scenario = "catalog"
            throw URLError(.notConnectedToInternet)
        }
        let json = request.url?.lastPathComponent == "installations"
            ? #"{"total_count":1,"installations":[{"id":7}]}"# : repositories()
        return GitHubResponse(status: 200, body: Data(json.utf8))
    }

    private func repositories() -> String {
        let names = scenario == "empty" ? [] : [
            "river/notebook", "studio/handbook", "river/recipes", "north/atlas",
            "field-research/observations-archive", "studio/observations-archive"
        ]
        let rows = names.enumerated().map { index, name in
            """
            {"id":\(index + 1),"full_name":"\(name)","private":\(index.isMultiple(of: 2)),
             "clone_url":"https://github.com/\(name).git"}
            """
        }
        return #"{"total_count":\#(names.count),"repositories":[\#(rows.joined(separator: ","))]}"#
    }
}
#endif
