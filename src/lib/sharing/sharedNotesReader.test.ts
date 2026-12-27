import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ACCESS_VAULT_SCOPE,
	type AccessGrant,
} from "../../../packages/protocol/src/index";
import {
	leaveHostedFront,
	openHostedFront,
	setAccountCookie,
} from "../account/account.testUtils";
import {
	getSharedNotesReader,
	resetSharedNotesReaderForTests,
	subscribeSharedNotesReader,
} from "./sharedNotesReader";
import { resetVaultAccessForTests, type VaultAccessState } from "./vaultAccess";

const WHOLE_VAULT: AccessGrant = { scope: ACCESS_VAULT_SCOPE, role: "viewer" };
const ONE_NOTE: AccessGrant = { scope: "projects/spring.md", role: "editor" };

function shared(...grants: AccessGrant[]): VaultAccessState {
	return { kind: "shared", access: { subject: "u_iris", grants } };
}

/** The page of a visit: nothing is known but what the browser kept. */
function open(path: string, access: VaultAccessState | null = null) {
	resetSharedNotesReaderForTests();
	openHostedFront(path);
	resetVaultAccessForTests(access);
	const stop = subscribeSharedNotesReader(() => {});
	const reader = getSharedNotesReader();
	stop();
	return reader;
}

describe("who reads a page of someone else's", () => {
	beforeEach(() => {
		setAccountCookie("u_iris");
	});

	afterEach(() => {
		leaveHostedFront();
		resetVaultAccessForTests();
		resetSharedNotesReaderForTests();
	});

	it("is nobody in particular on one's own vault", () => {
		expect(open("/?note=projects/spring.md")).toBeNull();
	});

	it("is a visitor on a public link, whatever is known", () => {
		const link = "/links/l_1.sig/?note=projects/spring.md";
		expect(open(link)).toBe("visitor");
		expect(open(link, shared(ONE_NOTE))).toBe("visitor");
		expect(open(link, { kind: "revoked" })).toBe("visitor");
	});

	it("is a guest with single notes, and not with the whole vault", () => {
		expect(open("/vaults/v_1/", shared(ONE_NOTE))).toBe("guest");
		expect(open("/vaults/v_1/", shared(ONE_NOTE, WHOLE_VAULT))).toBeNull();
	});

	it("is nobody in particular when the vault turns out to be one's own", () => {
		const own = "/vaults/v_1/?note=projects/spring.md";
		expect(open(own, { kind: "owner" })).toBeNull();
	});

	it("goes by the address until the server answered", () => {
		expect(open("/vaults/v_1/?note=projects/spring.md")).toBe("guest");
		expect(open("/vaults/v_1/")).toBeNull();
	});

	it("knows it at once on the next visit", () => {
		open("/vaults/v_1/", shared(ONE_NOTE));
		open("/vaults/v_2/?note=a.md", shared(WHOLE_VAULT));

		expect(open("/vaults/v_1/")).toBe("guest");
		expect(open("/vaults/v_2/?note=a.md")).toBeNull();
	});

	it("forgets it when somebody else uses the browser", () => {
		localStorage.setItem(
			"tolaria:hosted-account",
			JSON.stringify({
				account: {
					user: { id: "u_iris", name: "Iris", email: null, github: "iris" },
					vault: null,
					billing: null,
					shared: 1,
				},
				guests: { "/vaults/v_1": true },
			}),
		);
		expect(open("/vaults/v_1/")).toBe("guest");
		setAccountCookie("u_mara");
		expect(open("/vaults/v_1/")).toBeNull();
	});

	it.each<VaultAccessState>([{ kind: "checking" }, { kind: "revoked" }])(
		"stays what it was while the share is $kind",
		(next) => {
			resetSharedNotesReaderForTests();
			openHostedFront("/vaults/v_1/");
			resetVaultAccessForTests(shared(ONE_NOTE));
			subscribeSharedNotesReader(() => {})();
			resetVaultAccessForTests(next);
			expect(getSharedNotesReader()).toBe("guest");
		},
	);
});
