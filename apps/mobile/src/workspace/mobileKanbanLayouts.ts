import { parseDocument } from "yaml";
import {
	type MobileKanbanPresentation,
	mobileKanbanPresentation,
} from "./mobileKanbanModel";
import type { MobileWorkspaceSnapshot } from "./mobileWorkspaceModel";

export type MobileKanbanSelection =
	| { kind: "folder"; id: string }
	| {
			kind: "item";
			id: string;
			label?: string;
			sectionId: string;
			typeName?: string;
			viewId?: string;
	  }
	| { kind: "entity"; id: string };

type LayoutFile = { relativePath: string; content: string };
type LayoutFilePath = string & { readonly __layoutFilePath: unique symbol };
type CollectionKey = string & { readonly __collectionKey: unique symbol };
type LayoutRecord = { collection: CollectionKey; presentation: unknown };

const layoutRecordsByVault = new Map<string, Map<string, unknown>>();

export function rememberMobileCollectionLayouts(
	vaultPath: string,
	files: readonly LayoutFile[],
) {
	const layouts = new Map<string, unknown>();
	for (const file of files) {
		const path = file.relativePath as LayoutFilePath;
		if (!isLayoutFile(path)) continue;
		const record = parseLayoutDocument(file.content);
		if (record && isMobileCollectionLayoutFile(path, record.collection)) {
			layouts.set(record.collection, record.presentation);
		}
	}
	layoutRecordsByVault.set(vaultPath, layouts);
}

export function mobileKanbanPresentationForSelection(
	snapshot: MobileWorkspaceSnapshot,
	selection: MobileKanbanSelection,
): MobileKanbanPresentation | null {
	const savedView = savedViewPresentation(snapshot, selection);
	if (savedView) return savedView;
	const key = collectionKey(selection);
	const vaultPath = snapshot.source?.vaultPath;
	return key && vaultPath
		? mobileKanbanPresentation(layoutRecordsByVault.get(vaultPath)?.get(key))
		: null;
}

function savedViewPresentation(
	snapshot: MobileWorkspaceSnapshot,
	selection: MobileKanbanSelection,
) {
	if (selection.kind !== "item" || selection.sectionId !== "views") return null;
	const viewId = selection.viewId ?? selection.id;
	const view = (snapshot.views ?? []).find(
		(candidate) => candidate.id === viewId,
	);
	return mobileKanbanPresentation(view?.definition.presentation);
}

function isLayoutFile(path: LayoutFilePath) {
	return /^layouts\/[A-Za-z0-9_-]+\.yml$/u.test(path);
}

function parseLayoutDocument(content: string): LayoutRecord | null {
	if (content.length > 32_768) return null;
	try {
		const document = parseDocument(content, {
			schema: "core",
			prettyErrors: false,
			strict: true,
		});
		if (document.errors.length || document.warnings.length) return null;
		const value: unknown = document.toJS({ maxAliasCount: 16 });
		return layoutRecord(value);
	} catch {
		return null;
	}
}

function layoutRecord(value: unknown): LayoutRecord | null {
	if (!isRecord(value)) return null;
	if (typeof value.collection !== "string") return null;
	if (!value.collection.trim()) return null;
	return {
		collection: value.collection as CollectionKey,
		presentation: value.presentation,
	};
}

function isMobileCollectionLayoutFile(
	path: LayoutFilePath,
	collection: CollectionKey,
) {
	const stem = path.slice("layouts/".length, -".yml".length);
	return isLayoutFile(path) && stem === encodeCollectionKey(collection);
}

function encodeCollectionKey(collection: CollectionKey) {
	const bytes = new TextEncoder().encode(collection);
	const alphabet =
		"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	let encoded = "";
	for (let index = 0; index < bytes.length; index += 3) {
		const first = bytes[index];
		const second = bytes[index + 1];
		const third = bytes[index + 2];
		encoded += alphabet[first >> 2];
		encoded += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
		if (second !== undefined)
			encoded += alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
		if (third !== undefined) encoded += alphabet[third & 63];
	}
	return encoded;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function collectionKey(selection: MobileKanbanSelection): CollectionKey | null {
	const keys: Record<string, CollectionKey> = {
		"primary:all-notes": "builtin:all" as CollectionKey,
		"primary:inbox": "builtin:inbox" as CollectionKey,
		"primary:archive": "builtin:archived" as CollectionKey,
		favorites: "builtin:favorites" as CollectionKey,
	};
	if (selection.kind === "folder")
		return `folder:${selection.id}` as CollectionKey;
	if (selection.kind !== "item") return null;
	if (selection.sectionId === "types")
		return `type:${selection.typeName ?? selection.label ?? selection.id}` as CollectionKey;
	return keys[`${selection.sectionId}:${selection.id}`] ?? null;
}
