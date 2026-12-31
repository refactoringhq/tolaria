import { expect } from "vitest";
import type { CommitWriters } from "../src/commitWriters.ts";
import {
	createHarness,
	type Harness,
	type Participant,
	settle,
	type TestClient,
} from "./collabHelpers.ts";
import { Pictures } from "./pictures.ts";

/** Pages of several people that have the same note open, and what the server makes of them. */

/** Ana was given the note. */
export const ANA: CommitWriters = [
	{ access: "note", author: { name: "Ana", email: "ana@example.com" } },
];
/** Ben has the whole vault. */
export const BEN: CommitWriters = [
	{ access: "vault", author: { name: "Ben", email: "ben@example.com" } },
];
export const LOGO = "./attachments/logo.png";
export const SALARY = "./attachments/salary.png";
export const UPDATE = "Update projects/alpha.md";

export const lines = (...parts: string[]): string => parts.join("\n");

/** The commit of what the owner and Ana wrote. */
export const BY_BOTH = lines(
	UPDATE,
	"",
	"Co-authored-by: Ana <ana@example.com>",
	"Tolaria-Access: vault, note",
);

/** Somebody's page with the note open. */
export interface Page extends TestClient {
	pictures: Pictures;
}

export class OpenPages {
	readonly harness: Harness;

	private constructor(harness: Harness) {
		this.harness = harness;
	}

	static async start(): Promise<OpenPages> {
		return new OpenPages(await createHarness());
	}

	stop(): Promise<void> {
		return this.harness.cleanup();
	}

	/** A page of the owner, unless it is said whose. */
	async open(participant: Participant = {}): Promise<Page> {
		const client = await this.harness.join(participant);
		return { ...client, pictures: new Pictures(client.doc) };
	}

	openAsGuest(participant: Participant = {}): Promise<Page> {
		return this.open({ writers: ANA, ...participant });
	}

	/** The images that count as put in by somebody with the whole vault, and are in no commit. */
	async brought(): Promise<string[]> {
		await settle();
		return [...(await this.harness.session()).images().brought];
	}

	async shown(): Promise<string[]> {
		await settle();
		return [...(await this.harness.session()).images().shown].sort();
	}

	/** Saves the note. Answers what the commit says. */
	async save(): Promise<string> {
		await settle();
		const outcome = await (await this.harness.session()).flush();
		expect(outcome).toBe("written");
		return this.lastCommit();
	}

	async lastCommit(): Promise<string> {
		const { desktop } = this.harness.fixture;
		await desktop.run(["pull", "-q", "--ff-only"]);
		return (await desktop.run(["log", "-1", "--format=%B"])).stdout.trim();
	}
}
