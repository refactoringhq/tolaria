import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarLayoutBindings } from "../../../collections/layoutRegistry";
import { makeEntry } from "../../../test-utils/noteListTestUtils";
import { CalendarLayout } from "./CalendarLayout";

vi.mock("../../../lib/telemetry", () => ({ trackEvent: vi.fn() }));

const DAY = "2026-11-04";
/** Item area of a week row: the second card fits at 58px and does not at 59px. */
const LANES_PX = 123;

const calendar: CalendarLayoutBindings = {
	settings: {
		dateProperty: "date",
		endDateProperty: null,
		view: "month",
		showWeekends: true,
	},
	dateProperty: "date",
	dateOptions: ["date"],
	canReschedule: true,
	onSettingsChange: vi.fn(),
	onWriteDate: vi.fn().mockResolvedValue(undefined),
	onCreate: vi.fn(),
	onUseList: vi.fn(),
};

function renderTwoNotesOnOneDay() {
	const entries = [0, 1].map((index) =>
		makeEntry({
			path: `/v/new-note-${index}.md`,
			title: `Alpha ${index}`,
			properties: { date: DAY },
		}),
	);
	render(
		<CalendarLayout
			entries={entries}
			allEntries={entries}
			properties={[]}
			locale="en"
			typeEntryMap={{}}
			onOpen={vi.fn()}
			calendar={calendar}
		/>,
	);
}

/** The prototype that owns `offsetHeight` (the one every card element inherits it from). */
function cardPrototype(): { readonly offsetHeight: number } {
	const divPrototype = Object.getPrototypeOf(document.createElement("div"));
	return Object.getPrototypeOf(divPrototype);
}

/** JSDOM has no layout: give the month grid and each week row's item area real heights. */
function stubRowGeometry() {
	vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(
		function (this: Element) {
			return this.classList.contains("calendar-week__lanes") ? LANES_PX : 0;
		},
	);
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
		function (this: Element) {
			const height = this.classList.contains("calendar-weeks") ? 600 : 0;
			return { height, width: 0, top: 0, left: 0 } as DOMRect;
		},
	);
}

function stubCardHeight(heightOf: (card: HTMLElement) => number) {
	vi.spyOn(cardPrototype(), "offsetHeight", "get").mockImplementation(function (
		this: HTMLElement,
	) {
		return this.hasAttribute("data-path") ? heightOf(this) : 0;
	});
}

/**
 * Chromium rounds `offsetHeight` from the card's fractional position, so at a fractional display scale
 * (Windows at 125%) the same card reads 1px taller lower down its day than at the top (TOL-703).
 */
function snappedHeight(card: HTMLElement): number {
	return Number.parseFloat(card.style.marginTop || "0") > 0 ? 59 : 58;
}

describe("calendar week rows settle after a card changes size (TOL-703)", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 10, 19, 12));
		stubRowGeometry();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it("does not loop when a card's height depends on where it sits in the day", () => {
		stubCardHeight(snappedHeight);
		expect(() => renderTwoNotesOnOneDay()).not.toThrow();
		expect(screen.getAllByTestId("calendar-item")).toHaveLength(1);
		expect(screen.getByTestId("calendar-more")).toHaveTextContent("1");
	});

	it("stops re-fitting a row whose measurements never settle", () => {
		let reads = 0;
		stubCardHeight(() => {
			reads += 1;
			return 40 + (reads % 7) * 5;
		});
		expect(() => renderTwoNotesOnOneDay()).not.toThrow();
		expect(screen.getAllByTestId("calendar-item").length).toBeGreaterThan(0);
	});
});
