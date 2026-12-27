import { expect, it, vi } from "vitest";
import { listenForBoardWheel } from "./kanbanBoardWheel";

function setupBoard(width = 2400) {
	const surface = document.createElement("div");
	const board = surface.appendChild(document.createElement("section"));
	const cards = board.appendChild(document.createElement("div"));
	cards.dataset.virtuosoScroller = "true";
	Object.defineProperties(board, {
		clientWidth: { value: 900 },
		scrollWidth: { value: width },
	});
	listenForBoardWheel(board);
	const wheel = (options: WheelEventInit) =>
		cards.dispatchEvent(
			new WheelEvent("wheel", { bubbles: true, cancelable: true, ...options }),
		);
	return { board, cards, wheel };
}

it("scrolls an overflowing desktop board both ways with an ordinary wheel", () => {
	const { board, wheel } = setupBoard();
	wheel({ deltaY: 300 });
	expect(board.scrollLeft).toBe(300);
	wheel({ deltaY: -300 });
	expect(board.scrollLeft).toBe(0);
});

it("preserves vertical card scrolling and explicit sideways gestures", () => {
	const { board, cards, wheel } = setupBoard();
	Object.defineProperties(cards, {
		clientHeight: { value: 400 },
		scrollHeight: { value: 900 },
	});
	expect(wheel({ deltaY: 120 })).toBe(true);
	expect(board.scrollLeft).toBe(0);
	wheel({ shiftKey: true, deltaY: 120 });
	wheel({ deltaX: 80 });
	expect(board.scrollLeft).toBe(200);
});

it("leaves zoom and boards that already fit alone", () => {
	expect(setupBoard().wheel({ ctrlKey: true, deltaY: 120 })).toBe(true);
	expect(setupBoard(900).wheel({ deltaY: 120 })).toBe(true);
});

it("keeps ordinary web wheel behavior", () => {
	vi.stubEnv("VITE_TOLARIA_WEB_BUILD", "true");
	try {
		expect(setupBoard().wheel({ deltaY: 120 })).toBe(true);
	} finally {
		vi.unstubAllEnvs();
	}
});
