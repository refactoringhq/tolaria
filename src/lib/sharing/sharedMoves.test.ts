import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccessGrant } from "../../../packages/protocol/src/index";
import {
	followGivenNotes,
	movesBetween,
	placeNow,
	resetSharedMovesForTests,
	subscribeSharedMoves,
} from "./sharedMoves";

const LISBON = "trips/lisbon.md";
const PORTO = "trips/porto.md";
const BUDGET = "budget.md";

/** A note given to someone, as the server names it: where it is, and whose turn it is. */
function given(scope: string, id?: string): AccessGrant {
	return id ? { scope, role: "viewer", id } : { scope, role: "viewer" };
}

function moves(before: AccessGrant[], after: AccessGrant[]) {
	return Object.fromEntries(movesBetween(before, after));
}

describe("where the notes someone was given went (TOL-658)", () => {
	it("is where their grants say they are now", () => {
		expect(
			moves(
				[given(LISBON, "a1"), given(BUDGET, "b2")],
				[given("archive/lisbon.md", "a1"), given(BUDGET, "b2")],
			),
		).toEqual({ [LISBON]: "archive/lisbon.md" });
	});

	it("tells two notes that swapped their names apart", () => {
		expect(
			moves(
				[given(LISBON, "a1"), given(PORTO, "c3")],
				[given(PORTO, "a1"), given(LISBON, "c3")],
			),
		).toEqual({ [LISBON]: PORTO, [PORTO]: LISBON });
	});

	it("is nowhere when another of the notes has taken the place of one that is gone", () => {
		expect(
			moves([given(LISBON, "a1"), given(PORTO, "c3")], [given(LISBON, "c3")]),
		).toEqual({ [LISBON]: null, [PORTO]: LISBON });
	});

	it.each<[string, AccessGrant[], AccessGrant[]]>([
		["nothing changed", [given(LISBON, "a1")], [given(LISBON, "a1")]],
		["a note was taken back", [given(LISBON, "a1")], [given(BUDGET, "b2")]],
		[
			"a note was taken back and given again",
			[given(LISBON, "a1")],
			[given(LISBON, "d4")],
		],
		["the server names no grants", [given(LISBON)], [given(PORTO)]],
		["there was nothing before", [], [given(LISBON, "a1")]],
		["the whole vault is shared", [given("*", "e5")], [given("*", "e5")]],
	])("is not known when %s", (_when, before, after) => {
		expect(moves(before, after)).toEqual({});
	});
});

describe("following the notes someone was given", () => {
	afterEach(() => resetSharedMovesForTests());

	it("finds a note by every path it had while this page was open", () => {
		followGivenNotes([given(LISBON, "a1")]);
		followGivenNotes([given(PORTO, "a1")]);
		followGivenNotes([given(PORTO, "c3"), given(BUDGET, "a1")]);

		expect(placeNow(LISBON)).toBe(BUDGET);
		expect(placeNow(PORTO)).toBe(PORTO);
		expect(placeNow("other.md")).toBeNull();

		followGivenNotes([given(PORTO, "c3")]);
		expect(placeNow(LISBON)).toBeNull();
	});

	it("finds a note by the path it was shared under, on a page that never saw it there", () => {
		followGivenNotes([{ ...given(PORTO, "a1"), was: LISBON }]);

		expect(placeNow(LISBON)).toBe(PORTO);
	});

	it("takes the path a note has over one that another had", () => {
		followGivenNotes([
			{ ...given(PORTO, "a1"), was: LISBON },
			{ ...given(LISBON, "c3"), was: PORTO },
		]);

		expect(placeNow(LISBON)).toBe(LISBON);
		expect(placeNow(PORTO)).toBe(PORTO);
	});

	it("tells about moves once, between one answer and the next", () => {
		const moved = vi.fn();
		const stop = subscribeSharedMoves(moved);

		followGivenNotes([given(LISBON, "a1")]);
		expect(moved).not.toHaveBeenCalled();
		followGivenNotes([given(PORTO, "a1")]);
		followGivenNotes([given(PORTO, "a1")]);

		expect(moved).toHaveBeenCalledExactlyOnceWith(new Map([[LISBON, PORTO]]));
		stop();
		followGivenNotes([given(BUDGET, "a1")]);
		expect(moved).toHaveBeenCalledOnce();
	});
});
