import {
	createReactBlockSpec,
	type ReactCustomBlockRenderProps,
} from "@blocknote/react";
import { useAppLocale } from "../hooks/useAppPreferences";
import { translate } from "../lib/i18n";
import { trackEvent } from "../lib/telemetry";
import {
	type ObsidianCalloutType,
	resolveCalloutDefinition,
} from "../utils/calloutCatalog";
import { CALLOUT_BLOCK_TYPE, calloutHeading } from "../utils/calloutMarkdown";
import { CalloutStylePicker } from "./CalloutStylePicker";
import "./CalloutBlock.css";

const CALLOUT_BLOCK_CONFIG = {
	type: CALLOUT_BLOCK_TYPE,
	propSchema: {
		calloutType: { default: "note" },
		title: { default: "" },
	},
	content: "inline",
} as const;

type CalloutBlockViewProps = ReactCustomBlockRenderProps<
	typeof CALLOUT_BLOCK_TYPE,
	typeof CALLOUT_BLOCK_CONFIG.propSchema,
	"inline"
>;

interface CalloutBlockProps {
	calloutType: string;
	title: string;
}

export interface CalloutBlockEditor {
	updateBlock: (
		blockId: string,
		update: { props: CalloutBlockProps; type: typeof CALLOUT_BLOCK_TYPE },
	) => unknown;
}

interface CalloutBlockComponentProps {
	block: { id: string; props: CalloutBlockProps };
	contentRef: CalloutBlockViewProps["contentRef"];
	editor: CalloutBlockEditor;
}

export function CalloutBlock({
	block,
	contentRef,
	editor,
}: CalloutBlockComponentProps) {
	const locale = useAppLocale();
	const { calloutType, title } = block.props;
	const definition = resolveCalloutDefinition({ type: calloutType });
	const heading = calloutHeading(
		calloutType,
		title,
		translate(locale, "editor.callout.defaultHeading"),
	);

	const changeStyle = (type: ObsidianCalloutType) => {
		if (type === definition.type) return;
		editor.updateBlock(block.id, {
			props: { calloutType: type, title },
			type: CALLOUT_BLOCK_TYPE,
		});
		trackEvent("editor_callout_style_changed", { type });
	};

	return (
		<aside
			className={`tolaria-callout tolaria-callout--${definition.family}`}
			data-callout-type={calloutType}
		>
			<div className="tolaria-callout__header" contentEditable={false}>
				<CalloutStylePicker
					calloutType={calloutType}
					locale={locale}
					onSelect={changeStyle}
				/>
				<span>{heading}</span>
			</div>
			<div ref={contentRef} className="tolaria-callout__body" />
		</aside>
	);
}

function CalloutBlockView({
	block,
	contentRef,
	editor,
}: CalloutBlockViewProps) {
	return <CalloutBlock block={block} contentRef={contentRef} editor={editor} />;
}

export const CalloutBlockSpec = createReactBlockSpec(CALLOUT_BLOCK_CONFIG, {
	render: CalloutBlockView,
});
