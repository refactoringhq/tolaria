import UIKit
#if TOLARIA_CRASH_REPORTING
import Sentry
#endif

extension MobileTelemetry {
    static func native(bundle: Bundle = .main) -> MobileTelemetry {
        func value(_ key: String) -> String {
            bundle.object(forInfoDictionaryKey: key) as? String ?? ""
        }
        let build = TelemetryBuild(
            family: currentFamily,
            version: value("CFBundleShortVersionString"),
            build: value("CFBundleVersion"),
            channel: value("TolariaReleaseChannel"),
            distribution: value("TolariaDistribution")
        )
        let configuration = TelemetryConfiguration(
            host: value("TolariaPostHogHost"),
            key: value("TolariaPostHogPublicKey"),
            dsn: value("TolariaSentryDSN"),
            build: build
        )
        return MobileTelemetry(configuration: configuration, defaults: .standard, crash: crashDriver())
    }

    private static var currentFamily: TelemetryBuild.Family {
        switch UIDevice.current.userInterfaceIdiom {
        case .pad: .tablet
        case .phone: .phone
        default: .unknown
        }
    }

    private static func crashDriver() -> TelemetryCrashDriver? {
        #if TOLARIA_CRASH_REPORTING
        NativeCrashReporter()
        #else
        nil
        #endif
    }
}

#if TOLARIA_CRASH_REPORTING
extension NativeCrashReporter: TelemetryCrashDriver {
    func report(_ area: TelemetryArea) {
        // The SDK never receives a thrown error, underlying error, message or userInfo.
        // NativeCrashPrivacy also rebuilds every outgoing event from its allowlist.
        let incident = NSError(domain: "Tolaria." + area.rawValue, code: 1)
        SentrySDK.capture(error: incident)
    }
}
#endif
