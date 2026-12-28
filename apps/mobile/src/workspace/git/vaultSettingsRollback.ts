import type { File } from "expo-file-system";
import type { NativeWorkspaceAccessModule } from "../nativeWorkspaceAccess";
import type { WorkspaceTextChange } from "../workspaceTextBatch";
import {
	nativeWorkspaceTextBatchWriter,
	recoverNativeWorkspaceText,
} from "../workspaceTextRecovery";

const indexName = "list-settings-index-v1.json";
const limit = 1_048_576;
type VaultRoot = { relative: string };
type SettingsHome = { roots: VaultRoot[]; prefix: number };
type Binding = { filename: string; prefix: number };
type ConfigFile = (name: string) => File;
type Read = (filename: string) => string | null;
type Metadata = NonNullable<NativeWorkspaceAccessModule["gitEntryInfo"]>;

export function settingsHash(text: string, seed = 2_166_136_261) {
	let hash = seed;
	for (let i = 0; i < text.length; i++)
		hash = Math.imul(hash ^ text.charCodeAt(i), 16_777_619);
	return hash >>> 0;
}

function preferenceFilename(hash: number) {
	return `vault-${hash.toString(36)}.json`;
}

// Swift also accepts historical directory URLs without the final slash.
function candidates({ relative }: VaultRoot, prefix: number) {
	const bare = settingsHash(encodeURI(relative), prefix);
	return [
		preferenceFilename(settingsHash("/", bare)),
		preferenceFilename(bare),
	];
}

function requireValid(value: unknown): asserts value {
	if (!value) throw new Error("vaultSettingsInvalid");
}

function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}

function decodeBinding(relative: string, value: unknown): Binding {
	requireValid(
		/^Documents\/(?:Tolaria Vault|(?:Local|Git) Vaults\/[a-z0-9-]{1,80})$/u.test(
			relative,
		),
	);
	requireValid(record(value));
	const { filename, prefix } = value;
	requireValid(typeof prefix === "number" && prefix === prefix >>> 0);
	requireValid(
		typeof filename === "string" &&
			candidates({ relative }, prefix).includes(filename),
	);
	return { filename, prefix };
}

function decodeIndex(content: string) {
	const raw: unknown = JSON.parse(content);
	requireValid(record(raw));
	const result = new Map<string, Binding>();
	for (const key of Object.keys(raw).sort())
		result.set(key, decodeBinding(key, raw[key]));
	// Swift emits compact JSON. Check the original spelling too, including duplicate keys.
	requireValid(JSON.stringify(Object.fromEntries(result)) === content);
	return result;
}

function checkOwnership(
	bindings: Map<string, Binding>,
	{ roots, prefix }: SettingsHome,
) {
	const owners = new Map<string, string>();
	function reserve(root: VaultRoot, seed: number) {
		for (const name of candidates(root, seed)) {
			requireValid(!owners.has(name) || owners.get(name) === root.relative);
			owners.set(name, root.relative);
		}
	}
	for (const [relative, old] of bindings) reserve({ relative }, old.prefix);
	for (const root of roots) reserve(root, prefix);
}

function reader(info: Metadata, config: ConfigFile): Read {
	return (name) => {
		const file = config(name);
		const entry = info(file.uri);
		if (!entry.exists) return null;
		requireValid(
			!entry.isDirectory && entry.size !== undefined && entry.size <= limit,
		);
		return file.textSync();
	};
}

function verifiedSource(read: Read, root: VaultRoot, prior: Binding) {
	const alternate = candidates(root, prior.prefix).find(
		(name) => name !== prior.filename,
	);
	requireValid(alternate && read(alternate) === null);
	const source = read(prior.filename);
	requireValid(source !== null && record(JSON.parse(source)));
	return source;
}

function copySettings(
	read: Read,
	root: VaultRoot,
	prior: Binding,
	next: Binding,
) {
	const source = verifiedSource(read, root, prior);
	const [target, bare] = candidates(root, next.prefix);
	requireValid(read(bare) === null);
	const existing = read(target);
	requireValid(existing === null || existing === source);
	// Copy the original text to retain unknown fields and numbers beyond JS precision.
	return existing === null ? { path: target, content: source } : null;
}

