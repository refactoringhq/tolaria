import { act } from "@testing-library/react";
import { vi } from "vitest";
import {
	type PhoneNoteStackControls,
	publishPhoneNoteStack,
} from "./phoneNoteStackStore";

/** The phone layout, showing `pane`. */
export function onPhone(
	pane: PhoneNoteStackControls["pane"],
): PhoneNoteStackControls {
	const controls = {
		active: true,
		pane,
		backToList: vi.fn(),
		showNavigation: vi.fn(),
		showList: vi.fn(),
		showNote: vi.fn(),
		showPreview: vi.fn(),
	};
	act(() => publishPhoneNoteStack(controls));
	return controls;
}
