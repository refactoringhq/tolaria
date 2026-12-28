import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "../../lib/account/account.testUtils";
import {
	getAccount,
	refreshAccount,
	resetAccountForTests,
} from "../../lib/account/accountStore";
import { RenameVaultDialog } from "./RenameVaultDialog";

const VAULT = { id: "v_nora", name: "Nora’s vault" };

function openDialog(answer: () => Response) {
	const fetch = stubFront({ "/api/vaults/v_nora": answer });
	const onClose = vi.fn();
	render(
		<RenameVaultDialog open vault={VAULT} onClose={onClose} locale="en" />,
	);
	return { fetch, onClose };
}

function typeName(name: string): void {
	fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
}

function submit(): HTMLElement {
	const button = screen.getByRole("button", { name: "Rename" });
	fireEvent.click(button);
	return button;
}

function saved(name: string) {
	return () => Response.json({ vault: { ...VAULT, name } });
}

beforeEach(() => {
	openHostedFront();
	resetAccountForTests({ status: "ready", account: NORA });
});

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
	vi.restoreAllMocks();
});

describe("renaming the vault", () => {
	it("starts with the name it has", () => {
		openDialog(saved("Garden"));
		expect(screen.getByLabelText("Name")).toHaveValue("Nora’s vault");
	});

	it("saves the name and shows it in the app", async () => {
		const { fetch, onClose } = openDialog(saved("Garden"));
		typeName("  Garden ");
		submit();
		await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(fetch).toHaveBeenCalledWith(
			"/api/vaults/v_nora",
			expect.objectContaining({ method: "PATCH", body: '{"name":"Garden"}' }),
		);
		expect(getAccount().account?.vault?.name).toBe("Garden");
	});

	it("asks nobody when the name stays the same", async () => {
		const { fetch, onClose } = openDialog(saved("Garden"));
		typeName("Nora’s vault ");
		submit();
		await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
		expect(fetch).not.toHaveBeenCalled();
	});

	it("waits for a name", () => {
		openDialog(saved("Garden"));
		typeName("   ");
		expect(screen.getByRole("button", { name: "Rename" })).toBeDisabled();
	});

	it.each([
		[
			400,
			"invalid_request",
			"A name is one line of at most 80 characters, without a web address.",
		],
		[
			401,
			"unauthorized",
			"Your session ended. Log in again to rename the vault.",
		],
		[500, "broken", "The vault couldn’t be renamed. Try again."],
	])("stays open and says why after a %i", async (status, code, text) => {
		const { onClose } = openDialog(() =>
			Response.json({ error: { code, message: code } }, { status }),
		);
		typeName("Garden");
		const button = submit();
		expect(button).toBeDisabled();
		expect(await screen.findByRole("alert")).toHaveTextContent(text);
		expect(button).toBeEnabled();
		expect(onClose).not.toHaveBeenCalled();
		expect(getAccount().account?.vault?.name).toBe("Nora’s vault");
	});

	it("tells the rest of the page that the session ended", async () => {
		stubFront({ "/api/account": () => Response.json(NORA) });
		await refreshAccount();
		const refused = () => new Response("", { status: 401 });
		stubFront({ "/api/account": refused, "/api/vaults/v_nora": refused });
		render(
			<RenameVaultDialog open vault={VAULT} onClose={() => {}} locale="en" />,
		);
		typeName("Garden");
		submit();
		await waitFor(() => expect(getAccount().status).toBe("logged_out"));
	});
});
