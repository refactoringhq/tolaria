import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	corrected,
	LOGO,
	NOTE,
	SALARY,
	SharedPictures,
	trip,
} from "./sharedPictures.ts";

// TOL-659: a guest writes the address of a picture into the note that was shared with them, and
// then people of the vault rename files, on the desktop or with git and in as many steps as they
// like. The guest never gets the picture, whatever it is called by then.

const PAY = "attachments/pay.png";
const COPY = "plans/trip copy.md";
const CONTENT = "the salaries";
const RENAMED = { [SALARY]: null, [PAY]: CONTENT };

let pictures: SharedPictures;
let guest: string;
let visitor: string;

beforeEach(async () => {
	pictures = await SharedPictures.start();
	guest = await pictures.guest();
	visitor = await pictures.visitor();
	await pictures.write(trip(LOGO, SALARY), { credential: guest });
});

afterEach(() => pictures.stop());

/** Neither of them gets the picture, nor a word of what is in it. */
async function expectClosed(path: string): Promise<void> {
	for (const credential of [guest, visitor]) {
		const response = await pictures.picture({ path, credential });
		expect(response.status).toBe(404);
		expect(await response.text()).not.toContain(CONTENT);
	}
}

describe("a guest's address of a picture that is renamed afterwards", () => {
	it("opens nothing when the note follows in another commit", async () => {
		await pictures.served.commitWithGit(RENAMED);
		await expectClosed(PAY);
		await pictures.served.commitWithGit({ [NOTE]: trip(LOGO, PAY) });
		await expectClosed(PAY);
		await expectClosed(SALARY);
	});

	it("opens nothing when both commits arrive at once", async () => {
		await pictures.served.commitElsewhere(RENAMED);
		await pictures.served.commitWithGit({ [NOTE]: trip(LOGO, PAY) });
		await expectClosed(PAY);
	});

	it("opens nothing when the old picture stays for a while", async () => {
		const note = trip(LOGO, PAY);
		await pictures.served.commitWithGit({ [PAY]: CONTENT, [NOTE]: note });
		await expectClosed(PAY);
		await pictures.served.commitWithGit({ [SALARY]: null });
		await expectClosed(PAY);
	});

	it("opens nothing once the owner has corrected the note in the app", async () => {
		await pictures.served.commitWithGit(RENAMED);
		await pictures.served.commitWithGit({ [NOTE]: trip(LOGO, PAY) });
		await pictures.write(corrected(trip(LOGO, PAY)));
		await expectClosed(PAY);
	});
});

describe("a copy that takes the place of the note, and is shared then", () => {
	it("opens nothing that a guest had written, but the owner's pictures", async () => {
		const active = `---\nstatus: Active\n---\n${trip(LOGO, SALARY)}`;
		await pictures.served.commitWithGit({ [COPY]: active });
		await pictures.served.commitWithGit({ [COPY]: null, [NOTE]: active });

		guest = await pictures.guest();
		visitor = await pictures.visitor();

		await expectClosed(SALARY);
		for (const credential of [guest, visitor])
			expect(await pictures.status({ path: LOGO, credential })).toBe(200);
	});
});
