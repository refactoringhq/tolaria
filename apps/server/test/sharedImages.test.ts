import { request } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ACCESS_MOVED_HEADER,
	type RestoreRequest,
	ROUTES,
} from "../../../packages/protocol/src/index.ts";
import { bearer, TOKEN, VAULT_VIEWER } from "./accessHelpers.ts";
import { datedTicket, TRIP } from "./servedVault.ts";
import {
	type Asked,
	corrected,
	LOGO,
	NOTE,
	PIXELS,
	PRIVATE_NOTE,
	SALARY,
	SharedPictures,
	trip,
	UNUSED,
} from "./sharedPictures.ts";

// TOL-659: people who were given single notes get the images in them, and no other file.

let pictures: SharedPictures;

beforeEach(async () => {
	pictures = await SharedPictures.start();
});

afterEach(() => pictures.stop());

describe("an image in a shared note", () => {
	it("is open to everyone who can open the note, byte for byte", async () => {
		const everyone = [
			await pictures.guest({ role: "viewer" }),
			await pictures.guest({ role: "editor" }),
			await pictures.visitor(),
		];

		for (const credential of everyone) {
			const answer = await pictures.picture({ path: LOGO, credential });
			expect(answer.status).toBe(200);
			expect(answer.headers.get("content-type")).toBe("image/png");
			expect(new Uint8Array(await answer.arrayBuffer())).toEqual(PIXELS);
		}
	});

	it("runs nothing in the browser, whatever is in the file", async () => {
		const drawing = "attachments/drawing.svg";
		await pictures.served.commitWithGit({
			[drawing]: "<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>",
			[NOTE]: trip(LOGO, drawing),
		});

		const credential = await pictures.guest();
		const answer = await pictures.picture({ path: drawing, credential });

		expect(answer.status).toBe(200);
		expect(Object.fromEntries(answer.headers)).toMatchObject({
			"content-type": "image/svg+xml",
			"content-security-policy":
				"sandbox; default-src 'none'; style-src 'unsafe-inline'",
			"x-content-type-options": "nosniff",
			"x-frame-options": "DENY",
			"cache-control": "no-store",
		});
	});

	it("is not sent again to a page that has it", async () => {
		const credential = await pictures.guest();
		const first = await pictures.picture({ path: LOGO, credential });
		const etag = first.headers.get("etag") ?? "";
		await first.arrayBuffer();

		const again = await pictures.served.call({
			path: `/v1/files/${LOGO}`,
			credential,
			headers: { "if-none-match": etag },
		});

		expect(etag).toMatch(/^"[0-9a-f]{40}"$/u);
		expect(again.status).toBe(304);
		expect(await again.text()).toBe("");
	});

	it("goes where the note goes, and the front is told that the note has moved", async () => {
		const credential = await pictures.guest();
		await pictures.served.rename(NOTE, "travel/norway.md");

		const answer = await pictures.picture({ path: LOGO, credential });
		await answer.arrayBuffer();

		expect(answer.status).toBe(200);
		expect(answer.headers.get(ACCESS_MOVED_HEADER)).toBe("1");
	});

	it("is closed while the note is deleted, and open again once it is back", async () => {
		const credential = await pictures.guest();
		const { checkpoint = "" } = await pictures.served.remove(NOTE);
		expect(await pictures.status({ path: LOGO, credential })).toBe(404);

		const body: RestoreRequest = { path: NOTE, checkpoint, ifAbsent: true };
		await pictures.served.post({ path: ROUTES.restore, body });

		expect(await pictures.status({ path: LOGO, credential })).toBe(200);
	});

	it("shows what is in the file now when somebody of the vault replaced it", async () => {
		const credential = await pictures.guest();
		await pictures.write("a new logo", { path: LOGO });

		const answer = await pictures.picture({ path: LOGO, credential });

		expect(await answer.text()).toBe("a new logo");
	});

	it("is open with the tickets of a front that names no commits", async () => {
		const grants = [{ scope: NOTE, role: "viewer" as const }];
		const credential = datedTicket({ grants });

		expect(await pictures.status({ path: LOGO, credential })).toBe(200);
		expect(await pictures.status({ path: SALARY, credential })).toBe(404);
	});

	it("is closed once the note only says how to show it", async () => {
		const guest = await pictures.guest();
		const logo = { path: LOGO, credential: guest };
		expect(await pictures.status(logo)).toBe(200);
		const quoted = trip(LOGO).replace(/(!\[.*\))/u, "```\n$1\n```");
		await pictures.write(quoted);

		expect(await pictures.status(logo)).toBe(404);
		const credential = await pictures.visitor();
		expect(await pictures.status({ path: LOGO, credential })).toBe(404);
	});

	it("comes as before to people with the whole vault", async () => {
		for (const credential of [TOKEN, VAULT_VIEWER()]) {
			const answer = await pictures.picture({ path: SALARY, credential });
			expect(answer.status).toBe(200);
			expect(answer.headers.get("content-type")).toBe(
				"application/octet-stream",
			);
			expect(await answer.text()).toBe("the salaries");
		}
	});
});

