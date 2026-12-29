/* eslint-disable react-refresh/only-export-components -- module-level schema, not a component file */
import {
	audioParse,
	BlockNoteSchema,
	createAudioBlockConfig,
	createCodeBlockSpec,
	createStyleSpec,
	createVideoBlockConfig,
	defaultInlineContentSpecs,
	videoParse,
} from "@blocknote/core";
import {
	AudioBlock,
	AudioToExternalHTML,
	createReactBlockSpec,
	createReactInlineContentSpec,
	VideoBlock,
	VideoToExternalHTML,
} from "@blocknote/react";
import type { ViewMutationRecord } from "@tiptap/pm/view";
import {
	type ComponentProps,
	type KeyboardEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { keepUnlabeledCodeBlocks } from "../utils/codeBlockLanguage";
import { HTML_BLOCK_TYPE as EMBEDDED_BLOCK_TYPE } from "../utils/htmlBlockMarkdown";
import { MARKDOWN_HIGHLIGHT_STYLE } from "../utils/markdownHighlightMarkdown";
import {
	MATH_BLOCK_TYPE,
	MATH_INLINE_TYPE,
	renderMathToHtml,
} from "../utils/mathMarkdown";
import { useExternalMediaPreview } from "../utils/mediaPreviewRuntime";
import {
	MERMAID_BLOCK_TYPE,
	mermaidMarkdownCodec,
} from "../utils/mermaidMarkdown";
import {
	TLDRAW_BLOCK_TYPE,
	TLDRAW_DEFAULT_HEIGHT,
} from "../utils/tldrawMarkdown";
import { CalloutBlockSpec } from "./CalloutBlock";
import { createTolariaCodeBlockOptions } from "./codeBlockOptions";
import { dispatchRichEditorExternalChange } from "./editorExternalChangeEvents";
import {
	readCodecPreElement,
	readEmbeddedPreElement,
} from "./embeddedBlockParsing";
import { HtmlBlock } from "./HtmlBlock";
import { MermaidDiagram } from "./MermaidDiagram";
import {
	isStaleBlockReferenceError,
	reportRecoveredEditorTransformError,
} from "./richEditorTransformErrorRecoveryExtension";
import { SafeHtmlSpan } from "./SafeMarkup";
import { TldrawBlockView } from "./TldrawBlockView";
import { tolariaFileBlock } from "./tolariaFileBlockSpec";
import { tolariaImageBlock } from "./tolariaImageBlockSpec";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { WikilinkInline } from "./WikilinkInline";

type AudioBlockProps = ComponentProps<typeof AudioBlock>;
type VideoBlockProps = ComponentProps<typeof VideoBlock>;
type MediaBlockPreviewProps = {
	block: {
		props: {
			showPreview: boolean;
		};
	};
};

export const WikiLink = createReactInlineContentSpec(
	{
		type: "wikilink" as const,
		propSchema: {
			target: { default: "" },
		},
		content: "none",
	},
	{
		render: (props) => (
			<WikilinkInline target={props.inlineContent.props.target} />
		),
	},
);

function MathRender({
	latex,
	displayMode,
}: {
	latex: string;
	displayMode: boolean;
}) {
	const source = displayMode ? `$$\n${latex}\n$$` : `$${latex}$`;
	return (
		<SafeHtmlSpan
			aria-label={`Math: ${latex}`}
			className={displayMode ? "math math--block" : "math math--inline"}
			data-latex={latex}
			markup={renderMathToHtml({ latex, displayMode })}
			role="img"
			title={source}
		/>
	);
}

type MathBlockEditorProps = {
	block: {
		id: string;
		props: {
			latex: string;
		};
	};
	editor: {
		domElement?: EventTarget | null;
		focus?: () => void;
		updateBlock: (
			blockId: string,
			update: { props: { latex: string } },
		) => void;
	};
};

function stopMathEditorEvent(event: { stopPropagation: () => void }) {
	event.stopPropagation();
}

function isCommandModifierPressed(
	event: KeyboardEvent<HTMLTextAreaElement>,
): boolean {
	return event.metaKey || event.ctrlKey;
}

function isCommitMathEditShortcut(
	event: KeyboardEvent<HTMLTextAreaElement>,
): boolean {
	return event.key === "Enter" && isCommandModifierPressed(event);
}

function updateMathBlockLatexSafely(
	editor: MathBlockEditorProps["editor"],
	blockId: string,
	latex: string,
) {
	try {
		editor.updateBlock(blockId, { props: { latex } });
		return true;
	} catch (error) {
		if (!isStaleBlockReferenceError(error)) throw error;

		reportRecoveredEditorTransformError("stale_block_reference", error);
		return false;
	}
}

export function MathBlockEditor({ block, editor }: MathBlockEditorProps) {
	const currentLatex = block.props.latex;
	const editingSessionRef = useRef(false);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const [draftLatex, setDraftLatex] = useState(currentLatex);
	const [editing, setEditing] = useState(false);

	useEffect(() => {
		if (!editing) return;
		textareaRef.current?.focus();
		textareaRef.current?.select();
	}, [editing]);

	const startEditing = (event: {
		preventDefault: () => void;
		stopPropagation: () => void;
	}) => {
		event.preventDefault();
		event.stopPropagation();
		setDraftLatex(currentLatex);
		editingSessionRef.current = true;
		setEditing(true);
	};

	const finishEditing = () => {
		if (!editingSessionRef.current) return;
		editingSessionRef.current = false;
		setEditing(false);
		if (draftLatex !== currentLatex) {
			const updated = updateMathBlockLatexSafely(editor, block.id, draftLatex);
			if (updated)
				dispatchRichEditorExternalChange(
					editor,
					editor.domElement ?? undefined,
				);
		}
		editor.focus?.();
	};

	const cancelEditing = () => {
		if (!editingSessionRef.current) return;
		editingSessionRef.current = false;
		setDraftLatex(currentLatex);
		setEditing(false);
		editor.focus?.();
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			cancelEditing();
			return;
		}

		if (isCommitMathEditShortcut(event)) {
			event.preventDefault();
			event.stopPropagation();
			finishEditing();
		}
	};

	if (editing) {
		return (
			<div className="math-block-shell math-block-shell--editing">
				<div contentEditable={false}>
					<Textarea
						ref={textareaRef}
						aria-label={`Math: ${currentLatex}`}
						className="math-block-source min-h-24 font-mono text-sm selection:bg-[var(--colors-selection)] selection:text-[var(--colors-text)] focus-visible:ring-0"
						value={draftLatex}
						onBlur={finishEditing}
						onChange={(event) => setDraftLatex(event.target.value)}
						onKeyDown={handleKeyDown}
						onMouseDown={stopMathEditorEvent}
					/>
				</div>
			</div>
		);
	}

	return (
		<Button
			type="button"
			variant="ghost"
			className="math-block-shell h-auto min-h-9"
			onDoubleClick={startEditing}
		>
			<MathRender latex={currentLatex} displayMode />
		</Button>
	);
}

