import { describe, expect, it } from "vitest";
import { ACCESS_VAULT_SCOPE } from "../../../packages/protocol/src/index";
import type { IncomingShare } from "../../lib/sharing/sharesApi";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { matchingRows } from "../note-list/matchingRows";
import { BREAD, shared } from "./sharedNotes.testUtils";
import { sharedRowsOf } from "./sharedRows";

const ENTRY = makeEntry({ path: BREAD, title: "Sourdough bread" });

function rowsOf(...shares: IncomingShare[]) {
	return sharedRowsOf({
		shares,
		entries: [ENTRY],
		vaultId: "v_1",
		locale: "en",
	});
}

describe("the rows of what others share", () => {
	it("says who shared a note and what may be done with it", () => {
		const [viewed, edited] = rowsOf(
			shared({ scope: "soup.md", title: "Soup" }),
			shared({ scope: "cake.md", title: "Cake", role: "editor" }),
		);
		expect(viewed).toMatchObject({
			title: "Soup",
			detail: "from Nora Lindqvist · View only",
			entry: null,
		});
		expect(edited?.detail).toBe("from Nora Lindqvist · Can edit");
	});

	it("shows an open note as it is called now, not as it was when it was shared", () => {
		const [row] = rowsOf(shared({ title: "Bread" }));
		expect(row).toMatchObject({ title: "Sourdough bread", entry: ENTRY });
	});

	it("doesn't take the same path in another vault for the open note", () => {
		const [row] = rowsOf(shared({ vaultId: "v_2" }));
		expect(row).toMatchObject({ title: "Bread", entry: null });
	});

	it("names a whole vault by its name", () => {
		const whole = shared({ scope: ACCESS_VAULT_SCOPE, title: null });
		expect(rowsOf(whole).at(0)).toMatchObject({
			title: "Kitchen",
			entry: null,
		});
		expect(rowsOf({ ...whole, vault: null }).at(0)?.title).toBe("Entire vault");
	});

	it("falls back to the file's name, and leaves out an owner nobody knows", () => {
		const row = rowsOf(
			shared({ scope: "plans/trip to rome.md", title: null, owner: null }),
		).at(0);
		expect(row?.title).toBe("trip to rome");
		expect(row?.detail).toBe("View only");
	});

	it("finds rows by what they are called and by who shared them", () => {
		const rows = rowsOf(
			shared({ scope: "soup.md", title: "Soup" }),
			shared({
				scope: "cake.md",
				title: "Cake",
				owner: { userId: "u_omar", name: "Omar", email: null, github: null },
			}),
		);
		const titles = (query: string) =>
			matchingRows(rows, query).map(({ title }) => title);
		expect(titles("sou")).toEqual(["Soup"]);
		expect(titles("omar")).toEqual(["Cake"]);
		expect(titles("")).toEqual(["Soup", "Cake"]);
		expect(titles("pizza")).toEqual([]);
	});
});
