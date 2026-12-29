import { describe, expect, it } from "vitest";
import {
	afterDeletion,
	CLOSED,
	dependsOnShown,
	type ImageVersion,
	joined,
	mayBeHidden,
	NONE,
	type Standing,
	standingAfter,
	UNSEEN,
} from "../src/images/imageStanding.ts";

// TOL-659: what each version of a note makes of an image. Only somebody with the whole vault
// opens one, and what a guest wrote stays closed whatever anybody does to the note later.

const open = (...since: string[]): Standing => ({
	kind: "open",
	since: new Set(since),
});
const SHOWN = { isMentioned: true, isShown: true };
const NAMED = { isMentioned: true, isShown: false };
const WITHOUT = { isMentioned: false, isShown: false };
const BY = ["vault", "note", "both", "unclear"] as const;

interface Rest {
	by: ImageVersion["by"];
	isMentioned: boolean;
	isShown: boolean;
	isListed?: boolean;
}

const version = ({ isListed = false, ...rest }: Rest): ImageVersion => ({
	commit: "now",
	isListed,
	...rest,
});

describe("an image nobody has put in yet", () => {
	it("opens when somebody with the whole vault puts it in", () => {
		expect(standingAfter(NONE, version({ by: "vault", ...SHOWN }))).toEqual(
			open("now"),
		);
	});

	it("doesn’t open while people of the vault only write about it", () => {
		expect(standingAfter(NONE, version({ by: "vault", ...NAMED }))).toEqual(
			NONE,
		);
	});

	it.each(["note", "unclear"] as const)(
		"closes when its address is written by: %s",
		(by) => {
			expect(standingAfter(NONE, version({ by, ...SHOWN }))).toEqual(CLOSED);
			expect(standingAfter(NONE, version({ by, ...NAMED }))).toEqual(CLOSED);
			const listed = version({ by, ...SHOWN, isListed: true });
			expect(standingAfter(NONE, listed)).toEqual(CLOSED);
		},
	);

	it("opens in a save of both only when it is one of the vault’s", () => {
		const both = version({ by: "both", ...SHOWN });
		expect(standingAfter(NONE, both)).toEqual(CLOSED);
		expect(standingAfter(NONE, { ...both, isListed: true })).toEqual(
			open("now"),
		);
		const written = version({ by: "both", ...NAMED, isListed: true });
		expect(standingAfter(NONE, written)).toEqual(CLOSED);
	});

	it.each(BY)("stays unknown while nobody names it: %s", (by) => {
		const next = standingAfter(NONE, version({ by, ...WITHOUT }));
		expect(next.kind).toBe("none");
		// Whoever has only the note may have hidden an address in what they wrote.
		expect(mayBeHidden(next)).toBe(by !== "vault");
		const later = standingAfter(UNSEEN, version({ by, ...WITHOUT }));
		expect(mayBeHidden(later)).toBe(true);
	});
});

describe("an image that is open", () => {
	it.each(BY)("stays open while the note names it: %s", (by) => {
		const before = open("then");
		expect(standingAfter(before, version({ by, ...SHOWN }))).toEqual(before);
		expect(standingAfter(before, version({ by, ...NAMED }))).toEqual(before);
	});

	it("is out when people of the vault take it out", () => {
		const without = version({ by: "vault", ...WITHOUT });
		for (const by of ["vault", "both"] as const) {
			const next = standingAfter(open("then"), { ...without, by });
			expect(next).toEqual(UNSEEN);
			expect(standingAfter(next, version({ by: "note", ...SHOWN }))).toEqual(
				CLOSED,
			);
		}
	});

	it.each(["note", "unclear"] as const)(
		"may be put back after it was taken out by: %s",
		(by) => {
			const without = standingAfter(open("then"), version({ by, ...WITHOUT }));
			expect(standingAfter(without, version({ by, ...SHOWN }))).toEqual(
				open("then"),
			);
		},
	);
});

describe("an image that is closed", () => {
	it.each(BY)("stays closed whatever comes: %s", (by) => {
		for (const text of [SHOWN, NAMED, WITHOUT]) {
			const next = version({ by, ...text, isListed: true });
			expect(standingAfter(CLOSED, next)).toEqual(CLOSED);
		}
	});
});

describe("versions that come together", () => {
	it("are closed when one of them is", () => {
		expect(joined([open("a"), CLOSED, NONE])).toEqual(CLOSED);
	});

	it("are open since all the commits that brought the image in", () => {
		const together = joined([open("a", "c"), NONE, open("b", "a")]);
		expect(together).toEqual(open("a", "b", "c"));
	});

	it("say nothing when none of them does", () => {
		expect(joined([])).toEqual(NONE);
		expect(joined([NONE, NONE])).toEqual(NONE);
	});

	it("remember that guests wrote in one of them", () => {
		expect(joined([NONE, UNSEEN])).toEqual(UNSEEN);
	});
});

describe("a note that is deleted", () => {
	it("keeps closed what was closed, and nothing else", () => {
		expect(afterDeletion(CLOSED)).toEqual(CLOSED);
		for (const before of [NONE, UNSEEN, open("then")])
			expect(afterDeletion(before)).toEqual(UNSEEN);
	});
});

describe("whether a note shows an image", () => {
	it("only matters where that could open it", () => {
		for (const before of [NONE, UNSEEN, CLOSED, open("then")])
			for (const by of BY)
				for (const isMentioned of [true, false])
					for (const isListed of [true, false]) {
						const rest = { by, isMentioned, isListed };
						const hidden = version({ ...rest, isShown: false });
						const shown = version({ ...rest, isShown: isMentioned });
						const isSame =
							JSON.stringify(standingAfter(before, hidden).kind) ===
							JSON.stringify(standingAfter(before, shown).kind);
						if (!isSame) expect(dependsOnShown(before, hidden)).toBe(true);
					}
	});

	it("doesn’t matter once the image is open or closed", () => {
		const byVault = version({ by: "vault", ...SHOWN });
		expect(dependsOnShown(NONE, byVault)).toBe(true);
		expect(dependsOnShown(open("then"), byVault)).toBe(false);
		expect(dependsOnShown(CLOSED, byVault)).toBe(false);
	});
});
