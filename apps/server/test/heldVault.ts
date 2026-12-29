import { vi } from "vitest";
import type { Vault } from "../src/vault.ts";

/**
 * The git commands that run from now on while the vault is held, by their names. Everybody else
 * waits for those, also the owner who only wants to save.
 */
export function commandsWhileHeld(vault: Vault): string[] {
	const commands: string[] = [];
	let held = 0;
	const unchanged = vault.unchanged.bind(vault);
	vi.spyOn(vault, "unchanged").mockImplementation((read) =>
		unchanged(async () => {
			held += 1;
			try {
				return await read();
			} finally {
				held -= 1;
			}
		}),
	);
	vault.readBy((repo) => {
		const run = repo.run.bind(repo);
		vi.spyOn(repo, "run").mockImplementation((args, options) => {
			if (held > 0) commands.push(args.at(0) ?? "");
			return run(args, options);
		});
	});
	return commands;
}
