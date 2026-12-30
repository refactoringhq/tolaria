import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keepInstallQuestion } from "../../lib/installApp";
import { InstallRow } from "./InstallRow";

keepInstallQuestion();

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("InstallRow", () => {
	it("is there while the browser can install Tolaria, and asks it", async () => {
		const pick = vi.fn((action: () => void) => action);
		render(<InstallRow pick={pick} locale="en" />);
		expect(screen.queryByText("Install app")).not.toBeInTheDocument();
		const prompt = vi.fn(async () => undefined);
		const userChoice = Promise.resolve({ outcome: "accepted" });
		act(() => {
			window.dispatchEvent(
				Object.assign(new Event("beforeinstallprompt"), { prompt, userChoice }),
			);
		});
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Install app" }));
		});
		expect(prompt).toHaveBeenCalledOnce();
		expect(screen.queryByText("Install app")).not.toBeInTheDocument();
	});

	it("says how on an iPhone, where there is nothing to press", () => {
		vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
			"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1",
		);
		vi.stubGlobal("matchMedia", () => ({ matches: false }));
		render(<InstallRow pick={(action) => action} locale="en" />);
		expect(screen.getByText("Install app")).toBeInTheDocument();
		expect(
			screen.getByText("Tap Share, then “Add to Home Screen”."),
		).toBeInTheDocument();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
	});
});
