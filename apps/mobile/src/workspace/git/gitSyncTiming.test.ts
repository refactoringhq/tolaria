import { expect, it, vi } from "vitest";
import { createGitSyncTiming } from "./gitSyncTiming";

it("logs elapsed sync phases and Git progress phases", () => {
	let timestamp = 0;
	const sink = vi.fn();
	const timing = createGitSyncTiming(() => timestamp, sink);
	timing.phase("checkpoint");
	timestamp = 7;
	timing.phase("fetch");
	timestamp = 16;
	timing.progress("Receiving objects");
	timestamp = 20;
	timing.progress("Resolving deltas");
	timestamp = 24;
	timing.finish("synced");

	expect(sink).toHaveBeenCalledWith(
		"[git-sync-timing]",
		JSON.stringify({
			outcome: "synced",
			totalMs: 24,
			phasesMs: { checkpoint: 7, fetch: 17 },
			gitProgressMs: { "Receiving objects": 4, "Resolving deltas": 4 },
		}),
	);
});
