import Foundation

@MainActor
protocol UsageConnection: AnyObject {
    func send(_ request: URLRequest, completion: @escaping @MainActor @Sendable () -> Void)
    func cancel()
}

@MainActor
final class PostHogConnection: UsageConnection {
    private let session = URLSession(configuration: options(), delegate: CapturePolicy(), delegateQueue: nil)

    nonisolated static func options() -> URLSessionConfiguration {
        let options = URLSessionConfiguration.ephemeral
        options.urlCache = nil
        options.httpCookieStorage = nil
        options.httpShouldSetCookies = false
        options.urlCredentialStorage = nil
        options.waitsForConnectivity = false
        options.timeoutIntervalForRequest = 5
        options.timeoutIntervalForResource = 5
        options.httpMaximumConnectionsPerHost = 8
        return options
    }

    func send(_ request: URLRequest, completion: @escaping @MainActor @Sendable () -> Void) {
        session.dataTask(with: request) { _, _, _ in
            Task { @MainActor in completion() }
        }.resume()
    }

    func cancel() {
        session.invalidateAndCancel()
    }

    deinit {
        session.invalidateAndCancel()
    }
}

private final class CapturePolicy: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor
final class UsageSession {
    private let configuration: TelemetryConfiguration
    private let connect: @MainActor () -> UsageConnection
    private var connection: UsageConnection?
    private var enabled = false
    private var identity: UUID?
    private var pending = Set<UUID>()

    init(configuration: TelemetryConfiguration, connect: @escaping @MainActor () -> UsageConnection) {
        self.configuration = configuration
        self.connect = connect
    }

    func setEnabled(_ optedIn: Bool) {
        enabled = optedIn && configuration.endpoint != nil
        guard !enabled else { return }
        identity = nil
        pending.removeAll()
        connection?.cancel()
        connection = nil
    }

    func capture(_ event: TelemetryEvent) {
        guard enabled, pending.count < 8 else { return }
        let session = identity ?? UUID()
        guard let request = configuration.request(event, identity: session) else { return }
        identity = session
        let token = UUID()
        pending.insert(token)
        if connection == nil { connection = connect() }
        connection?.send(request) { [weak self] in
            self?.pending.remove(token)
        }
    }
}
