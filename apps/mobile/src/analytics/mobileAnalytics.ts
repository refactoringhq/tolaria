import type { MobileTelemetryContext } from "./mobileTelemetryContext";

export type MobileAnalyticsEvent =
	| { name: "mobile_startup_preview_used" }
	| {
			name: "mobile_editor_recovery_requested";
			reason:
				| "contentProcessTerminated"
				| "renderProcessGone"
				| "initialContentSyncFailed";
	  }
	| {
			name: "mobile_update_channel_selected";
			channel: "stable" | "alpha";
			outcome:
				| "idle"
				| "checking"
				| "downloading"
				| "ready"
				| "current"
				| "unavailable"
				| "failed"
				| "restarting";
	  }
	| {
			name:
				| "note_created"
				| "note_deleted"
				| "vault_opened"
				| "vault_switched"
				| "search_used"
				| "commit_made";
	  }
	| { name: "mobile_git_clone_cancel_requested" }
	| { name: "mobile_vault_created"; kind: "local" | "git" | "folder" }
	| {
			name: "mobile_github_sign_in_completed";
			outcome: "success" | "cancelled";
	  }
	| {
			name: "mobile_github_sign_in_completed";
			outcome: "failed";
			failure_kind: "network" | "denied" | "timeout" | "unknown";
	  }
	| { name: "mobile_github_auth_completed"; provider: "oauth" | "github-app" }
	| { name: "mobile_github_installations_opened" }
	| {
			name: "mobile_git_clone_completed";
			outcome: "success" | "cancelled";
			duration_bucket: "<10s" | "10-30s" | "30-120s" | "2-10m" | ">10m";
	  }
	| {
			name: "mobile_git_clone_completed";
			outcome: "failed";
			duration_bucket: "<10s" | "10-30s" | "30-120s" | "2-10m" | ">10m";
			failure_kind: "network" | "denied" | "timeout" | "unknown";
			failure_phase:
				| "repository"
				| "pack-download"
				| "pack-index"
				| "checkout-write";
			error_code:
				| "cloneRepositoryFailed"
				| "clonePackDownloadFailed"
				| "clonePackIndexFailed"
				| "cloneCheckoutWriteFailed";
	  }
	| {
			name: "mobile_folder_open_failed";
			stage: "picker" | "import" | "catalog" | "prepare";
	  }
	| {
			name: "file_preview_opened" | "file_preview_failed";
			preview_kind: "image" | "pdf";
	  }
	| { name: "theme_mode_changed"; mode: "system" | "light" | "dark" }
	| {
			name: "mobile_note_swipe_used";
			action: "favorite" | "archive" | "organize" | "delete";
	  }
	| {
			name: "mobile_setting_changed";
			setting: "theme" | "uiScale" | "autoGit" | "vaultSlug";
	  }
	| {
			name: "mobile_git_operation_requested";
			operation: "commit" | "sync" | "autoSync" | "resolveConflicts";
	  }
	| {
			name: "mobile_folder_sync_requested";
			operation: "sync" | "resolveConflicts";
	  }
	| {
			name: "mobile_editor_tool_opened";
			tool: "find" | "replace" | "slash" | "filename";
	  }
	| { name: "mobile_note_link_activated"; kind: "external" | "wikilink" }
	| {
			name: "mobile_editor_timestamp_inserted";
			kind: "date" | "time" | "datetime";
	  }
	| { name: "mobile_note_task_toggled"; state: "checked" | "unchecked" }
	| {
			name: "mobile_deep_link_opened";
			outcome:
				| "opened"
				| "unknown_vault"
				| "ambiguous_vault"
				| "missing_file"
				| "unavailable_vault";
	  }
	| {
			name: "mobile_vault_catalog_used";
			action: "add" | "switch" | "forget";
			kind: "local" | "git";
	  };

export type MobileAnalyticsBody = {
	event: MobileAnalyticsEvent["name"];
	distinct_id: string;
	properties: Record<string, string | boolean>;
};
type Dependencies = {
	configured: boolean;
	createId: () => string;
	platform: string;
	context?: MobileTelemetryContext;
	send: (body: MobileAnalyticsBody, signal: AbortSignal) => Promise<void>;
};

