import { describe, expect, it, vi } from "vitest";
import {
	createMobileAnalytics,
	type MobileAnalyticsBody,
	type MobileAnalyticsEvent,
} from "./mobileAnalytics";

function setup() {
	const send = vi
		.fn<(_body: MobileAnalyticsBody, _signal: AbortSignal) => Promise<void>>()
		.mockResolvedValue(undefined);
	const createId = vi.fn(() => "anonymous-session");
	return {
		send,
		createId,
		analytics: createMobileAnalytics({
			send,
			createId,
			configured: true,
			platform: "ios",
		}),
	};
}

function expectEvent(
	event: MobileAnalyticsEvent,
	expected: Record<string, string>,
) {
	const { analytics, send } = setup();
	analytics.setEnabled(true);
	analytics.capture(event);
	expect(send.mock.calls[0]?.[0]).toMatchObject({
		event: event.name,
		distinct_id: "anonymous-session",
		properties: {
			$process_person_profile: false,
			$geoip_disable: true,
			platform: "ios",
			...expected,
		},
	});
}

describe("consent-bound mobile analytics", () => {
	it("records link activation kind without note targets or URLs", () => {
		expectEvent(
			{ name: "mobile_note_link_activated", kind: "wikilink" },
			{ kind: "wikilink" },
		);
	});

	it("records task toggle state without note content", () => {
		expectEvent(
			{ name: "mobile_note_task_toggled", state: "checked" },
			{ state: "checked" },
		);
	});

	it("records deep-link outcomes without vault or note identifiers", () => {
		expectEvent(
			{ name: "mobile_deep_link_opened", outcome: "opened" },
			{ outcome: "opened" },
		);
	});

	it("records editor tool discovery without queries or document content", () => {
		expectEvent(
			{ name: "mobile_editor_tool_opened", tool: "find" },
			{ tool: "find" },
		);
	});

	it("records the inserted timestamp kind without the inserted value", () => {
		expectEvent(
			{ name: "mobile_editor_timestamp_inserted", kind: "datetime" },
			{ kind: "datetime" },
		);
	});

	it("records GitHub auth provider without account or repository identifiers", () => {
		expectEvent(
			{ name: "mobile_github_auth_completed", provider: "github-app" },
			{ provider: "github-app" },
		);
	});

	it("records bounded onboarding event categories", () => {
		expectEvent(
			{ name: "mobile_vault_created", kind: "folder" },
			{ kind: "folder" },
		);
		expectEvent(
			{
				name: "mobile_github_sign_in_completed",
				outcome: "failed",
				failure_kind: "network",
			},
			{ outcome: "failed", failure_kind: "network" },
		);
		expectEvent(
			{
				name: "mobile_git_clone_completed",
				outcome: "success",
				duration_bucket: "30-120s",
			},
			{ outcome: "success", duration_bucket: "30-120s" },
		);
	});

	it("excludes raw onboarding error and repository data", () => {
		const event: MobileAnalyticsEvent & {
			repositoryUrl: string;
			path: string;
			username: string;
			error: string;
		} = {
			name: "mobile_git_clone_completed",
			outcome: "failed",
			duration_bucket: "<10s",
			failure_kind: "unknown",
			failure_phase: "pack-download",
			error_code: "clonePackDownloadFailed",
			repositoryUrl: "https://github.com/private/repo",
			path: "/private/notes.md",
			username: "private-user",
			error: "raw response",
		};
		const { analytics, send } = setup();
		analytics.setEnabled(true);
		analytics.capture(event);
		const properties = send.mock.calls[0]?.[0].properties;
		expect(properties).toMatchObject({
			outcome: "failed",
			duration_bucket: "<10s",
			failure_kind: "unknown",
			failure_phase: "pack-download",
			error_code: "clonePackDownloadFailed",
		});
		expect(properties).not.toHaveProperty("repositoryUrl");
		expect(properties).not.toHaveProperty("path");
		expect(properties).not.toHaveProperty("username");
		expect(properties).not.toHaveProperty("error");
	});
	it("does no work and creates no identifier before consent", () => {
		const { analytics, send, createId } = setup();
		analytics.capture({ name: "mobile_note_swipe_used", action: "archive" });
		expect(send).not.toHaveBeenCalled();
		expect(createId).not.toHaveBeenCalled();
	});

	it("sends only predefined properties and disables person profiles and GeoIP", () => {
		const event: MobileAnalyticsEvent & { title: string; path: string } = {
			name: "mobile_note_swipe_used",
			action: "organize",
			title: "Private",
			path: "/vault/private.md",
		};
		expectEvent(event, { action: "organize" });
	});

	it("aborts pending requests on opt-out and discards the anonymous identifier", () => {
		const { analytics, send, createId } = setup();
		analytics.setEnabled(true);
		analytics.capture({ name: "mobile_setting_changed", setting: "theme" });
		const signal = send.mock.calls[0]?.[1];
		analytics.setEnabled(false);
		expect(signal?.aborted).toBe(true);
		analytics.capture({ name: "mobile_setting_changed", setting: "theme" });
		expect(send).toHaveBeenCalledTimes(1);
		analytics.setEnabled(true);
		analytics.capture({ name: "mobile_setting_changed", setting: "theme" });
		expect(createId).toHaveBeenCalledTimes(2);
	});

	it("does not enable an unconfigured build", () => {
		const send = vi.fn(async () => {});
		const analytics = createMobileAnalytics({
			send,
			createId: () => "unused",
			configured: false,
			platform: "android",
		});
		analytics.setEnabled(true);
		analytics.capture({
			name: "mobile_git_operation_requested",
			operation: "commit",
		});
		expect(send).not.toHaveBeenCalled();
	});

	it("drops transport failures without surfacing errors in the app", async () => {
		const send = vi.fn(async () => {
			throw new Error("offline");
		});
		const analytics = createMobileAnalytics({
			send,
			createId: () => "anonymous",
			configured: true,
			platform: "ios",
		});
		analytics.setEnabled(true);
		analytics.capture({
			name: "mobile_git_operation_requested",
			operation: "sync",
		});
		await Promise.resolve();
		await Promise.resolve();
		analytics.setEnabled(false);
	});

	it("bounds in-flight events and aborts stalled requests after five seconds", () => {
		vi.useFakeTimers();
		const signals: AbortSignal[] = [];
		const send = vi.fn((_body: unknown, signal: AbortSignal) => {
			signals.push(signal);
			return new Promise<void>(() => {});
		});
		const analytics = createMobileAnalytics({
			send,
			createId: () => "anonymous",
			configured: true,
			platform: "ios",
		});
		try {
			analytics.setEnabled(true);
			for (let index = 0; index < 20; index++)
				analytics.capture({
					name: "mobile_note_swipe_used",
					action: "favorite",
				});
			expect(send).toHaveBeenCalledTimes(8);
			vi.advanceTimersByTime(5_000);
			expect(signals.every((signal) => signal.aborted)).toBe(true);
		} finally {
			analytics.setEnabled(false);
			vi.useRealTimers();
		}
	});
});
