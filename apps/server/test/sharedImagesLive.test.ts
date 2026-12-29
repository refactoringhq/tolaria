import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { COLLAB_CLOSE, ROUTES } from "../../../packages/protocol/src/index.ts";
import { TOKEN } from "./accessHelpers.ts";
import { settle } from "./collabHelpers.ts";
import { HIDDEN } from "./hiddenAddresses.ts";
import { type OpenNote, OpenNotes } from "./openNotes.ts";
import { Pictures } from "./pictures.ts";
import { datedTicket } from "./servedVault.ts";
import {
	LOGO,
	NOTE,
	SALARY,
	SharedPictures,
	trip,
	UNUSED,
} from "./sharedPictures.ts";

// TOL-659: the images of a note that several people have open. The owner's new image is there for
// guests at once; an address that a guest writes opens nothing, neither now nor later.

const MOVED = "travel/norway.md";

let pictures: SharedPictures;
let notes: OpenNotes;

beforeEach(async () => {
	pictures = await SharedPictures.start({
		policy: { idleMs: 60_000, maxWaitMs: 60_000 },
		lingerMs: 10,
	});
	notes = new OpenNotes(pictures.served);
});

afterEach(async () => {
	notes.close();
	await settle(20);
	await pictures.stop();
});

/** A note in somebody's editor, and what they do with its images. */
interface Page extends OpenNote {
	pictures: Pictures;
}

/** The shared note in the editor of the owner, unless it is said whose. */
async function open(credential = TOKEN, path = NOTE): Promise<Page> {
	const note = await notes.open({ path, credential });
	await note.provider.whenSynced();
	return { ...note, pictures: new Pictures(note.provider.doc) };
}

/** Waits until the server and everyone else have what was just done. */
const arrived = (): Promise<void> => settle(20);

/** Everyone leaves, and the server writes what they did into the file. */
async function leave(path = NOTE): Promise<string> {
	await arrived();
	const before = await pictures.served.head();
	notes.close();
	await expect.poll(() => pictures.served.head()).not.toBe(before);
	return (await pictures.served.read({ path })).text;
}

const address = (image: string): string => `./${image}`;

describe("an image that the owner puts into an open note", () => {
	it("is there for guests at once, and after it is saved", async () => {
		const credential = await pictures.guest();
		const visitor = await pictures.visitor();
		const owner = await open();
		await open(credential);
		expect(await pictures.status({ path: UNUSED, credential })).toBe(404);

		await owner.pictures.insert(address(UNUSED));
		await arrived();

		expect(await pictures.status({ path: UNUSED, credential })).toBe(200);
		expect(await pictures.status({ path: UNUSED, credential: visitor })).toBe(
			200,
		);
		expect(await leave()).toContain(UNUSED);
		expect(await pictures.status({ path: UNUSED, credential })).toBe(200);
	});

	it("is closed for guests once it is saved that the owner took it out", async () => {
		const credential = await pictures.guest();
		const owner = await open();

		owner.pictures.cut(address(LOGO));

		expect(await leave()).not.toContain(LOGO);
		expect(await pictures.status({ path: LOGO, credential })).toBe(404);
	});

	it("is not there for somebody who was given another note", async () => {
		const credential = await pictures.guest({ path: "private/salaries.md" });
		const owner = await open();

		await owner.pictures.insert(address(UNUSED));
		await arrived();

		expect(await pictures.status({ path: UNUSED, credential })).toBe(404);
	});
});

