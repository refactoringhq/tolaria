import type { VaultEntry } from "../../types";
import { getTypeIcon as typeIcon } from "./typeIcon";

// Note rows only recognize the title-cased built-in types. Property chips
// also accept lowercase aliases, which may be custom type names in a list.
export function getTypeIcon(isA: string | null, customIcon?: string | null) {
	return typeIcon(isA === isA?.toLowerCase() ? null : isA, customIcon);
}

// Rows share an immutable vault snapshot. Replacing it invalidates the result.
const multipleWorkspaces = new WeakMap<readonly VaultEntry[], boolean>();

function distinctWorkspaceAliases(entries: readonly VaultEntry[]): boolean {
	let first: string | undefined;
	for (const entry of entries) {
		const alias = entry.workspace?.alias;
		if (!alias) continue;
		first ??= alias;
		if (alias !== first) return true;
	}
	return false;
}

export function hasMultipleWorkspaces(entries: readonly VaultEntry[]): boolean {
	const cached = multipleWorkspaces.get(entries);
	if (cached !== undefined) return cached;
	const result = distinctWorkspaceAliases(entries);
	multipleWorkspaces.set(entries, result);
	return result;
}
