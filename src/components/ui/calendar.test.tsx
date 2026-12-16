import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-day-picker", () => ({
	DayPicker: ({ weekStartsOn }: { weekStartsOn: number }) => (
		<div data-testid="day-picker" data-week-starts-on={weekStartsOn} />
	),
	getDefaultClassNames: () => ({}),
}));

import { AppPreferencesProvider } from "../../hooks/useAppPreferences";
import { Calendar } from "./calendar";

function renderCalendar(firstDayOfWeek: "sunday" | "monday") {
	render(
		<AppPreferencesProvider firstDayOfWeek={firstDayOfWeek}>
			<Calendar mode="single" month={new Date(2026, 11, 1)} />
		</AppPreferencesProvider>,
	);
	return screen.getByTestId("day-picker").getAttribute("data-week-starts-on");
}

describe("calendar first day preference", () => {
	it("starts the week on Monday when selected", () => {
		expect(renderCalendar("monday")).toBe("1");
	});

	it("starts the week on Sunday when selected", () => {
		expect(renderCalendar("sunday")).toBe("0");
	});
});