export const MathInline = createReactInlineContentSpec(
	{
		type: MATH_INLINE_TYPE,
		propSchema: {
			latex: { default: "" },
		},
		content: "none",
	},
	{
		render: (props) => (
			<MathRender latex={props.inlineContent.props.latex} displayMode={false} />
		),
	},
);

const MathBlock = createReactBlockSpec(
	{
		type: MATH_BLOCK_TYPE,
		propSchema: {
			latex: { default: "" },
		},
		content: "none",
	},
	{
		render: (props) => (
			<MathBlockEditor block={props.block} editor={props.editor} />
		),
	},
);

const MermaidBlock = createReactBlockSpec(
	{
		type: MERMAID_BLOCK_TYPE,
		propSchema: {
			source: { default: "" },
			diagram: { default: "" },
		},
		content: "none",
	},
	{
		runsBefore: ["codeBlock"],
		parse: (element) =>
			readCodecPreElement<{ source: string; diagram: string }>(element, {
				language: "mermaid",
				codec: mermaidMarkdownCodec,
			}),
		render: (props) => (
			<MermaidDiagram
				diagram={props.block.props.diagram}
				source={props.block.props.source}
			/>
		),
	},
);

export function mediaBlockPropsForPreviewRuntime<
	T extends MediaBlockPreviewProps,
>(props: T, externalMediaPreview: boolean): T {
	if (!externalMediaPreview) return props;

	return {
		...props,
		block: {
			...props.block,
			props: {
				...props.block.props,
				showPreview: false,
			},
		},
	};
}

export function TolariaAudioBlock(props: AudioBlockProps) {
	const externalMediaPreview = useExternalMediaPreview();
	return (
		<AudioBlock
			{...mediaBlockPropsForPreviewRuntime(props, externalMediaPreview)}
		/>
	);
}

