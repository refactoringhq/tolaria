import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type {
	CollabProvider,
	CollabStatus,
} from "../../../packages/collab-client/src/collabProvider";
import type { RemoteBindings } from "../../../packages/collab-client/src/remoteVaultBackend";
import { DOC_META, DOC_META_MAP } from "../../../packages/protocol/src/index";
import {
	ENDED,
	leaveHostedFront,
	NORA,
	openHostedFront,
} from "../../lib/account/account.testUtils";
import { resetAccountForTests } from "../../lib/account/accountStore";
import { publishActiveCollabDocument } from "../../lib/activeCollabDocument";
import { memoryOfflineEditStorage } from "../../lib/offline/offlineEditStorage.testUtils";
import {
	keepOfflineEdit,
	resetOfflineEditsForTests,
} from "../../lib/offline/offlineEdits";
import type { VaultCollabDoc } from "../../lib/vaultBackend/types";
import {
	PhoneSyncStatus,
	SidebarPill,
	SyncAnnouncement,
	WindowSyncPill,
} from "./WebSyncPills";

type RemoteWindow = {
	TOLARIA_REMOTE_URL?: string;
	TOLARIA_REMOTE_TOKEN?: string;
};

let withdraw: (() => void) | null = null;

function publishDocument(status: CollabStatus) {
	const doc = new Y.Doc();
	const provider = {
		status,
		onStatus: (listener: (next: CollabStatus) => void) => {
			listener(status);
			return () => {};
		},
	} as unknown as CollabProvider;
	withdraw = publishActiveCollabDocument({
		doc,
		provider,
	} as VaultCollabDoc<RemoteBindings>);
	return doc;
}

function renderSidebar({ isOffline = false, isReloading = false } = {}) {
	render(
		<SidebarPill isOffline={isOffline} isReloading={isReloading} locale="en" />,
	);
}

/** The pill that has come up in the sidebar. */
function problemPill(inputs = {}) {
	renderSidebar(inputs);
	return screen.getByTestId("status-sync-pill");
}

function explain(pill: HTMLElement) {
	fireEvent.click(pill);
	return screen.getByTestId("sync-description");
}

afterEach(() => {
	withdraw?.();
	withdraw = null;
});

describe("what the sidebar says about syncing", () => {
	it("is nothing while the cloud does it by itself", () => {
		renderSidebar({ isReloading: true });
		expect(screen.queryByTestId("status-sync-pill")).toBeNull();
	});

	it.each<CollabStatus>(["connecting", "syncing", "synced"])(
		"is nothing while the note's document is %s",
		(status) => {
			publishDocument(status);
			renderSidebar();
			expect(screen.queryByTestId("status-sync-pill")).toBeNull();
		},
	);

	it("is that the server is unreachable", () => {
		publishDocument("offline");
		const pill = problemPill();
		expect(pill).toHaveAttribute("data-sync", "offline");
		expect(pill).toHaveAccessibleName("Sync: Offline");
		expect(pill).toHaveTextContent("Offline");
	});

	it("is that edits are kept on this device without a network (TOL-422)", () => {
		const pill = problemPill({ isOffline: true });
		expect(pill).toHaveAttribute("data-sync", "offline");
		expect(explain(pill)).toHaveTextContent(
			"No internet connection. Your changes are saved on this device and sent when you reconnect.",
		);
	});

	it("is the conflict copy the server kept", () => {
		const doc = publishDocument("synced");
		renderSidebar();
		act(() =>
			doc.getMap<string>(DOC_META_MAP).set(DOC_META.conflictCopy, "idea 2.md"),
		);
		const pill = screen.getByTestId("status-sync-pill");
		expect(pill).toHaveAttribute("data-sync", "conflict");
		expect(pill).toHaveTextContent("Conflict");
		expect(explain(pill)).toHaveTextContent("idea 2.md");
	});
});

