import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Access } from "../src/access.ts";
import { SharedImages } from "../src/images/sharedImages.ts";
import { vaultPath } from "../src/paths.ts";
import type { GitVault } from "./gitVault.ts";
import { text } from "./helpers.ts";
import {
	ImageHistory,
	LOGO,
	OWNER,
	SALARY,
	showing,
	trip,
} from "./imageHistory.ts";

// TOL-659: between the decision that an image is open and the reading of its file anything may
// happen to it. Nobody gets a file that wasn't decided on.

const IMAGE = vaultPath(LOGO);
const ANY = { kind: "any" } as const;

let there: GitVault;

beforeEach(async () => {
	({ there } = await ImageHistory.open());
	await there.save({ "trip.md": trip(LOGO) }, OWNER);
});

afterEach(() => there.close());

const guest = (path = "trip.md"): Access =>
	new Access("guest-1", [{ scope: path, role: "viewer" }], 0);

function sharedImages(maxNotes?: number): SharedImages {
	const { vault } = there;
	return vault.readBy(
		(repo) =>
			new SharedImages({ vault, repo, maxNotes, liveIn: async () => null }),
	);
}

/** What a guest gets for the image while the vault does something right after each decision. */
async function whatTheyGet(
	doing: readonly (() => unknown)[],
): Promise<string | null> {
	const left = [...doing];
	const file = await sharedImages().read(IMAGE, async () => {
		// The vault is busy with the question now, so this waits until the decision is made.
		left.shift()?.();
		return guest();
	});
	return file?.bytes.toString() ?? null;
}

const replace = (content: string) => () =>
	void there.vault.write(IMAGE, text(content), ANY);

describe("an image that changes right after it was decided on", () => {
	it("is what the owner made of it", async () => {
		expect(await whatTheyGet([])).toBe("the logo");
		expect(await whatTheyGet([replace("a new logo")])).toBe("a new logo");
	});

	it("is not given to anybody while it keeps changing", async () => {
		const changes = [replace("a new logo"), replace("an even newer one")];
		expect(await whatTheyGet(changes)).toBeNull();
	});

	it("is another image once it was deleted and put there again", async () => {
		const { etag } = await there.vault.read(IMAGE);
		const deleteAndPutAnother = (): void => {
			void there.vault.remove(IMAGE, etag);
			replace("something private")();
		};
		expect(await whatTheyGet([deleteAndPutAnother])).toBeNull();
		expect((await there.vault.read(IMAGE)).bytes.toString()).toBe(
			"something private",
		);
	});

	it("is gone when it was deleted", async () => {
		const { etag } = await there.vault.read(IMAGE);
		const change = () => void there.vault.remove(IMAGE, etag);
		expect(await whatTheyGet([change])).toBeNull();
	});
});

describe("a note with a history that is too long for one question", () => {
	it("opens its images as soon as the questions got through it", async () => {
		await there.rename({ "trip.md": "2.md", "2.md": "3.md", "3.md": "4.md" });
		const images = sharedImages(2);
		const now = async (): Promise<Access> => guest("4.md");
		expect(await images.read(IMAGE, now)).toBeNull();
		expect((await images.read(IMAGE, now))?.bytes.toString()).toBe("the logo");
	});

	it("doesn’t keep another note from opening them", async () => {
		await there.save({ "9.md": showing(LOGO, SALARY) }, OWNER);
		await there.rename({ "trip.md": "2.md", "2.md": "3.md", "3.md": "4.md" });
		const grants = ["4.md", "9.md"].map((scope) => ({
			scope,
			role: "viewer" as const,
		}));
		const now = async (): Promise<Access> => new Access("guest-1", grants, 0);
		expect(await sharedImages(2).read(IMAGE, now)).not.toBeNull();
	});
});
