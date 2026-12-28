import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastContent } from "../lib/toastContent";
import { Toast } from "./Toast";

function showToast(message: ToastContent | null) {
	const dismissed = vi.fn();
	// The app's window passes a new callback with every render.
	const toast = () => <Toast message={message} onDismiss={() => dismissed()} />;
	const { rerender } = render(toast());
	return { dismissed, renderAgain: () => rerender(toast()) };
}

function wait(milliseconds: number) {
	act(() => {
		vi.advanceTimersByTime(milliseconds);
	});
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("the toast", () => {
	it("confirms something for two seconds", () => {
		const { dismissed } = showToast("Note saved");
		expect(screen.getByRole("status")).toHaveTextContent("Note saved");
		wait(1900);
		expect(dismissed).not.toHaveBeenCalled();
		wait(200);
		expect(dismissed).toHaveBeenCalledOnce();
	});

	it("shows nothing without a message", () => {
		showToast(null);
		expect(screen.queryByRole("status")).toBeNull();
	});

	it("stays eight seconds when there is something to do, however often the app renders (TOL-642)", () => {
		const { dismissed, renderAgain } = showToast({
			text: "“Plan” deleted",
			action: { label: "Undo", run: () => {} },
		});
		expect(screen.getByRole("status")).toHaveTextContent("“Plan” deleted");
		wait(7000);
		renderAgain();
		expect(dismissed).not.toHaveBeenCalled();
		wait(1100);
		expect(dismissed).toHaveBeenCalledOnce();
	});

	it("closes first and then does it, which may show the next message", () => {
		const done: string[] = [];
		const run = () => done.push("undone");
		render(
			<Toast
				message={{ text: "“Plan” deleted", action: { label: "Undo", run } }}
				onDismiss={() => done.push("closed")}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Undo" }));
		expect(done).toEqual(["closed", "undone"]);
	});

	it.each([
		["the keyboard is on its button", fireEvent.focus, fireEvent.blur],
		["the pointer is on it", fireEvent.pointerEnter, fireEvent.pointerLeave],
	])("waits while %s", (_, enter, leave) => {
		const { dismissed } = showToast({
			text: "“Plan” deleted",
			action: { label: "Undo", run: () => {} },
		});
		const button = screen.getByRole("button", { name: "Undo" });
		enter(button);
		wait(20_000);
		expect(dismissed).not.toHaveBeenCalled();
		leave(button);
		wait(8100);
		expect(dismissed).toHaveBeenCalledOnce();
	});

	it("gives a sentence without a button the same time", () => {
		const { dismissed } = showToast({ text: "“Plan” couldn’t be restored." });
		expect(screen.queryByRole("button")).toBeNull();
		wait(7900);
		expect(dismissed).not.toHaveBeenCalled();
		wait(200);
		expect(dismissed).toHaveBeenCalledOnce();
	});
});