describe("what the sidebar says once the session has ended (TOL-639)", () => {
	beforeEach(() => {
		resetOfflineEditsForTests(memoryOfflineEditStorage());
		openHostedFront();
		resetAccountForTests({ status: "logged_out", account: NORA });
	});

	afterEach(() => {
		resetAccountForTests();
		leaveHostedFront();
	});

	it("is how many changes wait on this device, not that the server is away", async () => {
		publishDocument("offline");
		renderSidebar();
		expect(screen.queryByTestId("status-sync-pill")).toBeNull();
		await act(() =>
			keepOfflineEdit({ path: "a.md", content: "one", baseRevision: "1" }),
		);
		const pill = screen.getByTestId("status-sync-pill");
		expect(pill).toHaveAccessibleName("Sync: 1 unsent");
		await act(() =>
			keepOfflineEdit({ path: "b.md", content: "two", baseRevision: "1" }),
		);
		expect(pill).toHaveTextContent("2 unsent");
		expect(explain(pill)).toHaveTextContent(
			"Saved on this device until you log in.",
		);
	});
});

describe("what screen readers hear about syncing", () => {
	it("comes from one region that is there before there is anything to say", () => {
		const announce = (isOffline: boolean) => (
			<SyncAnnouncement isOffline={isOffline} isReloading={false} locale="en" />
		);
		const { rerender } = render(announce(false));
		const region = screen.getByRole("status");
		expect(region).toBeEmptyDOMElement();
		expect(region).toHaveAttribute("data-sync", "synced");

		rerender(announce(true));

		expect(screen.getByRole("status")).toBe(region);
		expect(region).toHaveTextContent("Offline");
		expect(region).toHaveAttribute("data-sync", "offline");
	});

	it("is not said twice by the pill", () => {
		renderSidebar({ isOffline: true });
		expect(screen.queryByRole("status")).toBeNull();
	});
});

describe("the sync pill of a window without a sidebar", () => {
	it("stays away while there is nothing to say", () => {
		render(<WindowSyncPill isOffline={false} isReloading locale="en" />);
		expect(screen.queryByTestId("status-sync-pill")).toBeNull();
	});

	it("comes up when the browser is offline", () => {
		render(<WindowSyncPill isOffline isReloading={false} locale="en" />);
		expect(screen.getByTestId("status-sync-pill")).toHaveAttribute(
			"data-sync",
			"offline",
		);
	});
});

describe("what the pill says once the subscription has ended (TOL-640)", () => {
	beforeEach(() => {
		openHostedFront();
		resetAccountForTests({ status: "ready", account: ENDED });
	});

	afterEach(() => {
		resetAccountForTests();
		leaveHostedFront();
	});

	it("is that the vault can only be read", () => {
		renderSidebar();
		const pill = screen.getByTestId("read-only-pill");
		expect(pill).toHaveTextContent("Read-only");
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("is a problem with the changes first", () => {
		renderSidebar({ isOffline: true });
		expect(screen.getByTestId("status-sync-pill")).toHaveTextContent("Offline");
		expect(screen.queryByTestId("read-only-pill")).toBeNull();
	});

	it("is in a phone's top bar, too", () => {
		render(<PhoneSyncStatus locale="en" />);
		expect(screen.getByTestId("read-only-pill")).toBeVisible();
	});
});

describe("what a phone's top bar says about syncing", () => {
	const remote = window as RemoteWindow;

	beforeEach(() => {
		remote.TOLARIA_REMOTE_URL = "https://vault.test";
		remote.TOLARIA_REMOTE_TOKEN = "token";
	});

	afterEach(() => {
		delete remote.TOLARIA_REMOTE_URL;
		delete remote.TOLARIA_REMOTE_TOKEN;
		vi.restoreAllMocks();
	});

	it("is only a problem", () => {
		vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
		const { rerender } = render(<PhoneSyncStatus locale="en" />);
		expect(screen.queryByTestId("phone-sync-status")).toBeNull();

		act(() => {
			publishDocument("offline");
		});
		rerender(<PhoneSyncStatus locale="en" />);
		expect(screen.getByTestId("phone-sync-status")).toHaveTextContent(
			"Offline",
		);
	});

	it("is nothing without a server, as on the native apps", () => {
		delete remote.TOLARIA_REMOTE_URL;
		publishDocument("offline");
		render(<PhoneSyncStatus locale="en" />);
		expect(screen.queryByTestId("phone-sync-status")).toBeNull();
	});
});
