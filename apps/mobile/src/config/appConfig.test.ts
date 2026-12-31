import { createRequire } from "node:module";
import type { ExpoConfig } from "expo/config";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import manifest from "../../app.json";

const require = createRequire(import.meta.url);
const configure: (context: {
	config: typeof manifest.expo;
}) => ExpoConfig = require("../../app.config.js");

beforeEach(() => {
	vi.stubEnv("TOLARIA_BUILD_PROFILE", undefined);
	vi.stubEnv("TOLARIA_IOS_BUILD_NUMBER", undefined);
	vi.stubEnv("TOLARIA_UPDATE_CHANNEL", undefined);
	vi.stubEnv("EXPO_PUBLIC_POSTHOG_HOST", undefined);
	vi.stubEnv("VITE_POSTHOG_HOST", undefined);
	vi.stubEnv("EXPO_PUBLIC_DISTRIBUTION", "testflight");
	vi.stubEnv("EXPO_PUBLIC_RELEASE_CHANNEL", "alpha");
});

afterEach(() => vi.unstubAllEnvs());

function configuredApp() {
	return configure({ config: structuredClone(manifest.expo) });
}

function testFlight(build = "1") {
	vi.stubEnv("TOLARIA_BUILD_PROFILE", "testflight");
	vi.stubEnv("TOLARIA_IOS_BUILD_NUMBER", build);
	return configuredApp();
}

it("enables the supported scene lifecycle for native builds", () => {
	expect(configuredApp().plugins).toContainEqual([
		"expo-build-properties",
		{ ios: { enableSceneSupport: true } },
	]);
	expect(testFlight().plugins).toContainEqual([
		"expo-build-properties",
		{ ios: { enableSceneSupport: true } },
	]);
});

it.each(["android-preview", "android-production"])(
	"keeps Android-only build options on the %s profile",
	(profile) => {
		vi.stubEnv("TOLARIA_BUILD_PROFILE", profile);
		expect(configuredApp().plugins).toContainEqual([
			"expo-build-properties",
			{
				ios: { enableSceneSupport: true },
				android: { enablePngCrunchInReleaseBuilds: false },
			},
		]);
	},
);

it("preserves other config plugins when enabling scene support", () => {
	const config = { ...structuredClone(manifest.expo), plugins: ["expo-asset"] };
	expect(configure({ config }).plugins).toContain("expo-asset");
});

it("defaults mobile PostHog ingestion to the desktop US project region", () => {
	expect(configuredApp().extra?.telemetry?.posthogHost).toBe(
		"https://us.i.posthog.com",
	);
});

it("prefers the explicit Expo host and falls back to the Vite host", () => {
	vi.stubEnv("VITE_POSTHOG_HOST", "https://vite.example.com");
	expect(configuredApp().extra?.telemetry?.posthogHost).toBe(
		"https://vite.example.com",
	);

	vi.stubEnv("EXPO_PUBLIC_POSTHOG_HOST", "https://expo.example.com");
	expect(configuredApp().extra?.telemetry?.posthogHost).toBe(
		"https://expo.example.com",
	);
});

it.each([undefined, "development"])(
	"preserves the development sandbox for profile %s",
	(profile) => {
		vi.stubEnv("TOLARIA_BUILD_PROFILE", profile);
		vi.stubEnv("TOLARIA_IOS_BUILD_NUMBER", "99");
		const app = configuredApp();
		expect(app.ios).toEqual(manifest.expo.ios);
		expect(app.android).toEqual(manifest.expo.android);
	},
);

it("uses the approved production identity without losing native settings", () => {
	const app = testFlight("42");
	expect(app.ios).toEqual({
		...manifest.expo.ios,
		bundleIdentifier: "md.tolaria.mobile",
		appleTeamId: "D84V3C272P",
		buildNumber: "42",
	});
	expect(app.name).toBe("Tolaria");
	expect(app.android).toEqual(manifest.expo.android);
	expect(manifest.expo.ios.bundleIdentifier).toBe("com.tolaria.mobile.dev");
});