/** What the time and the length of the path make different in every answer. */
const OF_EACH = new Set(["date", "content-length"]);

/** An answer with the path it is about left out, to compare what different paths get. */
async function answerTo(asked: Asked): Promise<string> {
	const answer = await pictures.picture(asked);
	const headers = [...answer.headers].filter(([name]) => !OF_EACH.has(name));
	const body = await answer.text();
	const parts = { status: answer.status, headers, body };
	return JSON.stringify(parts).replaceAll(asked.path, "<path>");
}

/** The status for a path that is sent as it is written. */
function statusOfRaw(path: string, credential: string): Promise<number> {
	const { hostname, port } = new URL(pictures.served.origin);
	const options = { hostname, port, path, headers: bearer(credential) };
	return new Promise((resolve, reject) => {
		const asking = request(options, (answer) => {
			answer.resume();
			resolve(answer.statusCode ?? 0);
		});
		asking.on("error", reject);
		asking.end();
	});
}

describe("everything else in the vault", () => {
	it("is closed, and nobody learns whether it exists", async () => {
		const credential = await pictures.guest();
		const missing = "attachments/nothing.png";
		const refused = await answerTo({ path: missing, credential });
		expect(refused).toContain('"status":404');

		for (const path of [SALARY, UNUSED, PRIVATE_NOTE])
			expect(await answerTo({ path, credential })).toBe(refused);
	});

	it("is closed to a guest who names it in the note, with the same answer", async () => {
		const credential = await pictures.guest();
		const missing = "attachments/nothing.png";
		const images = [LOGO, SALARY, UNUSED, missing];
		await pictures.write(trip(...images), { credential });
		const refused = await answerTo({ path: missing, credential });

		for (const path of [SALARY, UNUSED])
			expect(await answerTo({ path, credential })).toBe(refused);
		expect(await pictures.status({ path: LOGO, credential })).toBe(200);
	});

	it.each([
		["a file that is no image", "attachments/plan.pdf"],
		["a page", "attachments/page.html"],
		["a file without a name for its type", "attachments/png"],
		["an image that is no attachment", "private/photo.png"],
		["an image in a folder with a similar name", "attachments-old/photo.png"],
	])(
		"is closed also when the owner's note shows it as an image: %s",
		async (_what, path) => {
			await pictures.served.commitWithGit({ [path]: "secret" });
			await pictures.write(trip(LOGO, path));

			const credential = await pictures.guest();

			expect(await pictures.status({ path, credential })).toBe(404);
		},
	);

	it.each([
		"/v1/files/attachments/%2e%2e/private/photo.png",
		"/v1/files/attachments/../private/photo.png",
		"/v1/files/attachments/..%2fprivate%2fphoto.png",
		"/v1/files/attachments%2f..%2fprivate%2fphoto.png",
		"/v1/files/attachments/..%5cprivate%5cphoto.png",
		"/v1/files/attachments//salary.png",
		"/v1/files/attachments/./salary.png",
		"/v1/files//attachments/salary.png",
		"/v1/files/attachments/salary.png%00.png",
		"/v1/files/attachments/%252e%252e/private/photo.png",
		"/v1/files/attachments/salary.png?path=attachments/logo.png",
		"/v1/files/attachments/salary.png?note=private/salaries.md",
	])("is not reached by a trick in the address: %s", async (path) => {
		await pictures.served.commitWithGit({ "private/photo.png": "secret" });
		const credential = await pictures.guest();

		expect([400, 404]).toContain(await statusOfRaw(path, credential));
	});

	it("is closed to somebody who was given another note", async () => {
		const everyone = [
			await pictures.guest({ path: PRIVATE_NOTE }),
			await pictures.visitor({ path: PRIVATE_NOTE }),
		];

		for (const credential of everyone) {
			expect(await pictures.status({ path: LOGO, credential })).toBe(404);
			expect(await pictures.status({ path: SALARY, credential })).toBe(200);
		}
	});

	it("is closed once the note is taken back", async () => {
		const credential = await pictures.visitor();
		expect(await pictures.status({ path: LOGO, credential })).toBe(200);

		const body = { subject: "link:l_abc123" };
		await pictures.served.post({ path: ROUTES.accessRevocations, body });

		expect(await pictures.status({ path: LOGO, credential })).toBe(401);
	});

	it("can't be changed with a note: an image is only there to be looked at", async () => {
		const credential = await pictures.guest();
		const path = `/v1/files/${LOGO}`;
		const headers = { "if-match": "*" };
		const attempts = [
			{ method: "PUT", headers, body: "another" },
			{ method: "PUT", headers: { "if-none-match": "*" }, body: "another" },
			{ method: "DELETE", headers },
			{ method: "POST", body: "another" },
		];

		for (const attempt of attempts) {
			const answer = await pictures.served.call({
				path,
				credential,
				...attempt,
			});
			await answer.arrayBuffer();
			expect([403, 404, 405, 428]).toContain(answer.status);
		}
		const answer = await pictures.picture({ path: LOGO, credential });
		expect(new Uint8Array(await answer.arrayBuffer())).toEqual(PIXELS);
	});
});

