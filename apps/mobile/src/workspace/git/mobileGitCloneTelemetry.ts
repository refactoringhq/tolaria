import type { MobileAnalyticsEvent } from "../../analytics/mobileAnalytics";
import { gitCloneFailureDetails } from "./gitCloneProgress";

type Capture = (event: MobileAnalyticsEvent) => void;

export function captureCloneSuccess(capture: Capture, startedAt: number) {
	capture({
		name: "mobile_git_clone_completed",
		outcome: "success",
		duration_bucket: cloneDurationBucket(Date.now() - startedAt),
	});
}

export function captureCloneFailure(input: {
	capture: Capture;
	aborted: boolean;
	stage: string;
	failure: unknown;
	startedAt: number;
}) {
	const { capture, aborted, stage, failure, startedAt } = input;
	logCloneFailure(stage, failure);
	const duration_bucket = cloneDurationBucket(Date.now() - startedAt);
	if (aborted) {
		capture({
			name: "mobile_git_clone_completed",
			outcome: "cancelled",
			duration_bucket,
		});
		return "cancelled" as const;
	}
	const details = gitCloneFailureDetails(failure) ?? {
		phase: "repository" as const,
		code: "cloneRepositoryFailed" as const,
	};
	capture({
		name: "mobile_git_clone_completed",
		outcome: "failed",
		failure_kind: cloneFailureKind(failure),
		failure_phase: details.phase,
		error_code: details.code,
		duration_bucket,
	});
	throw failure;
}

function logCloneFailure(stage: string, failure: unknown) {
	if (typeof __DEV__ !== "undefined" && !__DEV__) return;
	const error = failure instanceof Error ? failure : new Error(typeof failure);
	const cause = error.cause instanceof Error ? error.cause : error;
	const code =
		"code" in cause && typeof cause.code === "string" ? cause.code : undefined;
	const message = cause.message
		.replace(/https?:\/\/\S+/gu, "[url]")
		.slice(0, 180);
	console.error("[TOL-363] GitHub clone failed", {
		stage,
		name: cause.name,
		code,
		message,
	});
}

function cloneDurationBucket(
	durationMs: number,
): "<10s" | "10-30s" | "30-120s" | "2-10m" | ">10m" {
	if (durationMs < 10_000) return "<10s";
	if (durationMs < 30_000) return "10-30s";
	if (durationMs < 120_000) return "30-120s";
	if (durationMs < 600_000) return "2-10m";
	return ">10m";
}

const failureMatchers = [
	{ kind: "timeout", tokens: ["timeout", "timed out"] },
	{ kind: "denied", tokens: ["auth", "denied", "401", "403"] },
	{ kind: "network", tokens: ["network", "offline", "fetch"] },
] as const;

function cloneFailureKind(
	failure: unknown,
): "network" | "denied" | "timeout" | "unknown" {
	const error = failure instanceof Error ? failure : null;
	const cause = error?.cause instanceof Error ? error.cause : error;
	const message = cause?.message.toLowerCase() ?? "";
	return (
		failureMatchers.find(({ tokens }) =>
			tokens.some((token) => message.includes(token)),
		)?.kind ?? "unknown"
	);
}
