import type { PhoneWorkspaceState } from "./phoneWorkspaceTransitions";

export type PhoneBackStep =
	| "closeModal"
	| "showEditor"
	| "previousNote"
	| "showList"
	| "exit";

export type PhoneBackContext = {
	modalOpen: boolean;
	phoneState: PhoneWorkspaceState;
	wikilinkHistoryLength: number;
};

const panelBackSteps = {
	properties: "showEditor",
	editor: "showList",
	sidebar: "showList",
	list: "exit",
} satisfies Record<PhoneWorkspaceState, PhoneBackStep>;

// Android Back moves up one level: sheet, properties, wikilink history, editor, sidebar, then exit from the list.
export function phoneBackStep({
	modalOpen,
	phoneState,
	wikilinkHistoryLength,
}: PhoneBackContext): PhoneBackStep {
	if (modalOpen) return "closeModal";
	if (phoneState === "editor" && wikilinkHistoryLength > 0)
		return "previousNote";
	return panelBackSteps[phoneState];
}
