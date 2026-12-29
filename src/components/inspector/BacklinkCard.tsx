import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import { APP_COMMAND_IDS } from "../../hooks/appCommandCatalog";
import { useScopedCommand } from "../../hooks/appCommandDispatcher";
import { splitFrontmatter } from "../../utils/wikilinks";
import { Button } from "../ui/button";
import { BacklinkEditor } from "./BacklinkEditor";
import type { Anchor, Source } from "./BacklinkPreview";

interface PreviewProps {
	source: Source;
	title: string;
	anchor: Anchor;
	close: () => void;
	edit: () => void;
	enter: () => void;
	leave: () => void;
}

function usePreviewKeys(edit: () => void, close: () => void) {
	useEffect(() => {
		function handle(event: KeyboardEvent) {
			const shortcut =
				event.ctrlKey &&
				!event.altKey &&
				!event.shiftKey &&
				event.key.toLowerCase() === "e";
			if (!shortcut && event.key !== "Escape") return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (shortcut) edit();
			else close();
		}
		window.addEventListener("keydown", handle, true);
		return () => window.removeEventListener("keydown", handle, true);
	}, [edit, close]);
}

export function Preview(props: PreviewProps) {
	const { source, title, anchor, close } = props;
	const [content, setContent] = useState<string>();
	const [error, setError] = useState(false);

	const initial = useRef(source);
	useEffect(() => {
		void initial.current.read().then(setContent, () => setError(true));
	}, []);

	if (anchor.edit && content !== undefined) {
		return (
			<BacklinkEditor
				title={title}
				close={close}
				t={source.t}
				body={splitFrontmatter(content)[1]}
				save={(body) => source.save(content, body)}
			/>
		);
	}
	return <Reader {...props} content={content} error={error} />;
}

function Reader({
	source,
	title,
	anchor,
	close,
	enter,
	leave,
	edit,
	content,
	error,
}: PreviewProps & { content?: string; error: boolean }) {
	usePreviewKeys(edit, close);
	useScopedCommand(APP_COMMAND_IDS.noteToggleOrganized, edit);
	const canEdit = source.writable && !error;
	const { rect } = anchor;
	const width = Math.min(440, window.innerWidth - 24);
	const left = Math.max(12, rect.left - width - 8);
	const vertical =
		rect.top > window.innerHeight / 2
			? { bottom: Math.max(12, window.innerHeight - rect.bottom - 20) }
			: { top: Math.max(12, rect.top - 20) };
	return (
		<section
			aria-label={title}
			className="fixed z-50 flex flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground"
			style={{
				left,
				...vertical,
				width,
				maxHeight: "min(60vh, calc(50vh + 8px))",
			}}
			onMouseEnter={enter}
			onMouseLeave={error ? close : leave}
			onMouseDown={(event) => {
				if (event.button === 1) {
					event.preventDefault();
					edit();
				}
			}}
		>
			{canEdit && (
				<Button
					variant="ghost"
					size="sm"
					className="shrink-0 rounded-none bg-muted text-xs text-muted-foreground"
					onClick={edit}
				>
					{source.t("backlink.edit")}
				</Button>
			)}
			<PreviewBody
				title={title}
				content={content}
				error={error ? source.t("sharedNotes.gone.failed") : ""}
			/>
		</section>
	);
}

function PreviewBody({
	title,
	content,
	error,
}: {
	title: string;
	content?: string;
	error: string;
}) {
	return (
		<div className="overflow-auto p-4 text-sm leading-relaxed break-words">
			<h3 className="mb-2 text-base font-semibold">{title}</h3>
			{error}
			{content !== undefined && (
				<div className="space-y-2 [&_ul]:list-inside [&_ul]:list-disc [&_h2]:font-semibold">
					<Markdown skipHtml disallowedElements={["img", "a"]} unwrapDisallowed>
						{previewText(content, title)}
					</Markdown>
				</div>
			)}
		</div>
	);
}

function previewText(content: string, title: string) {
	const body = splitFrontmatter(content)[1];
	const heading = body.match(/^\s*#\s+([^\r\n]+)(?:\r?\n|$)/);
	if (heading?.[1].trim() === title) return body.slice(heading[0].length);
	return body;
}
