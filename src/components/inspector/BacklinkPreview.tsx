import {
	createContext,
	type MouseEvent,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import { useSaveNote } from "../../hooks/useSaveNote";
import type { AppLocale } from "../../lib/i18n";
import { createTranslator } from "../../lib/i18n";
import { createVaultBackend } from "../../lib/vaultBackend";
import type { VaultEntry } from "../../types";
import { canWritePathToVault } from "../../utils/vaultPathContainment";
import { splitFrontmatter } from "../../utils/wikilinks";
import { vaultPathForEntry } from "../../utils/workspaces";

import { Preview } from "./BacklinkCard";

interface Workspace {
	root: string;
	locale?: AppLocale;
	writable: string[];
	unsaved: ReadonlySet<string>;
	saved: (path: string, content: string) => void;
}

export const BacklinkWorkspace = createContext<Workspace>({
	root: "",
	writable: [],
	unsaved: new Set(),
	saved: () => {},
});

function withBody(original: string, body: string) {
	const [prefix, previous] = splitFrontmatter(original);
	const next = previous.includes("\r\n")
		? body.replace(/\r?\n/g, "\r\n")
		: body;
	return prefix + next;
}

function useSource(entry: VaultEntry) {
	const ctx = useContext(BacklinkWorkspace);
	const path = entry.path;
	const root = vaultPathForEntry(entry, ctx.root);
	const read = async () =>
		(await createVaultBackend(root).files.read(path)).content;
	const { saveNote } = useSaveNote(ctx.saved);
	const t = createTranslator(ctx.locale);
	async function save(original: string, body: string) {
		const latest = await read();
		if (!canWritePathToVault(path, ctx.writable))
			throw new Error(t("backlink.changed"));
		if (latest !== original || ctx.unsaved.has(path))
			throw new Error(t("backlink.changed"));
		const next = withBody(original, body);
		if (next !== original) await saveNote(path, next);
	}
	return {
		read,
		save,
		t,
		enabled: Boolean(ctx.root) && /\.md$/i.test(path),
		writable: canWritePathToVault(path, ctx.writable),
	};
}

export type Source = ReturnType<typeof useSource>;
export type Anchor = { rect: DOMRect; edit: boolean };

function useHoverTimer() {
	const timer = useRef<number | undefined>(undefined);
	function clear() {
		window.clearTimeout(timer.current);
	}
	useEffect(() => clear, []);
	return {
		clear,
		delay(fn: () => void, ms: number) {
			clear();
			timer.current = window.setTimeout(fn, ms);
		},
	};
}

function middleClick(event: MouseEvent, action: () => void) {
	if (event.button !== 1) return;
	event.preventDefault();
	action();
}

export function useBacklinkPreview(entry: VaultEntry) {
	const source = useSource(entry);
	const [anchor, setAnchor] = useState<Anchor | null>(null);
	const timer = useHoverTimer();
	function close() {
		timer.clear();
		setAnchor(null);
	}
	function open(event: MouseEvent) {
		const rect = event.currentTarget.getBoundingClientRect();
		timer.delay(() => setAnchor({ rect, edit: false }), 300);
	}
	function leave() {
		if (!anchor?.edit) timer.delay(close, 150);
	}
	function edit() {
		if (!source.writable) return;
		timer.clear();
		setAnchor((current) => current && { ...current, edit: true });
	}
	function start(event: MouseEvent) {
		if (!source.writable) return;
		timer.clear();
		setAnchor({
			rect: event.currentTarget.getBoundingClientRect(),
			edit: true,
		});
	}
	const trigger = source.enabled
		? {
				onMouseEnter: open,
				onMouseLeave: leave,
				onMouseDown: (event: MouseEvent) =>
					middleClick(event, () => start(event)),
			}
		: {};
	const card =
		anchor &&
		createPortal(
			<Preview
				source={source}
				title={entry.title}
				anchor={anchor}
				edit={edit}
				close={close}
				enter={timer.clear}
				leave={leave}
			/>,
			document.body,
		);
	return { trigger, card, close };
}
