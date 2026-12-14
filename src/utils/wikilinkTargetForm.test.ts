import { describe, expect, it } from "vitest";
import type { VaultEntry } from "../types";
import { wikilinkTargetInOriginalForm } from "./wikilinkTargetForm";

function makeEntry(stem: string, title: string): VaultEntry {
	return {
		path: `/vault/${stem}.md`,
		filename: `${stem}.md`,
		title,
		isA: null,
		aliases: [],
		belongsTo: [],
		relatedTo: [],
		status: null,
		archived: false,
		modifiedAt: null,
		createdAt: null,
		fileSize: 100,
		snippet: "",
		wordCount: 0,
		relationships: {},
		icon: null,
		color: null,
		order: null,
		template: null,
		sort: null,
		outgoingLinks: [],
	} as VaultEntry;
}

const entries = [
	makeEntry("project-plan", "Project Plan"),
	makeEntry("meeting-notes", "Meeting Notes"),
	makeEntry("weekly", "Weekly"),
	makeEntry("weekly-copy", "Weekly"),
];

describe("wikilinkTargetInOriginalForm", () => {
	it("writes the picked note by title when the edited link used a title", () => {
		expect(
			wikilinkTargetInOriginalForm({
				entries,
				originalTarget: "Project Plan",
				pickedTarget: "meeting-notes",
			}),
		).toBe("Meeting Notes");
	});

	it("keeps a picked heading after the title", () => {
		expect(
			wikilinkTargetInOriginalForm({
				entries,
				originalTarget: "Project Plan#Goals",
				pickedTarget: "meeting-notes#Agenda",
			}),
		).toBe("Meeting Notes#Agenda");
	});

	it("keeps the picked file stem when the edited link used a file stem", () => {
		expect(
			wikilinkTargetInOriginalForm({
				entries,
				originalTarget: "project-plan",
				pickedTarget: "meeting-notes",
			}),
		).toBe("meeting-notes");
	});

	it("keeps the picked file stem when the title would open another note", () => {
		expect(
			wikilinkTargetInOriginalForm({
				entries,
				originalTarget: "Project Plan",
				pickedTarget: "weekly-copy",
			}),
		).toBe("weekly-copy");
	});

	it("keeps the picked target when the edited link was broken", () => {
		expect(
			wikilinkTargetInOriginalForm({
				entries,
				originalTarget: "Missing Note",
				pickedTarget: "meeting-notes",
			}),
		).toBe("meeting-notes");
	});

	it("keeps the edited link's label after a title", () => {
		expect(
			wikilinkTargetInOriginalForm({
				entries,
				originalTarget: "Project Plan|the plan",
				pickedTarget: "meeting-notes",
			}),
		).toBe("Meeting Notes|the plan");
	});

	it("keeps the edited link's label after a file stem", () => {
		expect(
			wikilinkTargetInOriginalForm({
				entries,
				originalTarget: "project-plan|the plan",
				pickedTarget: "meeting-notes#Agenda",
			}),
		).toBe("meeting-notes#Agenda|the plan");
	});
});
