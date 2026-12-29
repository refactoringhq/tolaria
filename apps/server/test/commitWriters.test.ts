import { describe, expect, it } from "vitest";
import {
	authorshipOf,
	type CommitWriters,
	Writers,
	writerTrailers,
} from "../src/commitWriters.ts";

// TOL-659: a commit says whether everything in it comes from people who have the whole vault,
// because an image in a shared note is only opened when one of them put it there.

const SERVER = "remote@tolaria.invalid";
const DESKTOP = "luca@example.com";
const ANA = { name: "ana", email: "ana@example.com" };
const BEN = { name: "ben", email: "ben@example.com" };
const OWNER = { access: "vault" } as const;
const MEMBER = { access: "vault", author: ANA } as const;
const GUEST = { access: "note", author: BEN } as const;

interface Made {
	by?: string;
	author?: string;
	subject?: string;
}

/** What a commit with these last lines says, made by the server unless said otherwise. */
function read(trailers: string, made: Made = {}) {
	const { by = SERVER, author = by, subject = "Update a.md" } = made;
	const message = `${subject}\n\n${trailers}\n`;
	return authorshipOf({ author, committer: by, message }, SERVER);
}

const roundTrip = (writers: CommitWriters) => read(writerTrailers(writers));

describe("the last lines of a commit", () => {
	it("stay away when only the owner wrote", () => {
		expect(writerTrailers([])).toBe("");
		expect(writerTrailers([OWNER, OWNER])).toBe("");
		expect(writerTrailers([OWNER, { images: ["attachments/a.png"] }])).toBe("");
	});

	it("name a member and say that they have the whole vault", () => {
		expect(writerTrailers([MEMBER])).toBe(
			"Co-authored-by: ana <ana@example.com>\nTolaria-Access: vault",
		);
		expect(roundTrip([MEMBER, OWNER])).toEqual({ by: "vault", images: [] });
	});

	it("say of a guest that they only have the note, also when nobody can name them", () => {
		expect(writerTrailers([GUEST])).toBe(
			"Co-authored-by: ben <ben@example.com>\nTolaria-Access: note",
		);
		expect(writerTrailers([{ access: "note" }])).toBe("Tolaria-Access: note");
		expect(roundTrip([GUEST])).toEqual({ by: "note", images: [] });
	});

	it("list the images of the vault’s people only when a guest wrote as well", () => {
		const images = { images: ["attachments/a.png", "attachments/a.png"] };

		expect(writerTrailers([MEMBER, images])).not.toContain("Tolaria-Image");
		expect(writerTrailers([GUEST, images])).not.toContain("Tolaria-Image");
		expect(writerTrailers([OWNER, GUEST, images])).toBe(
			[
				"Co-authored-by: ben <ben@example.com>",
				"Tolaria-Access: vault, note",
				"Tolaria-Image: attachments/a.png",
			].join("\n"),
		);
	});

	it.each([
		"attachments/a.png",
		"attachments/Zürich im März.png",
		"attachments/100%.png",
		"attachments/a%2fb#1?.png",
		"attachments/line\nTolaria-Image: attachments/b.png",
		"attachments/図.png",
	])("read back the image %j", (path) => {
		expect(roundTrip([OWNER, GUEST, { images: [path] }])).toEqual({
			by: "both",
			images: [path],
		});
	});

	it("leave out an image whose name is no text, and all after the hundredth", () => {
		const many = Array.from({ length: 150 }, (_, i) => `attachments/${i}.png`);
		const { images } = roundTrip([
			OWNER,
			GUEST,
			{ images: ["attachments/\uD800.png", ...many] },
		]);

		expect(images).toEqual(many.slice(0, 99));
	});

	it("keep naming people of commits that say nothing about access", () => {
		expect(writerTrailers([{ author: ANA }, { author: BEN }])).toBe(
			"Co-authored-by: ana <ana@example.com>\nCo-authored-by: ben <ben@example.com>",
		);
	});
});

describe("who wrote a commit", () => {
	const NOTE = "Tolaria-Access: note";

	it("is the vault’s people for commits made elsewhere, whatever they are called", () => {
		for (const subject of ["Update a.md", "Replay 3 changes", "Notes"]) {
			expect(read("", { by: DESKTOP, subject }).by).toBe("vault");
		}
		const paired = { by: DESKTOP, subject: "Notes" };
		expect(read("Co-authored-by: eva <eva@x.yz>", paired).by).toBe("vault");
	});

	it("is the owner for commits of the server that name nobody", () => {
		expect(read("").by).toBe("vault");
		expect(read("", { subject: "Rename a.md to b.md" }).by).toBe("vault");
	});

	it("is unclear for what the server commits by itself", () => {
		for (const subject of [
			"Replay 2 local change(s) onto upstream",
			"Server shutdown: flush pending changes",
			"Conflict copy of a.md",
		]) {
			expect(read("", { subject }).by).toBe("unclear");
		}
	});

	it("is unclear for commits from before they said anything about access", () => {
		expect(read("Co-authored-by: ben <ben@example.com>").by).toBe("unclear");
	});

	it("stays the guest when their commit was moved onto another one", () => {
		expect(read(NOTE, { by: DESKTOP, author: SERVER }).by).toBe("note");
		expect(read(NOTE, { by: SERVER, author: DESKTOP }).by).toBe("note");
	});

	it("is unclear when several commits became one", () => {
		const squashed = "Tolaria-Access: vault\n\nTolaria-Access: note";

		expect(read(squashed).by).toBe("unclear");
		expect(read(`${NOTE}\n\n${NOTE}`).by).toBe("unclear");
		expect(read(NOTE, { by: DESKTOP }).by).toBe("unclear");
		expect(read("tolaria-access: Note", { by: DESKTOP }).by).toBe("unclear");
	});

	it("is unclear when nobody knows the word", () => {
		expect(read("Tolaria-Access: everybody").by).toBe("unclear");
		expect(read("Tolaria-Access:").by).toBe("unclear");
	});

	it("does not take images from anything but a save of both", () => {
		const image = "Tolaria-Image: attachments/a.png";

		expect(read(`${NOTE}\n${image}`).images).toEqual([]);
		expect(read(image).images).toEqual([]);
		expect(
			read(`Tolaria-Access: vault, note\nTolaria-Image: %E0%A4%A\n${image}`),
		).toEqual({ by: "both", images: ["attachments/a.png"] });
	});
});

describe("everyone who had a part in what is not saved yet", () => {
	it("is named once, by address and what they may open", () => {
		const writers = new Writers();
		writers.add([OWNER, GUEST]);
		writers.add([{ ...GUEST, author: { ...BEN, email: "BEN@example.com" } }]);
		writers.add([{ ...GUEST, access: "vault" }, OWNER]);

		expect(writers.take()).toEqual([
			OWNER,
			GUEST,
			{ ...GUEST, access: "vault" },
		]);
		expect(writers.take()).toEqual([]);
	});
});
