import {
	type BaseTransportOptions,
	createStackParser,
	nodeStackLineParser,
	ServerRuntimeClient,
	setCurrentClient,
	type Transport,
} from "@sentry/core";
import type * as SentrySdk from "@sentry/react-native";
import { expect, it, vi } from "vitest";
import { createMobileAnalytics } from "./mobileAnalytics";
import { createMobileCrashReporting } from "./mobileCrashReporting";
import { createMobileSentryDriver } from "./mobileSentryDriver";
import { isMobileSentryDsn } from "./mobileSentryDsn";
import { mobileTelemetryContext } from "./mobileTelemetryContext";
import { mobileAnalyticsEndpoint, posthogSender } from "./posthogTransport";

// The Play Store build: what an Android phone reports once the user opts in.
const android = mobileTelemetryContext({
	platform: "android",
	deviceFamily: "phone",
	version: "0.2.0",
	build: "7",
	channel: "stable",
	distribution: "play",
});
const testValues = {
	posthogKey: "phc_test",
	posthogHost: "https://capture.test",
	sentryDsn: "https://public@capture.test/1",
};

function captureServer() {
	const requests: { url: string; body: string }[] = [];
	const fetcher = vi.fn(async (url: string, init: RequestInit) => {
		requests.push({
			url,
			body:
				typeof init.body === "string"
					? init.body
					: new TextDecoder().decode(init.body as ArrayBuffer),
		});
		return new Response(null, { status: 200 });
	});
	return { requests, fetcher };
}

function androidAnalytics(
	values: typeof testValues,
	server: ReturnType<typeof captureServer>,
) {
	const endpoint = mobileAnalyticsEndpoint(
		values.posthogKey,
		values.posthogHost,
	);
	return createMobileAnalytics({
		configured: endpoint !== null,
		createId: () => "session",
		platform: "android",
		context: android,
		send: endpoint
			? posthogSender(endpoint, values.posthogKey, server.fetcher)
			: async () => {},
	});
}

// A real Sentry client so beforeSend and the envelope transport run as in the app.
function sentrySdk(): Pick<
	typeof SentrySdk,
	"init" | "captureException" | "close"
> {
	let client: ServerRuntimeClient | undefined;
	return {
		init: (options) => {
			client = new ServerRuntimeClient({
				...options,
				integrations: [],
				stackParser: createStackParser(nodeStackLineParser()),
				transport: options?.transport as (
					transportOptions: BaseTransportOptions,
				) => Transport,
			});
			setCurrentClient(client);
			client.init();
			return client as never;
		},
		captureException: (error) => client?.captureException(error) ?? "",
		close: async () => {
			await client?.close();
		},
	};
}

function androidCrashReporting(
	values: typeof testValues,
	server: ReturnType<typeof captureServer>,
) {
	const driver = createMobileSentryDriver(
		{ metadata: android, dsn: values.sentryDsn, fetcher: server.fetcher },
		async () => sentrySdk(),
	);
	return createMobileCrashReporting({
		configured: isMobileSentryDsn(values.sentryDsn),
		driver,
	});
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

it("sends no analytics while the switch is off and one attributed note_created once it is on", async () => {
	const server = captureServer();
	const analytics = androidAnalytics(testValues, server);
	analytics.capture({ name: "note_created" });
	await settle();
	expect(server.requests).toHaveLength(0);

	analytics.setEnabled(true);
	analytics.capture({ name: "note_created" });
	await settle();
	expect(server.requests).toHaveLength(1);
	const [request] = server.requests;
	const body = JSON.parse(request?.body ?? "{}");
	expect(request?.url).toBe("https://capture.test/i/v0/e/");
	expect(body).toMatchObject({
		event: "note_created",
		properties: {
			app_surface: "mobile",
			platform: "android",
			device_family: "phone",
			release_channel: "stable",
			distribution: "play",
			$process_person_profile: false,
			$geoip_disable: true,
		},
	});

	analytics.setEnabled(false);
	analytics.capture({ name: "note_created" });
	await settle();
	expect(server.requests).toHaveLength(1);
});

it('sends one breadcrumb-free "Mobile application error" report only while crash reporting is on', async () => {
	const server = captureServer();
	const crashes = androidCrashReporting(testValues, server);
	crashes.capture(new Error("Test B private note text"), "workspace");
	await settle();
	expect(server.requests).toHaveLength(0);

	await crashes.setEnabled(true);
	crashes.capture(new TypeError("Test B private note text"), "workspace");
	await settle();
	expect(server.requests).toHaveLength(1);
	const [report] = server.requests;
	const [, , payload] = report?.body.split("\n") ?? [];
	const event = JSON.parse(payload ?? "{}");
	expect(report?.url).toContain("https://capture.test/api/1/envelope/");
	expect(event.exception.values[0]).toMatchObject({
		type: "TypeError",
		value: "Mobile application error",
	});
	expect(event.breadcrumbs).toBeUndefined();
	expect(event).toMatchObject({
		environment: "play",
		tags: { platform: "android", device_family: "phone" },
	});
	expect(report?.body).not.toContain("Test B");

	await crashes.setEnabled(false);
	crashes.capture(new Error("Test C"), "workspace");
	await settle();
	expect(server.requests).toHaveLength(1);
});

it("sends nothing and does not throw when the build has no PostHog key or Sentry DSN", async () => {
	const server = captureServer();
	const unset = {
		posthogKey: "",
		posthogHost: "https://us.i.posthog.com",
		sentryDsn: "",
	};
	const analytics = androidAnalytics(unset, server);
	const crashes = androidCrashReporting(unset, server);
	analytics.setEnabled(true);
	await crashes.setEnabled(true);
	expect(() => {
		analytics.capture({ name: "note_created" });
		crashes.capture(new Error("Test D"), "workspace");
	}).not.toThrow();
	await settle();
	expect(server.requests).toHaveLength(0);
});

it("keeps the Android preview build distinct from the Play Store build", () => {
	expect(
		mobileTelemetryContext({
			platform: "android",
			distribution: "android-preview",
		}).distribution,
	).toBe("android-preview");
});