export function createMobileAnalytics({
	configured,
	createId,
	platform,
	context,
	send,
}: Dependencies) {
	let enabled = false;
	let id: string | null = null;
	const requests = new Set<AbortController>();
	const setEnabled = (value: boolean) => {
		enabled = configured && value;
		if (enabled) return;
		id = null;
		for (const request of requests) request.abort();
		requests.clear();
	};
	const capture = (event: MobileAnalyticsEvent) => {
		if (!enabled || requests.size >= 8) return;
		id ??= createId();
		const request = new AbortController();
		requests.add(request);
		const timeout = setTimeout(() => request.abort(), 5_000);
		const body = {
			event: event.name,
			distinct_id: id,
			properties: {
				$process_person_profile: false,
				$geoip_disable: true,
				platform,
				...context,
				...eventProperties(event),
			},
		};
		void send(body, request.signal)
			.catch(() => {})
			.finally(() => {
				clearTimeout(timeout);
				requests.delete(request);
			});
	};
	return { capture, setEnabled };
}

// Select properties explicitly: never spread caller objects into telemetry.
function eventProperties(event: MobileAnalyticsEvent): Record<string, string> {
	const basicProperties = basicEventProperties(event);
	if (basicProperties) return basicProperties;
	const editorProperties = editorEventProperties(event);
	if (editorProperties) return editorProperties;
	if (isOnboardingEvent(event)) return onboardingEventProperties(event);
	return workspaceEventProperties(event);
}

function basicEventProperties(
	event: MobileAnalyticsEvent,
): Record<string, string> | undefined {
	if (event.name === "mobile_deep_link_opened")
		return { outcome: event.outcome };
	if (event.name === "mobile_note_link_activated") return { kind: event.kind };
	if (event.name === "mobile_note_task_toggled") return { state: event.state };
	if (event.name === "mobile_editor_recovery_requested")
		return { reason: event.reason };
	if (event.name === "mobile_folder_open_failed") return { stage: event.stage };
	if (event.name === "mobile_github_auth_completed")
		return { provider: event.provider };
	if (event.name === "mobile_update_channel_selected")
		return { channel: event.channel, outcome: event.outcome };
	return undefined;
}

function editorEventProperties(
	event: MobileAnalyticsEvent,
): Record<string, string> | undefined {
	if (event.name === "mobile_editor_tool_opened") return { tool: event.tool };
	if (event.name === "mobile_editor_timestamp_inserted")
		return { kind: event.kind };
	return undefined;
}

type OnboardingEvent = Extract<
	MobileAnalyticsEvent,
	{
		name:
			| "mobile_vault_created"
			| "mobile_github_sign_in_completed"
			| "mobile_git_clone_completed";
	}
>;

function isOnboardingEvent(
	event: MobileAnalyticsEvent,
): event is OnboardingEvent {
	return (
		event.name === "mobile_vault_created" ||
		event.name === "mobile_github_sign_in_completed" ||
		event.name === "mobile_git_clone_completed"
	);
}

function onboardingEventProperties(
	event: OnboardingEvent,
): Record<string, string> {
	if (event.name === "mobile_vault_created") return { kind: event.kind };
	if (event.name === "mobile_github_sign_in_completed")
		return signInEventProperties(event);
	return cloneEventProperties(event);
}

function signInEventProperties(
	event: Extract<OnboardingEvent, { name: "mobile_github_sign_in_completed" }>,
): Record<string, string> {
	return event.outcome === "failed"
		? { outcome: event.outcome, failure_kind: event.failure_kind }
		: { outcome: event.outcome };
}

function cloneEventProperties(
	event: Extract<OnboardingEvent, { name: "mobile_git_clone_completed" }>,
): Record<string, string> {
	return event.outcome === "failed"
		? {
				outcome: event.outcome,
				failure_kind: event.failure_kind,
				failure_phase: event.failure_phase,
				error_code: event.error_code,
				duration_bucket: event.duration_bucket,
			}
		: { outcome: event.outcome, duration_bucket: event.duration_bucket };
}

function workspaceEventProperties(
	event: MobileAnalyticsEvent,
): Record<string, string> {
	if (event.name === "theme_mode_changed") return { mode: event.mode };
	if (event.name === "mobile_note_swipe_used") return { action: event.action };
	if (event.name === "mobile_setting_changed")
		return { setting: event.setting };
	if ("preview_kind" in event) return { preview_kind: event.preview_kind };
	if (event.name === "mobile_vault_catalog_used")
		return { action: event.action, kind: event.kind };
	if ("operation" in event) return { operation: event.operation };
	return {};
}
