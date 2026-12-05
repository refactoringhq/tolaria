import { advanceMarkdownFence, type MarkdownFence } from "./markdownFences";

type TableStartOptions = {
	allowShortSeparators?: boolean;
	allowSingleColumn?: boolean;
};

export function splitTableRow(line: string): string[] {
	let trimmed = line.trim();
	if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
	if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);

	const cells: string[] = [];
	let cell = "";
	for (let index = 0; index < trimmed.length; index += 1) {
		const char = trimmed.charAt(index);
		if (char === "\\" && trimmed.charAt(index + 1) === "|") {
			cell += "|";
			index += 1;
			continue;
		}
		if (char === "|") {
			cells.push(cell.trim());
			cell = "";
			continue;
		}
		cell += char;
	}
	cells.push(cell.trim());
	return cells;
}

export function isTableSeparator(
	line: string,
	{
		allowShortSeparators = false,
		allowSingleColumn = false,
	}: TableStartOptions = {},
): boolean {
	const cells = splitTableRow(line);
	const separatorCell = allowShortSeparators ? /^:?-{1,}:?$/u : /^:?-{3,}:?$/u;
	return (
		(cells.length > 1 || (allowSingleColumn && cells.length === 1)) &&
		cells.every((cell) => separatorCell.test(cell))
	);
}

export function isTableStart({
	line,
	nextLine,
	options,
}: Pick<MarkdownTableLine, "line" | "nextLine"> & {
	options?: TableStartOptions;
}): boolean {
	return line.includes("|") && isTableSeparator(nextLine, options);
}

export function isTableBodyLine(line: string): boolean {
	return line.includes("|") && line.trim() !== "";
}

export type MarkdownTableLine = {
	line: string;
	nextLine: string;
	index: number;
	fenced: boolean;
	tableStart: boolean;
	blankLine: boolean;
};

/** Transform parser metadata in one identity-preserving recursive block walk. */
export function transformMarkdownBlockTree(
	value: unknown,
	transform: (value: unknown) => unknown,
): unknown {
	const transformed = transform(value);
	if (Array.isArray(transformed)) {
		const mapped = transformed.map((item) =>
			transformMarkdownBlockTree(item, transform),
		);
		const originalItems = transformed.values();
		return mapped.every((item) => item === originalItems.next().value)
			? transformed
			: mapped;
	}
	if (typeof transformed !== "object" || transformed === null)
		return transformed;
	let changed = false;
	const entries = Object.entries(transformed).map(([key, item]) => {
		const next = transformMarkdownBlockTree(item, transform);
		changed ||= next !== item;
		return [key, next] as const;
	});
	return changed
		? Object.setPrototypeOf(
				Object.fromEntries(entries),
				Object.getPrototypeOf(transformed),
			)
		: transformed;
}

/** Visit source lines once with their shared fence and table-boundary state. */
export function scanMarkdownTableLines(
	markdown: string,
	visit: (context: MarkdownTableLine) => string,
	options: TableStartOptions = {},
): string {
	const lines = markdown.split(/(\r?\n)/u);
	let fence: MarkdownFence | null = null;
	return lines
		.map((line, index) => {
			const nextFence = advanceMarkdownFence(line, fence);
			const fenced = fence !== null || nextFence !== null;
			const nextLine = lines.at(index + 2) ?? "";
			fence = nextFence;
			return visit({
				line,
				nextLine,
				index,
				fenced,
				tableStart: !fenced && isTableStart({ line, nextLine, options }),
				blankLine:
					/\r?\n/u.test(line) && /\r?\n/u.test(lines.at(index + 1) ?? ""),
			});
		})
		.join("");
}
