import { combineMobileCrashDrivers } from "./mobileCombinedCrashDriver";
import { registerMobileCrashReporter } from "./mobileCrashChannel";
import { createMobileCrashReporting } from "./mobileCrashReporting";
import { mobileNativeCrash } from "./mobileNativeCrash";
import { createMobileSentryDriver } from "./mobileSentryDriver";
import { isMobileSentryDsn } from "./mobileSentryDsn";
import {
	mobileRuntimeContext,
	mobileTelemetryConfig,
} from "./mobileTelemetryRuntime";

const dsn = mobileTelemetryConfig().sentryDsn;
const metadata = mobileRuntimeContext();
const javascript = createMobileSentryDriver(
	{ metadata, dsn },
	() => import("@sentry/react-native"),
);
const driver = combineMobileCrashDrivers(
	javascript,
	mobileNativeCrash(dsn, metadata),
);
export const mobileCrashReporting = createMobileCrashReporting({
	configured: isMobileSentryDsn(dsn),
	driver,
});
registerMobileCrashReporter(mobileCrashReporting.capture);