export function TolariaVideoBlock(props: VideoBlockProps) {
	const externalMediaPreview = useExternalMediaPreview();
	return (
		<VideoBlock
			{...mediaBlockPropsForPreviewRuntime(props, externalMediaPreview)}
		/>
	);
}

const AudioBlockSpec = createReactBlockSpec(
	createAudioBlockConfig,
	(config) => ({
		render: TolariaAudioBlock,
		parse: audioParse(config),
		toExternalHTML: AudioToExternalHTML,
		runsBefore: ["file"],
	}),
);

const VideoBlockSpec = createReactBlockSpec(
	createVideoBlockConfig,
	(config) => ({
		render: TolariaVideoBlock,
		parse: videoParse(config),
		toExternalHTML: VideoToExternalHTML,
		runsBefore: ["file"],
	}),
);

const TldrawBlock = createReactBlockSpec(
	{
		type: TLDRAW_BLOCK_TYPE,
		propSchema: {
			boardId: { default: "" },
			height: { default: TLDRAW_DEFAULT_HEIGHT },
			snapshot: { default: "{}" },
			width: { default: "" },
		},
		content: "none",
	},
	{
		runsBefore: ["codeBlock"],
		meta: { selectable: false },
		render: (props) => (
			<TldrawBlockView block={props.block} editor={props.editor} />
		),
	},
);

const embeddedBlockConfig = {
	type: EMBEDDED_BLOCK_TYPE,
	propSchema: {
		height: { default: "320" },
		html: { default: "" },
		scripts: { default: "blocked" },
	},
	content: "none",
} as const;

const EmbeddedBlockSpec = createReactBlockSpec(embeddedBlockConfig, {
	runsBefore: ["codeBlock"],
	meta: { selectable: false },
	parse: readEmbeddedPreElement,
	render: (props) => <HtmlBlock block={props.block} editor={props.editor} />,
});

function languageControlMutation(mutation: ViewMutationRecord): boolean {
	return (
		mutation.type !== "selection" &&
		mutation.target instanceof Element &&
		mutation.target.closest(
			'.bn-block-content[data-content-type="codeBlock"] > div[contenteditable="false"]',
		) !== null
	);
}

const codeBlock = keepUnlabeledCodeBlocks(
	createCodeBlockSpec(createTolariaCodeBlockOptions()),
);
const renderCodeBlock = codeBlock.implementation.render;
codeBlock.implementation.render = function (block, editor) {
	const view = renderCodeBlock.call(this, block, editor);
	return {
		...view,
		ignoreMutation: (mutation) =>
			languageControlMutation(mutation) ||
			view.ignoreMutation?.(mutation) === true,
	};
};
const audioBlock = AudioBlockSpec();
const embeddedBlock = EmbeddedBlockSpec();
const mathBlock = MathBlock();
const mermaidBlock = MermaidBlock();
const tldrawBlock = TldrawBlock();
const videoBlock = VideoBlockSpec();

const calloutBlock = CalloutBlockSpec();

function markdownHighlightElement(): {
	dom: HTMLElement;
	contentDOM: HTMLElement;
} {
	const mark = document.createElement("mark");
	mark.className = "markdown-highlight";
	return { dom: mark, contentDOM: mark };
}

const MarkdownHighlightStyle = createStyleSpec(
	{
		type: MARKDOWN_HIGHLIGHT_STYLE,
		propSchema: "boolean",
	},
	{
		render: markdownHighlightElement,
		toExternalHTML: () => markdownHighlightElement(),
		parse: (element) => (element.tagName === "MARK" ? true : undefined),
	},
);

export const schema = BlockNoteSchema.create({
	inlineContentSpecs: {
		...defaultInlineContentSpecs,
		wikilink: WikiLink,
		mathInline: MathInline,
	},
}).extend({
	styleSpecs: {
		[MARKDOWN_HIGHLIGHT_STYLE]: MarkdownHighlightStyle,
	},
	blockSpecs: {
		audio: audioBlock,
		file: tolariaFileBlock,
		image: tolariaImageBlock,
		calloutBlock,
		[EMBEDDED_BLOCK_TYPE]: embeddedBlock,
		mathBlock,
		mermaidBlock,
		tldrawBlock,
		codeBlock,
		video: videoBlock,
	},
});