it.each([undefined, "", "0", "-1", "01", "1.2", "1e2", " 1 ", "10000"])(
	"rejects invalid TestFlight build number %s",
	(build) => {
		vi.stubEnv("TOLARIA_BUILD_PROFILE", "testflight");
		vi.stubEnv("TOLARIA_IOS_BUILD_NUMBER", build);
		expect(configuredApp).toThrow("TOLARIA_IOS_BUILD_NUMBER");
	},
);

it("refuses unknown profiles instead of silently building the development app", () => {
	vi.stubEnv("TOLARIA_BUILD_PROFILE", "testfligth");
	expect(configuredApp).toThrow("TOLARIA_BUILD_PROFILE");
});

it.each(["EXPO_PUBLIC_DISTRIBUTION", "EXPO_PUBLIC_RELEASE_CHANNEL"])(
	"refuses incorrect TestFlight attribution in %s",
	(key) => {
		vi.stubEnv(key, "internal");
		expect(() => testFlight()).toThrow(key);
	},
);

it("keeps signing and upload secrets out of the public application manifest", () => {
	vi.stubEnv("SENTRY_AUTH_TOKEN", "private-upload-placeholder");
	vi.stubEnv("ASC_API_KEY", "private-signing-placeholder");
	const serialized = JSON.stringify(testFlight());
	expect(serialized).not.toContain("private-upload-placeholder");
	expect(serialized).not.toContain("private-signing-placeholder");
});

it("links the approved EAS project without activating updates in development", () => {
	const app = configuredApp();
	expect(app.owner).toBe("refactoring");
	expect(app.extra?.eas?.projectId).toBe(
		"ec8f7035-5dea-4264-8e40-8cdf0d5cb377",
	);
	expect(app.updates?.enabled).toBe(false);
	expect(app.runtimeVersion).toEqual({ policy: "fingerprint" });
});

it("downloads alpha updates without blocking launch or disabling embedded recovery", () => {
	expect(testFlight().updates).toEqual({
		enabled: true,
		url: "https://u.expo.dev/ec8f7035-5dea-4264-8e40-8cdf0d5cb377",
		requestHeaders: { "expo-channel-name": "alpha" },
		checkAutomatically: "ON_LOAD",
		fallbackToCacheTimeout: 0,
		useEmbeddedUpdate: true,
		disableAntiBrickingMeasures: false,
	});
});

it("isolates OTA acceptance from every existing development and release vault container", () => {
	vi.stubEnv("TOLARIA_BUILD_PROFILE", "ota-validation");
	vi.stubEnv("TOLARIA_UPDATE_CHANNEL", "ota-validation");
	const app = configuredApp();
	expect(app.ios?.bundleIdentifier).toBe("md.tolaria.mobile.ota-validation");
	expect(app.android?.package).toBe("md.tolaria.mobile.ota_validation");
	expect(app.updates?.requestHeaders).toEqual({
		"expo-channel-name": "ota-validation",
	});
});

it("rejects accidental cross-channel publishing from a TestFlight build profile", () => {
	vi.stubEnv("TOLARIA_UPDATE_CHANNEL", "stable");
	expect(() => testFlight()).toThrow("TOLARIA_UPDATE_CHANNEL");
});

it("keeps JavaScript-only validation markers out of the native fingerprint configuration", () => {
	vi.stubEnv("TOLARIA_BUILD_PROFILE", "ota-validation");
	const embedded = configuredApp();
	vi.stubEnv("EXPO_PUBLIC_OTA_VALIDATION_MARKER", "update-b");
	expect(JSON.stringify(configuredApp())).toBe(JSON.stringify(embedded));
	expect(embedded.extra?.otaValidationMarker).toBeUndefined();
});

function androidRelease(profile: "android-preview" | "android-production") {
	vi.stubEnv("TOLARIA_BUILD_PROFILE", profile);
	return configuredApp();
}

