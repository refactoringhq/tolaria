import fs from "node:fs";
import type { HttpClient } from "isomorphic-git";
import { expect, it, vi } from "vitest";
import { gitCloneFailureDetails } from "./gitCloneProgress";
import { cloneGitVault } from "./gitRemote";

const clone = vi.hoisted(() => vi.fn());
vi.mock("isomorphic-git", async (importOriginal) => {
	const actual = await importOriginal<typeof import("isomorphic-git")>();
	return { ...actual, default: { ...actual.default, clone } };
});

const context = {
	fs,
	dir: "/unused-clone-fixture",
	http: { request: vi.fn() } as unknown as HttpClient,
};

it("updates the clone UI as soon as server compression completes", async () => {
	const onProgress = vi.fn();
	clone.mockImplementation(async (options) => {
		await options.onProgress({
			phase: "Compressing objects",
			loaded: 4_417,
			total: 4_417,
		});
	});
	await cloneGitVault(
		{ ...context, onProgress },
		"https://github.com/team/vault",
	);
	expect(onProgress).toHaveBeenLastCalledWith({
		phase: "Receiving objects",
		loaded: 0,
		total: 0,
	});
});

it("supplies GitHub credentials for smart HTTP repository endpoints", async () => {
	const onAuth = vi.fn();
	clone.mockImplementation(async (options) => {
		onAuth(
			options.onAuth(
				"https://github.com/team/vault.git/info/refs?service=git-upload-pack",
			),
			options.onAuth(
				"https://github.com/team/other.git/info/refs?service=git-upload-pack",
			),
		);
	});
	await cloneGitVault(
		{ ...context, token: "test" },
		"https://github.com/team/vault",
	);
	expect(onAuth).toHaveBeenCalledExactlyOnceWith(
		{ username: "x-access-token", password: "test" },
		{ cancel: true },
	);
});

it.each([
	[
		"pack-download",
		"clonePackDownloadFailed",
		{ phase: "Compressing objects", loaded: 4_417, total: 4_417 },
	],
	[
		"pack-download",
		"clonePackDownloadFailed",
		{ phase: "Receiving objects", loaded: 1, total: 10 },
	],
	[
		"pack-index",
		"clonePackIndexFailed",
		{ phase: "Resolving deltas", loaded: 1, total: 10 },
	],
	[
		"checkout-write",
		"cloneCheckoutWriteFailed",
		{ phase: "Updating workdir", loaded: 1, total: 10 },
	],
] as const)(
	"wraps %s failures with a stable, safe code",
	async (phase, code, progress) => {
		clone.mockImplementation(async (options) => {
			await options.onProgress(progress);
			throw new Error("The operation failed. /private/vault");
		});
		let failure: unknown;
		try {
			await cloneGitVault(context, "https://github.com/team/vault");
		} catch (error) {
			failure = error;
		}
		expect(gitCloneFailureDetails(failure)).toEqual({ phase, code });
		expect(failure).toMatchObject({ name: "GitCloneFailure", message: code });
		expect((failure as Error).message).not.toContain("/private/vault");
	},
);
