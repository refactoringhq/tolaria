import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type {
	CollabProvider,
	CollabStatus,
} from "../../../packages/collab-client/src/collabProvider";
import type { RemoteBindings } from "../../../packages/collab-client/src/remoteVaultBackend";
import { DOC_META, DOC_META_MAP } from "../../../packages/protocol/src/index";
import { publishActiveCollabDocument } from "../../lib/activeCollabDocument";
import type { VaultCollabDoc } from "../../lib/vaultBackend/types";
import {
	PhoneSyncStatus,
	SidebarSyncPill,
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

function renderPill(
	props: { isOffline?: boolean; isReloading?: boolean } = {},
) {
	render(
		<SidebarSyncPill
			isOffline={props.isOffline ?? false}
			isReloading={props.isReloading ?? false}
			locale="en"
		/>,
	);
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

describe("the sync pill in the sidebar", () => {
	it("is synced with no note open and nothing loading", () => {
		const pill = renderPill();
		expect(pill).toHaveAttribute("data-sync", "synced");
		expect(pill).toHaveTextContent("Synced");
		expect(pill).toHaveAccessibleName("Sync: Synced");
		expect(explain(pill)).toHaveTextContent("All your changes are saved.");
	});

	it("syncs while the vault reloads in the background", () => {
		const pill = renderPill({ isReloading: true });
		expect(pill).toHaveAttribute("data-sync", "syncing");
		expect(pill).toHaveAttribute("aria-busy", "true");
		expect(explain(pill)).toHaveTextContent(
			"Your notes are being brought up to date.",
		);
	});

	it("connects while the note's document is opened", () => {
		withdraw = publishActiveCollabDocument("opening");
		const pill = renderPill();
		expect(pill).toHaveAttribute("data-sync", "connecting");
		expect(pill).toHaveTextContent("Connecting…");
		expect(explain(pill)).toHaveTextContent("Connecting to the server.");
	});

	it("follows the note's live document", () => {
		publishDocument("syncing");
		expect(renderPill()).toHaveAttribute("data-sync", "syncing");
	});

	it("is offline when the server is unreachable", () => {
		publishDocument("offline");
		const pill = renderPill();
		expect(pill).toHaveAttribute("data-sync", "offline");
		expect(pill).toHaveTextContent("Offline");
	});

	it("is offline without a network, and says edits are kept on this device (TOL-422)", () => {
		const pill = renderPill({ isOffline: true });
		expect(pill).toHaveAttribute("data-sync", "offline");
		expect(explain(pill)).toHaveTextContent(
			"No internet connection. Your changes are saved on this device and sent when you reconnect.",
		);
	});

	it("names the conflict copy the server kept", () => {
		const doc = publishDocument("synced");
		const pill = renderPill();
		act(() =>
			doc.getMap<string>(DOC_META_MAP).set(DOC_META.conflictCopy, "idea 2.md"),
		);
		expect(pill).toHaveAttribute("data-sync", "conflict");
		expect(pill).toHaveTextContent("Conflict");
		expect(explain(pill)).toHaveTextContent("idea 2.md");
	});
});

describe("what screen readers hear about syncing", () => {
	it("comes from one region that is there before there is anything to say", () => {
		const announce = (isOffline: boolean) => (
			<SyncAnnouncement isOffline={isOffline} isReloading={false} locale="en" />
		);
		const { rerender } = render(announce(false));
		const region = screen.getByRole("status");
		expect(region).toHaveTextContent("Synced");
		expect(region).toHaveAttribute("data-sync", "synced");

		rerender(announce(true));

		expect(screen.getByRole("status")).toBe(region);
		expect(region).toHaveTextContent("Offline");
		expect(region).toHaveAttribute("data-sync", "offline");
	});

	it("is not said twice by the pill", () => {
		renderPill({ isReloading: true });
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