it("uses the permanent Android application ID only for Android release profiles", () => {
	expect(configuredApp().android?.package).toBe("com.tolaria.mobile.dev");
	for (const profile of ["android-preview", "android-production"] as const) {
		const app = androidRelease(profile);
		expect(app.android?.package).toBe("md.tolaria.mobile");
		expect(app.android?.blockedPermissions).toContain(
			"android.permission.SYSTEM_ALERT_WINDOW",
		);
		expect(app.android?.versionCode).toBeUndefined();
		expect(app.ios?.bundleIdentifier).toBe("com.tolaria.mobile.dev");
	}
});

it.each([
	["android-preview", "alpha"],
	["android-production", "stable"],
] as const)(
	"routes the %s build to the %s OTA channel with the iOS launch safety rules",
	(profile, channel) => {
		const iosUpdates = testFlight().updates;
		expect(androidRelease(profile).updates).toEqual({
			...iosUpdates,
			requestHeaders: { "expo-channel-name": channel },
		});
	},
);

it("rejects cross-channel publishing from an Android release profile", () => {
	vi.stubEnv("TOLARIA_UPDATE_CHANNEL", "alpha");
	expect(() => androidRelease("android-production")).toThrow(
		"TOLARIA_UPDATE_CHANNEL",
	);
});

it("names the matching OTA channel on each EAS Android release profile", () => {
	const eas = require("../../eas.json");
	expect(eas.build.preview.channel).toBe("alpha");
	expect(eas.build.production.channel).toBe("stable");
	expect(eas.build.development.channel).toBeUndefined();
});

it("keeps the development Android build free of release-only changes", () => {
	vi.stubEnv("TOLARIA_BUILD_PROFILE", "development");
	const app = configuredApp();
	expect(app.android?.package).toBe("com.tolaria.mobile.dev");
	expect(app.android?.blockedPermissions).toBeUndefined();
});

it("uses safe Android adaptive icon layers on a white background", () => {
	expect(manifest.expo.android?.adaptiveIcon).toEqual({
		foregroundImage: "./assets/android-foreground.png",
		monochromeImage: "./assets/android-monochrome.png",
		backgroundColor: "#FFFFFF",
	});
});

it("keeps the TestFlight bundle ID and build number rule", () => {
	const app = testFlight("42");
	expect(app.ios?.bundleIdentifier).toBe("md.tolaria.mobile");
	expect(app.ios?.buildNumber).toBe("42");
	expect(app.android?.package).toBe("com.tolaria.mobile.dev");
});

it("defines EAS Android profiles with a remote auto-incremented versionCode", () => {
	const eas = require("../../eas.json");
	expect(eas.cli.appVersionSource).toBe("remote");
	expect(eas.build.preview.android.buildType).toBe("apk");
	expect(eas.build.preview.autoIncrement).toBe(true);
	expect(eas.build.preview.env.TOLARIA_BUILD_PROFILE).toBe("android-preview");
	expect(eas.build.production.android.buildType).toBe("app-bundle");
	expect(eas.build.production.autoIncrement).toBe(true);
	expect(eas.build.production.env.TOLARIA_BUILD_PROFILE).toBe(
		"android-production",
	);
	expect(eas.build.development.env.TOLARIA_BUILD_PROFILE).toBe("development");
});

it("reads the Android telemetry keys from the matching EAS environment", () => {
	const eas = require("../../eas.json");
	expect(eas.build.preview.environment).toBe("preview");
	expect(eas.build.production.environment).toBe("production");
	vi.stubEnv("EXPO_PUBLIC_POSTHOG_KEY", "phc_test");
	vi.stubEnv("EXPO_PUBLIC_POSTHOG_HOST", "https://capture.test");
	vi.stubEnv("EXPO_PUBLIC_SENTRY_DSN", "https://public@capture.test/1");
	expect(androidRelease("android-production").extra?.telemetry).toEqual({
		posthogKey: "phc_test",
		posthogHost: "https://capture.test",
		sentryDsn: "https://public@capture.test/1",
	});
});