describe("the address of an image that a guest wrote into the note", () => {
	const closed = async (): Promise<void> => {
		const everyone = [
			await pictures.guest(),
			await pictures.guest({ subject: "guest-2", role: "viewer" }),
			await pictures.visitor(),
		];
		for (const credential of everyone)
			expect(await pictures.status({ path: SALARY, credential })).toBe(404);
	};

	it("opens nothing, for nobody, whatever the owner does with the note then", async () => {
		const credential = await pictures.guest();
		const withSalary = trip(LOGO, SALARY);
		await pictures.write(withSalary, { credential });
		await closed();

		await pictures.write(corrected(withSalary));
		await closed();
		await pictures.write(trip(LOGO));
		await pictures.write(withSalary);
		await closed();
	});

	it("opens nothing in place of the address of an image that is open", async () => {
		const credential = await pictures.guest();
		await pictures.write(trip(SALARY), { credential });

		await closed();
	});

	it("does not close the image in another note that the owner put it into", async () => {
		const credential = await pictures.guest();
		await pictures.write(trip(LOGO, SALARY), { credential });
		const path = "plans/costs.md";
		await pictures.served.commitWithGit({
			[path]: `# Costs\n\nWhat the trip costs each of us.\n\n![costs](${SALARY})\n`,
		});

		const both = datedTicket({
			at: await pictures.served.head(),
			grants: [
				{ scope: NOTE, role: "editor" },
				{ scope: path, role: "viewer" },
			],
		});

		expect(await pictures.status({ path: SALARY, credential })).toBe(404);
		expect(await pictures.status({ path: SALARY, credential: both })).toBe(200);
	});
});

describe("a new note or image under an old name", () => {
	it("opens nothing to those who had the deleted note", async () => {
		const credential = await pictures.guest();
		await pictures.served.remove(NOTE);
		await pictures.served.commitWithGit({
			[NOTE]: `# Pay\n\nWhat we pay from now on.\n\n![pay](${SALARY})\n`,
		});

		expect(await pictures.status({ path: SALARY, credential })).toBe(404);
	});

	it("opens only what the new note shows to those who are given it", async () => {
		await pictures.served.remove(NOTE);
		await pictures.served.commitWithGit({
			[NOTE]: `# Pictures\n\nHow to write one:\n\n\`\`\`\n![logo](${LOGO})\n\`\`\`\n`,
		});
		const credential = await pictures.guest();

		expect(await pictures.status({ path: LOGO, credential })).toBe(404);
	});

	it("opens nothing when the image is another one than the owner had put in", async () => {
		const credential = await pictures.guest();
		await pictures.served.remove(LOGO);
		expect(await pictures.status({ path: LOGO, credential })).toBe(404);

		await pictures.served.commitWithGit({ [LOGO]: "a photo of the contract" });

		expect(await pictures.status({ path: LOGO, credential })).toBe(404);
	});

	it("opens nothing when the note had named it before it was there", async () => {
		const path = "attachments/later.png";
		await pictures.write(trip(path));
		await pictures.served.commitWithGit({ [path]: "a photo of the contract" });

		const credential = await pictures.guest();

		expect(await pictures.status({ path, credential })).toBe(404);
	});
});

describe("a note without images", () => {
	it("opens none", async () => {
		await pictures.write(TRIP);
		const credential = await pictures.guest();

		for (const path of [LOGO, SALARY, UNUSED])
			expect(await pictures.status({ path, credential })).toBe(404);
	});
});