describe("the address of an image that a guest puts into an open note", () => {
	let credential: string;
	const seen = (): Promise<number> =>
		pictures.status({ path: SALARY, credential });

	beforeEach(async () => {
		credential = await pictures.guest();
	});

	/** The address stands in the note, and opens nothing: neither at once nor once it is saved. */
	async function expectClosed(): Promise<void> {
		await arrived();
		expect(await seen()).toBe(404);
		expect(await leave()).toContain(SALARY);
		expect(await seen()).toBe(404);
	}

	it("opens nothing, also when the owner moves it", async () => {
		const owner = await open();
		const guest = await open(credential);
		await guest.pictures.insert(address(SALARY));
		await arrived();
		expect(await seen()).toBe(404);

		owner.type("Our ");
		owner.pictures.drag(address(SALARY));

		await expectClosed();
	});

	it("opens nothing in the block of an image that is open", async () => {
		const guest = await open(credential);

		guest.pictures.readdress({ from: address(LOGO), to: address(SALARY) });

		await expectClosed();
	});

	it("opens nothing when the owner takes it out and undoes that", async () => {
		const owner = await open();
		const guest = await open(credential);
		await guest.pictures.insert(address(SALARY));
		await arrived();

		owner.pictures.cut(address(SALARY));
		owner.pictures.undo();

		await expectClosed();
	});

	it("opens nothing when it had been written into the file before", async () => {
		await pictures.write(trip(LOGO, SALARY), { credential });
		const owner = await open();

		owner.pictures.cut(address(SALARY));
		owner.pictures.undo();
		await arrived();
		expect(await seen()).toBe(404);
		owner.type("Our ");

		await expectClosed();
	});
});

describe("an address that a guest hides in the text, and that shows once the text is saved anew", () => {
	const hiddenIn = new Map(HIDDEN);

	it.each(["a formula in a sentence", "code in a link"])(
		"opens nothing when the owner types next to it: %s",
		async (form) => {
			const words = `the boat. ${hiddenIn.get(form)}`;
			const note = trip(LOGO).replace("the boat.", words);
			const credential = await pictures.guest();
			const visitor = await pictures.visitor();
			const seen = async (): Promise<number[]> => [
				await pictures.status({ path: SALARY, credential }),
				await pictures.status({ path: SALARY, credential: visitor }),
			];
			await pictures.write(note, { credential });
			expect(await seen()).toEqual([404, 404]);

			const owner = await open();
			owner.type("So: ", "night train");
			await arrived();
			expect(await seen()).toEqual([404, 404]);

			// Now the address stands in the note, in a commit of nobody but the owner.
			expect(await leave()).toContain(`](${SALARY})`);
			expect(await seen()).toEqual([404, 404]);
			// The picture that the owner had put in is still there.
			expect(await pictures.status({ path: LOGO, credential })).toBe(200);
		},
	);
});

describe("an image that a guest cuts from an open note", () => {
	it("is open again when they paste it, also when the owner renamed the note meanwhile", async () => {
		const credential = await pictures.guest();
		const guest = await open(credential);
		guest.pictures.cut(address(LOGO));
		expect(await leave()).not.toContain(LOGO);
		expect(await pictures.status({ path: LOGO, credential })).toBe(404);

		await pictures.served.rename(NOTE, MOVED);
		const again = await open(await pictures.guest({ path: MOVED }), MOVED);
		await again.pictures.insert(address(LOGO));
		await arrived();

		expect(await pictures.status({ path: LOGO, credential })).toBe(200);
		expect(await leave(MOVED)).toContain(LOGO);
		expect(await pictures.status({ path: LOGO, credential })).toBe(200);
	});
});

describe("a member who is left with this note only", () => {
	it("has to connect anew, and opens nothing with what they put in then", async () => {
		const subject = "mia";
		const grants = [{ scope: "*", role: "editor" as const }];
		const member = await open(datedTicket({ subject, grants }));
		const at = await pictures.served.head();
		const remaining = [{ scope: NOTE, role: "editor", at }];

		await pictures.served.post({
			path: ROUTES.accessRevocations,
			body: { subject, remaining },
		});
		await member.pictures.insert(address(SALARY));

		expect(await member.closed).toBe(COLLAB_CLOSE.revoked);
		const credential = await pictures.guest({ subject });
		const again = await open(credential);
		await again.pictures.insert(address(SALARY));
		await arrived();
		expect(await pictures.status({ path: SALARY, credential })).toBe(404);
		expect(await leave()).toContain(SALARY);
		expect(await pictures.status({ path: SALARY, credential })).toBe(404);
	});
});
