import { onTestFinished, vi } from "vitest";

const { exec } = RegExp.prototype;
const split = RegExp.prototype[Symbol.split];

/** Looks for a match one character at a time, and two at a time once it has passed an emoji. */
function search(
	regex: RegExp,
	text: string,
	from: number,
): RegExpExecArray | null {
	const flags = `${regex.flags.replace("g", "")}y`;
	const attempt: RegExp = Reflect.construct(RegExp, [regex.source, flags]);
	let step = 1;
	for (let at = from; at <= text.length; at += step) {
		attempt.lastIndex = at;
		const match = exec.call(attempt, text);
		if (match) return match;
		if ((text.codePointAt(at) ?? 0) > 0xffff) step = 2;
	}
	return null;
}

function execWithBug(this: RegExp, text: string): RegExpExecArray | null {
	if (!this.unicode || this.sticky) return exec.call(this, text);
	const match = search(this, text, this.global ? this.lastIndex : 0);
	if (this.global) this.lastIndex = match ? match.index + match[0].length : 0;
	return match;
}

function splitWithBug(this: RegExp, text: string, limit?: number): string[] {
	if (!this.unicode) return split.call(this, text, limit);
	const parts: string[] = [];
	let start = 0;
	let match = search(this, text, start);
	while (match?.[0]) {
		parts.push(text.slice(start, match.index), ...match.slice(1));
		start = match.index + match[0].length;
		match = search(this, text, start);
	}
	return [...parts, text.slice(start)].slice(0, limit);
}

/**
 * Makes the current test run like WebKit on Apple Silicon (macOS 15.6 and 26.0), because our tests run on
 * x86. A regex with the `u` flag moves two characters at a time there once it has passed an emoji, so it
 * misses whatever is at an odd distance. This is stricter than WebKit, which still finds a few patterns that
 * start with fixed characters, such as `/\[\[/u`.
 */
export function imitateAppleSiliconWebKit(): void {
	const spies = [
		vi.spyOn(RegExp.prototype, "exec").mockImplementation(execWithBug),
		vi.spyOn(RegExp.prototype, Symbol.split).mockImplementation(splitWithBug),
	];
	onTestFinished(() => {
		for (const spy of spies) spy.mockRestore();
	});
}
