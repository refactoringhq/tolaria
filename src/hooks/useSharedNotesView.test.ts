import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS_VAULT_SCOPE } from "../../packages/protocol/src/index";
import {
	leaveHostedFront,
	openHostedFront,
} from "../lib/account/account.testUtils";
import {
	isSharedListOpen,
	resetSharedListForTests,
	setSharedListOpen,
} from "../lib/sharing/sharedList";
import { resetSharedNotesReaderForTests } from "../lib/sharing/sharedNotesReader";
import {
	resetVaultAccessForTests,
	type VaultAccessState,
} from "../lib/sharing/vaultAccess";
import { stubMediaQueries } from "../test-utils/mediaQueries";
import { PHONE_LAYOUT_QUERY } from "./usePhoneLayout";
import { useSharedNotesView } from "./useSharedNotesView";

function shared(scope: string): VaultAccessState {
	return {
		kind: "shared",
		access: { subject: "u_iris", grants: [{ scope, role: "editor" }] },
	};
}

function viewAt(path: string, access: VaultAccessState) {
	openHostedFront(path);
	resetVaultAccessForTests(access);
	return renderHook(() => useSharedNotesView());
}

describe("useSharedNotesView", () => {
	beforeEach(() => {
		vi.stubEnv("VITE_TOLARIA_WEB_BUILD", "true");
		stubMediaQueries({ [PHONE_LAYOUT_QUERY]: false });
	});

	afterEach(() => {
		leaveHostedFront();
		vi.unstubAllEnvs();
		sessionStorage.clear();
		resetSharedListForTests();
		resetVaultAccessForTests();
		resetSharedNotesReaderForTests();
	});

	it("leaves a whole vault to its own view mode", () => {
		const { result } = viewAt("/vaults/v_1/", shared(ACCESS_VAULT_SCOPE));
		expect(result.current).toBeNull();
	});

	it("shows a guest the note alone until they open the list", () => {
		const { result } = viewAt("/vaults/v_1/", shared("a.md"));
		expect(result.current).toMatchObject({
			noteListVisible: false,
			sidebarVisible: false,
			viewMode: "editor-only",
		});

		act(() => result.current?.setViewMode("editor-list"));
		expect(result.current).toMatchObject({
			noteListVisible: true,
			sidebarVisible: false,
			viewMode: "editor-list",
		});
		act(() => result.current?.setViewMode("editor-only"));
		expect(result.current?.noteListVisible).toBe(false);
	});

	it("opens the list for the shortcut that shows everything, never a sidebar", () => {
		const { result } = viewAt("/vaults/v_1/", shared("a.md"));
		act(() => result.current?.setViewMode("all"));
		expect(result.current).toMatchObject({
			noteListVisible: true,
			sidebarVisible: false,
		});
	});

	it("keeps the list open on the way to another page of the tab", () => {
		viewAt("/vaults/v_1/", shared("a.md")).unmount();
		setSharedListOpen(true);
		resetSharedListForTests();
		resetSharedNotesReaderForTests();

		const { result } = viewAt("/vaults/v_2/", shared("b.md"));
		expect(result.current?.noteListVisible).toBe(true);
	});

	it("always has the list on a phone, a step back from the note", () => {
		stubMediaQueries({ [PHONE_LAYOUT_QUERY]: true });
		const { result } = viewAt("/vaults/v_1/", shared("a.md"));
		expect(result.current?.noteListVisible).toBe(true);
		expect(isSharedListOpen()).toBe(false);
	});

	it("never has a list for the visitor of a public link", () => {
		stubMediaQueries({ [PHONE_LAYOUT_QUERY]: true });
		setSharedListOpen(true);
		const { result } = viewAt("/links/l_1.sig/", shared("a.md"));
		expect(result.current?.noteListVisible).toBe(false);
		act(() => result.current?.setViewMode("all"));
		expect(result.current?.noteListVisible).toBe(false);
	});
});
