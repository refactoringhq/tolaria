import { describe, expect, it, vi } from "vitest";
import { buildNavigationCommands } from "./navigationCommands";

function isOffered(id: string, gitFeaturesEnabled?: boolean) {
	const commands = buildNavigationCommands({
		onQuickOpen: vi.fn(),
		onSelect: vi.fn(),
		gitFeaturesEnabled,
	});
	return commands.find((command) => command.id === id)?.enabled;
}

describe("buildNavigationCommands", () => {
	it.each(["go-changes", "go-pulse"])(
		"offers %s only where Git works",
		(id) => {
			expect(isOffered(id)).toBe(true);
			expect(isOffered(id, true)).toBe(true);
			expect(isOffered(id, false)).toBe(false);
		},
	);
});
