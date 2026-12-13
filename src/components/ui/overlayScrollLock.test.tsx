import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldUseCustomWindowChrome } from "@/utils/platform";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "./dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

vi.mock("@/utils/platform", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/utils/platform")>()),
	shouldUseCustomWindowChrome: vi.fn(),
}));

const overlays = {
	"dropdown menu": () => (
		<DropdownMenu open>
			<DropdownMenuTrigger>Open</DropdownMenuTrigger>
			<DropdownMenuContent>Menu</DropdownMenuContent>
		</DropdownMenu>
	),
	"modal popover": () => (
		<Popover open modal>
			<PopoverTrigger>Open</PopoverTrigger>
			<PopoverContent>Popover</PopoverContent>
		</Popover>
	),
};

const cases = Object.entries(overlays).flatMap(([name, overlay]) =>
	[true, false].map((allowed) => [name, overlay, allowed] as const),
);

describe("overlay scroll lock", () => {
	afterEach(() => vi.resetAllMocks());

	it.each(cases)(
		"%s locks the page only under native window chrome (%#)",
		(_name, overlay, allowed) => {
			vi.mocked(shouldUseCustomWindowChrome).mockReturnValue(!allowed);
			render(overlay());
			expect(document.body.style.pointerEvents === "none").toBe(allowed);
		},
	);
});
