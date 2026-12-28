/** The rows a search leaves: by what they are called, or by the line below that. */
export function matchingRows<Row extends { title: string; detail: string }>(
	rows: Row[],
	query: string,
): Row[] {
	if (!query) return rows;
	return rows.filter(({ title, detail }) =>
		`${title}\n${detail}`.toLowerCase().includes(query),
	);
}
