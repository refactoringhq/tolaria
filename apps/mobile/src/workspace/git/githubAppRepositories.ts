import type { GitHubRepository, GitHubSession } from "./githubAuth";
import { type GitHubRequest, githubApi } from "./githubRequest";

type Installation = { id: number };
type Page<T> = {
	total_count: number;
	installations?: T[];
	repositories?: T[];
};

export async function listGitHubAppRepositories(
	session: GitHubSession,
	page: number,
	request: GitHubRequest = fetch,
	signal?: AbortSignal,
) {
	const installations = await getAllPages<Installation>(
		"user/installations",
		"installations",
		session.accessToken,
		request,
		signal,
	);
	const repositories: GitHubRepository[] = [];
	for (const { id } of installations) {
		const selected = await getAllPages<GitHubRepository>(
			`user/installations/${id}/repositories`,
			"repositories",
			session.accessToken,
			request,
			signal,
		);
		repositories.push(...selected);
	}
	const unique = [
		...new Map(
			repositories.map((repository) => [repository.id, repository]),
		).values(),
	];
	return unique.slice((page - 1) * 100, page * 100);
}

async function getAllPages<T>(
	path: string,
	field: "installations" | "repositories",
	token: string,
	request: GitHubRequest,
	signal?: AbortSignal,
) {
	const result: T[] = [];
	let page = 1;
	let total = 0;
	do {
		const response = await githubApi<Page<T>>(
			`${path}?per_page=100&page=${page}`,
			token,
			request,
			signal,
		);
		const items = response[field] ?? [];
		result.push(...items);
		total = response.total_count;
		page += 1;
	} while (result.length < total);
	return result;
}
