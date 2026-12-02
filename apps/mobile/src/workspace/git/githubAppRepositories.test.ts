import { expect, it, vi } from "vitest";
import { listGitHubAppRepositories } from "./githubAppRepositories";
import type { GitHubSession } from "./githubAuth";

const session: GitHubSession = {
	accessToken: "test-only",
	login: "tester",
	userId: 42,
	provider: "github-app",
};

function repository(id: number) {
	return {
		id,
		full_name: `owner/repo-${id}`,
		clone_url: `https://github.com/owner/repo-${id}.git`,
		private: true,
	};
}

it("lists repositories returned by the user's selected App installations", async () => {
	const request = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(
			Response.json({ total_count: 1, installations: [{ id: 17 }] }),
		)
		.mockResolvedValueOnce(
			Response.json({ total_count: 1, repositories: [repository(23)] }),
		);

	await expect(listGitHubAppRepositories(session, 1, request)).resolves.toEqual(
		[repository(23)],
	);
	expect(request.mock.calls.map(([url]) => url)).toEqual([
		"https://api.github.com/user/installations?per_page=100&page=1",
		"https://api.github.com/user/installations/17/repositories?per_page=100&page=1",
	]);
});

it("combines selected installations and returns the requested repository page", async () => {
	const firstPage = Array.from({ length: 100 }, (_, index) =>
		repository(index + 1),
	);
	const request = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(
			Response.json({
				total_count: 2,
				installations: [{ id: 17 }, { id: 29 }],
			}),
		)
		.mockResolvedValueOnce(
			Response.json({ total_count: 101, repositories: firstPage }),
		)
		.mockResolvedValueOnce(
			Response.json({ total_count: 101, repositories: [repository(101)] }),
		)
		.mockResolvedValueOnce(
			Response.json({ total_count: 1, repositories: [repository(102)] }),
		);

	await expect(listGitHubAppRepositories(session, 2, request)).resolves.toEqual(
		[repository(101), repository(102)],
	);
	expect(request.mock.calls.map(([url]) => url)).toEqual([
		"https://api.github.com/user/installations?per_page=100&page=1",
		"https://api.github.com/user/installations/17/repositories?per_page=100&page=1",
		"https://api.github.com/user/installations/17/repositories?per_page=100&page=2",
		"https://api.github.com/user/installations/29/repositories?per_page=100&page=1",
	]);
});

it("returns no repositories when the user has not installed the App", async () => {
	const request = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(
			Response.json({ total_count: 0, installations: [] }),
		);

	await expect(listGitHubAppRepositories(session, 1, request)).resolves.toEqual(
		[],
	);
	expect(request).toHaveBeenCalledTimes(1);
});
