import type { GitHubRepository } from "./githubAuth";

export function filterGitHubRepositories(
	repositories: GitHubRepository[],
	query: string,
): GitHubRepository[] {
	const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
	if (words.length === 0) return repositories;
	return repositories.filter((repository) => {
		const name = repository.full_name.toLocaleLowerCase();
		return words.every((word) => name.includes(word));
	});
}

export function githubRepositoryEmptyState({
	repositoryCount,
	query,
	hasSession,
	busy,
	hasError,
}: {
	repositoryCount: number;
	query: string;
	hasSession: boolean;
	busy: boolean;
	hasError: boolean;
}): "no-accessible-repositories" | "no-search-results" | null {
	if (!hasSession || busy || hasError || repositoryCount > 0) return null;
	return query.trim() ? "no-search-results" : "no-accessible-repositories";
}
