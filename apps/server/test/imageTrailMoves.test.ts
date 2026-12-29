import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrailTooLong } from "../src/images/imageTrail.ts";
import { NoteImages } from "../src/images/noteImages.ts";
import { vaultPath } from "../src/paths.ts";
import type { GitVault } from "./gitVault.ts";
import {
	GUEST,
	ImageHistory,
	LOGO,
	OWNER,
	PAY,
	RENAMED,
	recipe,
	SALARY,
	showing,
	trip,
	typo,
} from "./imageHistory.ts";

// TOL-659, continued: who put an image into a note when notes and pictures get other names, when
// earlier versions come back, and when two histories come together.

let images: ImageHistory;
let there: GitVault;

beforeEach(async () => {
	images = await ImageHistory.open();
	there = images.there;
});

afterEach(() => {
	vi.restoreAllMocks();
	return there.close();
});

describe("an image that gets another name on the desktop", () => {
	it("is still a guest's address, in every note of the commit", async () => {
		await images.withGuestsAddress();
		await there.withGit({ ...RENAMED, "trip.md": trip(PAY) });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("is still a guest's address when the note keeps the old name in another place", async () => {
		await there.save({ "trip.md": trip() }, OWNER);
		const hidden = "\nSee `attachments/salary.png`.\n";
		await there.save({ "trip.md": trip(SALARY) + hidden }, GUEST);
		await there.withGit({ ...RENAMED, "trip.md": trip(PAY) + hidden });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("is still a guest's address when the note is renamed and changed with it", async () => {
		await images.withGuestsAddress();
		const files = { "trip.md": null, "north.md": typo(trip(PAY)) };
		await there.withGit({ ...RENAMED, ...files });
		expect(await images.standing(PAY, "north.md")).toBe("closed");
	});

	it("is still a guest's address when another note gets it and theirs is deleted", async () => {
		await images.withGuestsAddress();
		const files = { "trip.md": null, "bread.md": recipe(PAY) };
		await there.withGit({ ...RENAMED, ...files });
		expect(await images.standing(PAY, "bread.md")).toBe("closed");
	});

	it("is still a guest's address when two notes are swapped with it", async () => {
		await images.withGuestsAddress();
		const files = { "trip.md": recipe(), "bread.md": typo(trip(PAY)) };
		await there.withGit({ ...RENAMED, ...files });
		expect(await images.standing(PAY, "bread.md")).toBe("closed");
	});

	it("is still the owner's in the notes where they put it", async () => {
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		await there.save({ "bread.md": recipe(SALARY), "list.md": "# List" });
		await there.save({ "list.md": showing(SALARY) }, GUEST);
		await there.withGit({
			...RENAMED,
			"trip.md": trip(PAY),
			"bread.md": recipe(PAY),
			"list.md": showing(PAY),
		});
		expect(await images.standing(PAY)).toBe("open");
		expect(await images.standing(PAY, "bread.md")).toBe("open");
		expect(await images.standing(PAY, "list.md")).toBe("closed");
	});

	it("is another image when its file had been replaced by a new one", async () => {
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		await there.withGit({ [SALARY]: null });
		await there.withGit({ [SALARY]: "the salaries of the new year" });
		await there.withGit({ ...RENAMED, "trip.md": trip(PAY) });
		expect(await images.standing(PAY)).toBe("closed");
	});
});

describe("what this server does to a note by itself", () => {
	const PLAN = "attachments/plan.png";

	it("brings in no picture when it renames one that a guest named", async () => {
		await there.save({ [PAY]: "the salaries", "trip.md": trip() }, OWNER);
		await there.save({ "trip.md": `${trip()}\n![[pay.png]]\n` }, GUEST);
		const names = [vaultPath(PAY), vaultPath(PLAN)] as const;
		await there.vault.rename(...names, { rewriteLinks: true });
		const { bytes } = await there.vault.read(vaultPath("trip.md"));
		expect(bytes.toString()).toContain(`![[${PLAN}]]`);
		await there.withGit({ "trip.md": trip(PLAN) });
		expect(await images.standing(PLAN)).toBe("closed");
	});

	it("opens nothing in a note that came from where nobody knows", async () => {
		const renamed = "Rename plans/trip.md to trip.md";
		await images.claimed(renamed, { "trip.md": trip(LOGO) });
		expect(await images.standing(LOGO)).toBe("closed");
		expect(await images.standing(SALARY)).toBe("closed");
	});
});

describe("an owner who restores an earlier version", () => {
	it("gets no picture back whose address a guest wrote since", async () => {
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		const checkpoint = await there.head();
		await there.save({ "trip.md": trip() }, OWNER);
		await there.save({ "trip.md": typo(trip(SALARY)) }, GUEST);
		await images.restore({ checkpoint });
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("gets no picture from a version with another text than it says", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		const restored = `Restore trip.md from ${(await there.head()).slice(0, 12)}`;
		await there.save({ "trip.md": trip() }, OWNER);
		await images.claimed(restored, { "trip.md": typo(trip(LOGO)) });
		expect(await images.standing(LOGO)).toBe("closed");
	});
});

describe("a guest who restores an earlier version", () => {
	it("brings back no image that somebody of the vault took out", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		const checkpoint = await there.head();
		await there.save({ "trip.md": trip() }, OWNER);
		await images.restore({ checkpoint, writers: GUEST });
		expect(await images.standing(LOGO)).toBe("closed");
	});

	it("keeps the images that the note has", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		const checkpoint = await there.head();
		await there.save({ "trip.md": typo(trip(LOGO)) }, OWNER);
		await images.restore({ checkpoint, writers: GUEST });
		expect(await images.standing(LOGO)).toBe("open");
	});
});

describe("two histories that come together", () => {
	/** The desktop changes the note while a guest writes the address of the salaries into it. */
	async function apart(
		onTheDesktop: string,
		byTheGuest = trip(SALARY),
	): Promise<void> {
		await there.save({ "trip.md": trip() }, OWNER);
		await there.pullThere();
		await there.commitThere({ "trip.md": onTheDesktop });
		await there.save({ "trip.md": byTheGuest }, GUEST);
	}

	it("keep a guest's address when the desktop merges them", async () => {
		await apart(typo(trip()));
		await there.pullThere();
		await there.pushThere();
		await there.vault.syncNow();
		const { bytes } = await there.vault.read(vaultPath("trip.md"));
		expect(bytes.toString()).toBe(typo(trip(SALARY)));
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("keep a guest's address in mind when the merge threw their text away", async () => {
		await apart(typo(trip()));
		const { desktop } = there.fixture;
		await desktop.run(["fetch", "-q", "hub"]);
		await desktop.run(["merge", "-q", "-s", "ours", "hub/main"]);
		await there.pushThere();
		await there.vault.syncNow();
		await there.withGit({ "trip.md": trip(SALARY) });
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("keep a guest's address closed when the picture gets another name in the merge", async () => {
		// The merged text resembles the desktop's more than what the guest made of the note.
		await apart(typo(trip()), `${recipe()}\n${trip(SALARY)}`);
		const { desktop } = there.fixture;
		await desktop.run(["fetch", "-q", "hub"]);
		await desktop.run(["merge", "-q", "--no-commit", "hub/main"]);
		await there.commitThere({ ...RENAMED, "trip.md": typo(trip(PAY)) });
		await there.pushThere();
		await there.vault.syncNow();
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("close an address that both wrote", async () => {
		await apart(trip(SALARY));
		await there.pullThere();
		await there.pushThere();
		await there.vault.syncNow();
		expect(await images.standing(SALARY)).toBe("closed");
	});
});

describe("saves of this server that cross a change from elsewhere", () => {
	it("keep the owner's image in both versions", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		const versions = [typo(trip(LOGO)), trip(LOGO).replace("night", "day")];
		const copy = await images.crossing([versions[0], versions[1]], GUEST);
		expect(await images.standing(LOGO)).toBe("open");
		expect(await images.standing(LOGO, copy)).toBe("open");
	});

	it("keep a guest's address closed in the version that has it", async () => {
		await there.save({ "trip.md": trip() }, OWNER);
		const copy = await images.crossing([trip(SALARY), typo(trip())], GUEST);
		expect(await images.standing(SALARY)).toBe("closed");
		await there.save({ [copy]: trip(SALARY) }, GUEST);
		expect(await images.standing(SALARY, copy)).toBe("closed");
	});

	it("keep an older address of a guest closed in both versions", async () => {
		await images.withGuestsAddress();
		const elsewhere = trip(SALARY).replace("night", "day");
		const copy = await images.crossing([typo(trip(SALARY)), elsewhere], OWNER);
		expect(await images.standing(SALARY)).toBe("closed");
		expect(await images.standing(SALARY, copy)).toBe("closed");
	});

	it("leave an address alone that the owner wrote in a form without a picture", async () => {
		await there.save({ "trip.md": trip() }, OWNER);
		const linked = `${trip()}\n![[attachments/logo.png]]\n`;
		await images.crossing([linked, typo(trip())], OWNER);
		await there.withGit({ "trip.md": trip(LOGO) });
		expect(await images.standing(LOGO)).toBe("open");
	});
});

describe("a question about an image", () => {
	it("is answered in several goes when it leads through very many notes", async () => {
		await there.save({ "1.md": trip(LOGO) }, OWNER);
		await there.rename({ "1.md": "2.md", "2.md": "3.md", "3.md": "4.md" });
		const note = { path: "4.md", commit: await there.head() };
		const trail = images.newTrail(2);
		await expect(trail.standings(note, [LOGO])).rejects.toThrow(TrailTooLong);
		const found = await trail.standings(note, [LOGO]);
		expect(found.get(LOGO)?.kind).toBe("open");
	});

	it("doesn't wait for one about another note", async () => {
		await there.save(
			{ "trip.md": trip(LOGO), "bread.md": recipe(LOGO) },
			OWNER,
		);
		const commit = await there.head();
		const trail = images.newTrail();
		const named = vi.spyOn(NoteImages.prototype, "named");
		named.mockImplementationOnce(() => new Promise(() => {}));
		void trail.standings({ path: "trip.md", commit }, [LOGO]);
		await vi.waitFor(() => expect(named).toHaveBeenCalled(), 20_000);
		const found = await trail.standings({ path: "bread.md", commit }, [LOGO]);
		expect(found.get(LOGO)?.kind).toBe("open");
	});

	it("is answered also when the one before it failed", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		const note = { path: "trip.md", commit: await there.head() };
		const trail = images.newTrail();
		const failing = vi.spyOn(NoteImages.prototype, "named");
		failing.mockRejectedValueOnce(new Error("no memory"));
		const [failed, answered] = [
			trail.standings(note, [LOGO]),
			trail.standings(note, [LOGO]),
		];
		await expect(failed).rejects.toThrow("no memory");
		expect((await answered).get(LOGO)?.kind).toBe("open");
	});

	it("reads the versions once when many ask at the same time", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		const note = { path: "trip.md", commit: await there.head() };
		const trail = images.newTrail();
		const reading = vi.spyOn(NoteImages.prototype, "named");
		await Promise.all([1, 2, 3].map(() => trail.standings(note, [LOGO])));
		expect(reading).toHaveBeenCalledTimes(1);
	});
});
