import { act } from "@testing-library/react";
import { vi } from "vitest";

/** Stands in for the browser's observer, which jsdom lacks: a test says what comes into view. */
export class MockIntersectionObserver {
	static instances: MockIntersectionObserver[] = [];
	readonly options?: IntersectionObserverInit;
	disconnect = vi.fn();
	observe = vi.fn();
	private readonly callback: IntersectionObserverCallback;

	constructor(
		callback: IntersectionObserverCallback,
		options?: IntersectionObserverInit,
	) {
		this.callback = callback;
		this.options = options;
		MockIntersectionObserver.instances.push(this);
	}

	report(isIntersecting: boolean) {
		this.callback(
			[{ isIntersecting } as IntersectionObserverEntry],
			this as unknown as IntersectionObserver,
		);
	}
}

/** Until `vi.unstubAllGlobals()`. */
export function observeByHand(): void {
	MockIntersectionObserver.instances = [];
	vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
}

/** The observer that was made last sees its element, or sees that it is still far away. */
export function reportLatest(isIntersecting: boolean): void {
	act(() => MockIntersectionObserver.instances.at(-1)?.report(isIntersecting));
}
