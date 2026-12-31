import { renderHook } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ENDED,
	leaveHostedFront,
	NORA,
	openHostedFront,
} from "../lib/account/account.testUtils";
import { resetAccountForTests } from "../lib/account/accountStore";
import { resetVaultAccessForTests } from "../lib/sharing/vaultAccess";
import type { AppWorkspacePanes } from "./AppWorkspacePanes";
import { useAllowedChanges } from "./allowedChanges";

type Panes = Pick<
	ComponentProps<typeof AppWorkspacePanes>,
	"sidebar" | "list" | "editor" | "noteActions"
>;

const OPEN_NOTE = "/vault/plan.md";

/** Panes with one callback of every kind; the rest of their props doesn't matter here. */
function panes(activeTabPath = OPEN_NOTE): Panes {
	return {
		sidebar: {
			onSelect: vi.fn(),
			onSelectFavorite: vi.fn(),
			onDeleteType: vi.fn(),
			onReorderFavorites: vi.fn(),
		},
		list: {
			notes: {
				onReplaceActiveTab: vi.fn(),
				onCreateNote: vi.fn(),
				onBulkArchive: vi.fn(),
			},
		},
		editor: {
			activeTabPath,
			onToggleNoteWidth: vi.fn(),
			onUpdateFrontmatter: vi.fn(),
			onCreateAndOpenNote: vi.fn(),
		},
		noteActions: {
			actions: {
				onEnterNeighborhood: vi.fn(),
				onArchiveNote: vi.fn(),
				onDeleteNote: vi.fn(),
			},
		},
	} as unknown as Panes;
}

function allowed(given: Panes) {
	const { result } = renderHook(() => useAllowedChanges(given));
	const { sidebar, list, editor, noteActions } = result.current;
	return {
		same: result.current === given,
		offers: [sidebar, list.notes, editor, noteActions.actions].flatMap(
			(props) => Object.keys(props).filter((name) => /^on/.test(name)),
		),
	};
}

const LOOKING = [
	"onSelect",
	"onSelectFavorite",
	"onReplaceActiveTab",
	"onToggleNoteWidth",
	"onEnterNeighborhood",
];

describe("useAllowedChanges", () => {
	beforeEach(() => openHostedFront());

	afterEach(() => {
		resetVaultAccessForTests();
		resetAccountForTests();
		leaveHostedFront();
	});

	it("leaves everything as it is on the desktop", () => {
		leaveHostedFront();

		expect(allowed(panes()).same).toBe(true);
	});

	it("leaves everything as it is in a vault somebody pays for", () => {
		resetAccountForTests({ status: "ready", account: NORA });

		expect(allowed(panes()).same).toBe(true);
	});

	it("offers only what looks at the notes once the subscription has ended", () => {
		resetAccountForTests({ status: "ready", account: ENDED });

		expect(allowed(panes()).offers).toEqual(LOOKING);
	});

	it("lets somebody with one note to edit change that note and nothing around it", () => {
		openHostedFront("/vaults/v_9/");
		resetVaultAccessForTests({
			kind: "shared",
			access: {
				subject: "u_iris",
				grants: [
					{ scope: "*", role: "viewer" },
					{ scope: "plan.md", role: "editor" },
				],
			},
		});

		expect(allowed(panes("plan.md")).offers).toEqual([
			"onSelect",
			"onSelectFavorite",
			"onReplaceActiveTab",
			"onToggleNoteWidth",
			"onUpdateFrontmatter",
			"onEnterNeighborhood",
			"onArchiveNote",
		]);
		expect(allowed(panes("other.md")).offers).toEqual(LOOKING);
	});
});
