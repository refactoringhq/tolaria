import { describe, expect, it } from "vitest";
import {
	filterGitHubRepositories,
	githubRepositoryEmptyState,
} from "./githubRepositorySearch";

const repositories = [
	{
		id: 1,
		full_name: "refactoringhq/Laputa",
		clone_url: "https://github.com/refactoringhq/Laputa.git",
		private: true,
	},
	{
		id: 2,
		full_name: "example/notes",
		clone_url: "https://github.com/example/notes.git",
		private: false,
	},
	{
		id: 3,
		full_name: "refactoringhq/tolaria",
		clone_url: "https://github.com/refactoringhq/tolaria.git",
		private: false,
	},
];

describe("repository picker search", () => {
	it("preserves the updated-first GitHub order for a blank query", () => {
		expect(filterGitHubRepositories(repositories, "  ")).toEqual(repositories);
	});
	it("matches owner and repository case-insensitively across query words", () => {
		expect(filterGitHubRepositories(repositories, " REFA lap ")).toEqual([
			repositories[0],
		]);
	});
	it("does not replace an empty result with unrelated repositories", () => {
		expect(filterGitHubRepositories(repositories, "missing")).toEqual([]);
	});
	it("distinguishes an empty access list from an unmatched search", () => {
		expect(
			githubRepositoryEmptyState({
				repositoryCount: 0,
				query: "",
				hasSession: false,
				busy: false,
				hasError: false,
			}),
		).toBeNull();
		expect(
			githubRepositoryEmptyState({
				repositoryCount: 0,
				query: "",
				hasSession: true,
				busy: false,
				hasError: false,
			}),
		).toBe("no-accessible-repositories");
		expect(
			githubRepositoryEmptyState({
				repositoryCount: 0,
				query: "private",
				hasSession: true,
				busy: false,
				hasError: false,
			}),
		).toBe("no-search-results");
	});
	it("omits the empty state while loading, on error, or with results", () => {
		const state = (repositoryCount: number, busy = false, hasError = false) =>
			githubRepositoryEmptyState({
				repositoryCount,
				query: "",
				hasSession: true,
				busy,
				hasError,
			});
		expect(state(0, true)).toBeNull();
		expect(state(0, false, true)).toBeNull();
		expect(state(1)).toBeNull();
	});
});