type Location = {
	documents: string;
	rootUri: string;
	filename: string;
	access: "read" | "write";
};

function settingsLocation({ rootUri, documents }: Location) {
	const home = documents.slice(0, -"Documents/".length);
	const suffix = rootUri.slice(home.length).replace(/\/$/u, "");
	return { relative: decodeURI(suffix), prefix: settingsHash(home) };
}

// A failed publication must never create a second editable copy. Keep the
// confirmed source readable and allow a later catalog load to finish the move.
function selectedFilename(read: Read, location: Location) {
	const index = read(indexName);
	if (index === null) return location.filename;
	const root = settingsLocation(location);
	const bindings = decodeIndex(index);
	checkOwnership(bindings, { roots: [root], prefix: root.prefix });
	const binding = bindings.get(root.relative);
	if (!binding) return location.filename;
	if (binding.prefix !== root.prefix) {
		if (location.access === "write") return null;
		copySettings(read, root, binding, newBinding(root, root.prefix));
	} else {
		verifiedSource(read, root, binding);
	}
	return binding.filename;
}

export function registeredSettingsFile(
	bridge: NativeWorkspaceAccessModule | null,
	config: ConfigFile,
	location: Location,
) {
	if (!bridge?.gitEntryInfo || !location.rootUri.startsWith(location.documents))
		return config(location.filename);
	try {
		const filename = selectedFilename(
			reader(bridge.gitEntryInfo, config),
			location,
		);
		return filename === null ? null : config(filename);
	} catch {
		// Keep opening notes when the optional settings are damaged. The write
		// path must refuse edits until the association is safe again.
		return null;
	}
}

function newBinding(root: VaultRoot, prefix: number): Binding {
	return { filename: candidates(root, prefix)[0], prefix };
}

function pendingMove(
	read: Read,
	root: VaultRoot,
	prior: Binding | undefined,
	prefix: number,
) {
	if (!prior || prior.prefix === prefix) return null;
	const next = newBinding(root, prefix);
	try {
		return { next, copy: copySettings(read, root, prior, next) };
	} catch {
		// Keep this binding available for a later retry. A damaged inactive
		// vault must not prevent the selected vault from opening.
		return null;
	}
}

function recoveryBatch(content: string, home: SettingsHome, read: Read) {
	const bindings = decodeIndex(content);
	checkOwnership(bindings, home);
	const { roots, prefix } = home;
	const changes: WorkspaceTextChange[] = [];
	// Bound the text retained by the native mutation journal and its retry key.
	// Subsequent catalog reads skip migrated roots and resume the remaining ones.
	let remaining = 4 * limit;
	for (const root of roots) {
		const move = pendingMove(read, root, bindings.get(root.relative), prefix);
		if (!move) continue;
		const { copy, next } = move;
		const size = copy?.content.length ?? 0;
		if (size > remaining) break;
		remaining -= size;
		if (copy) changes.push(copy);
		bindings.set(root.relative, next);
	}
	const updated = JSON.stringify(Object.fromEntries(bindings));
	if (updated !== content) changes.push({ path: indexName, content: updated });
	return changes;
}

/** Called inside catalog I/O, before the selected vault can load its settings. */
export async function restoreVaultSettings(
	bridge: NativeWorkspaceAccessModule,
	home: SettingsHome,
	config: ConfigFile,
) {
	if (!home.roots.length) return;
	if (!bridge.gitEntryInfo || !bridge.saveWorkspaceTexts) return;
	const folder = config(indexName).parentDirectory.uri;
	recoverNativeWorkspaceText(folder, bridge);
	const read = reader(bridge.gitEntryInfo, config);
	const index = read(indexName);
	if (index === null) return;
	const changes = recoveryBatch(index, home, read);
	if (changes.length)
		await nativeWorkspaceTextBatchWriter(bridge)?.(folder, changes);
}
