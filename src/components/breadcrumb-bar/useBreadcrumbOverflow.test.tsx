import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBreadcrumbOverflow } from "./useBreadcrumbOverflow";

interface HarnessProps {
	body: string;
	title: string;
}

function OverflowHarness({ body, title }: HarnessProps) {
	const titleRef = useRef<HTMLDivElement | null>(null);
	const actionsRef = useRef<HTMLDivElement | null>(null);
	const collapsed = useBreadcrumbOverflow(titleRef, actionsRef);

	return (
		<div className="breadcrumb-bar" data-body={body}>
			<div ref={titleRef}>
				<span className="breadcrumb-bar__title-content">{title}</span>
			</div>
			<div
				ref={actionsRef}
				className="breadcrumb-bar__actions"
				data-overflow-collapsed={collapsed}
			/>
		</div>
	);
}

function widthOf(element: HTMLDivElement): number {
	if (element.classList.contains("breadcrumb-bar__actions")) return 20;
	return element.textContent?.length ?? 0;
}

describe("useBreadcrumbOverflow", () => {
	let rects: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation(
			(callback) => {
				callback(0);
				return 1;
			},
		);
		vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation(() => {});
		rects = vi
			.spyOn(HTMLDivElement.prototype, "getBoundingClientRect")
			.mockImplementation(function (this: HTMLDivElement) {
				return DOMRect.fromRect({
					x: 0,
					y: 0,
					width: widthOf(this),
					height: 52,
				});
			});
		vi.spyOn(HTMLDivElement.prototype, "scrollWidth", "get").mockReturnValue(0);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it("collapses the actions when the natural title is wider than the free space", async () => {
		const { container } = render(
			<OverflowHarness body="Body" title="A very long note title" />,
		);
		await act(async () => {});

		expect(container.querySelector(".breadcrumb-bar__actions")).toHaveAttribute(
			"data-overflow-collapsed",
			"true",
		);
	});

	async function measurementsAfterRerender(
		initial: HarnessProps,
		next: HarnessProps,
	): Promise<number> {
		const { rerender } = render(<OverflowHarness {...initial} />);
		await act(async () => {});
		rects.mockClear();

		rerender(<OverflowHarness {...next} />);
		await act(async () => {});
		return rects.mock.calls.length;
	}

	it("does not force a layout measurement when only the note body changes", async () => {
		const measurements = await measurementsAfterRerender(
			{ body: "First body", title: "Title" },
			{ body: "First Second body", title: "Title" },
		);

		expect(measurements).toBe(0);
	});

	it("measures again when the breadcrumb title changes", async () => {
		const measurements = await measurementsAfterRerender(
			{ body: "Body", title: "Title" },
			{ body: "Body", title: "Renamed title" },
		);

		expect(measurements).toBeGreaterThan(0);
	});

	it("measures again when the breadcrumb is resized", async () => {
		const resizeCallbacks: Array<() => void> = [];
		vi.stubGlobal(
			"ResizeObserver",
			class {
				constructor(callback: () => void) {
					resizeCallbacks.push(callback);
				}
				observe() {}
				disconnect() {}
			},
		);
		render(<OverflowHarness body="Body" title="Title" />);
		await act(async () => {});
		rects.mockClear();

		act(() => {
			for (const callback of resizeCallbacks) callback();
		});

		expect(rects).toHaveBeenCalled();
	});
});
