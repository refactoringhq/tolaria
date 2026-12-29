import {
	type CSSProperties,
	type ReactNode,
	useCallback,
	useMemo,
} from "react";
import { useLoaded } from "../../hooks/useLoaded";
import { useEditorTheme } from "../../hooks/useTheme";
import { preprocessWikilinks } from "../../utils/chatWikilinks";
import { splitFrontmatter } from "../../utils/wikilinks";
import { MarkdownContent } from "../MarkdownContent";
import { richEditorFileUrlResolver } from "../richEditorFileUrl";
import "./DeletedNoteText.css";

const WEB_ADDRESS = /^https?:/i;
const PICTURE_ADDRESS = /^(?:https?:|blob:|data:image\/)/i;

/** Links to the web work. One to another note would leave the list, so it only looks like one. */
function NoteLink({ href, children }: { href?: string; children?: ReactNode }) {
	if (href && WEB_ADDRESS.test(href)) {
		return (
			<a href={href} target="_blank" rel="noopener noreferrer">
				{children}
			</a>
		);
	}
	return <span className={href ? "link" : "wikilink"}>{children}</span>;
}

/** A picture of the vault or the web; its description where there is none to show. */
function NoteImage({ src = "", alt = "" }: { src?: string; alt?: string }) {
	const load = useCallback(async () => {
		const address = await (richEditorFileUrlResolver()?.(src) ?? src);
		if (!PICTURE_ADDRESS.test(address)) throw new Error("No such picture");
		return address;
	}, [src]);
	const picture = useLoaded(load, 0);
	if (picture?.status === "ready") return <img src={picture.value} alt={alt} />;
	return picture?.status === "failed" ? alt : null;
}

const NOTE_PARTS = { a: NoteLink, img: NoteImage };

/** A note's text to read, set like in the editor. */
export function DeletedNoteText({ content }: { content: string }) {
	const { cssVars } = useEditorTheme();
	const text = useMemo(() => {
		const [, body] = splitFrontmatter(content);
		return preprocessWikilinks(body);
	}, [content]);
	return (
		<div className="editor-scroll-area" style={cssVars as CSSProperties}>
			<div className="editor-content-wrapper deleted-note__text" dir="auto">
				<MarkdownContent content={text} components={NOTE_PARTS} />
			</div>
		</div>
	);
}
