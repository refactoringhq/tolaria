import {
	mobileDocumentBody,
	mobileDocumentWithBody,
	tiptapJsonToMobileMarkdown,
} from "../../workspace/mobileDocumentContent";

type NativeWysiwygDocumentSerializationInput = {
	currentContent: string;
	initialBodyHasContent: boolean;
	initialSerializedMarkdown?: string | null;
	isFirstSerialization: boolean;
	json: unknown;
	vaultRootUri?: string | null;
};

type NativeWysiwygDocumentSerializationResult = {
	content: string;
	markdown: string;
	skipped: boolean;
};

export function persistAcceptedNativeEditorSerialization(
	hasAcceptedEditorChange: boolean,
	persist: () => void,
): void {
	if (hasAcceptedEditorChange) persist();
}

export function nativeWysiwygDocumentContentFromJson({
	currentContent,
	initialBodyHasContent,
	initialSerializedMarkdown = null,
	isFirstSerialization,
	json,
	vaultRootUri = null,
}: NativeWysiwygDocumentSerializationInput): NativeWysiwygDocumentSerializationResult {
	const markdown = tiptapJsonToMobileMarkdown(json, { vaultRootUri });
	if (
		shouldSkipInitialEmptySerialization({
			initialBodyHasContent,
			isFirstSerialization,
			markdown,
		}) ||
		shouldSkipUnchangedInitialSerialization({
			currentContent,
			initialBodyHasContent,
			initialSerializedMarkdown,
			isFirstSerialization,
			markdown,
		})
	) {
		return { content: currentContent, markdown, skipped: true };
	}

	return {
		content: mobileDocumentWithBody(currentContent, `${markdown}\n`),
		markdown,
		skipped: false,
	};
}

function shouldSkipUnchangedInitialSerialization({
	currentContent,
	initialBodyHasContent,
	initialSerializedMarkdown,
	isFirstSerialization,
	markdown,
}: Pick<
	NativeWysiwygDocumentSerializationInput,
	| "currentContent"
	| "initialBodyHasContent"
	| "initialSerializedMarkdown"
	| "isFirstSerialization"
> & {
	markdown: string;
}): boolean {
	if (!isFirstSerialization || !initialBodyHasContent) return false;

	const normalizedMarkdown = normalizeInitialBodySpacing(markdown);
	if (
		initialSerializedMarkdown !== null &&
		initialSerializedMarkdown !== undefined &&
		normalizeInitialBodySpacing(initialSerializedMarkdown) === normalizedMarkdown
	) {
		return true;
	}

	return (
		normalizeInitialBodySpacing(mobileDocumentBody(currentContent)) ===
		normalizedMarkdown
	);
}

function normalizeInitialBodySpacing(value: string): string {
	return value
		.replace(/\r\n/gu, "\n")
		.replace(/^\n+/u, "")
		.replace(/\n+$/u, "");
}

export function nativeWysiwygShouldPublishMutationProof({
	mutationProbeEnabled,
	skipped,
}: {
	mutationProbeEnabled: boolean;
	skipped: boolean;
}): boolean {
	return mutationProbeEnabled && !skipped;
}

function shouldSkipInitialEmptySerialization({
	initialBodyHasContent,
	isFirstSerialization,
	markdown,
}: Pick<
	NativeWysiwygDocumentSerializationInput,
	"initialBodyHasContent" | "isFirstSerialization"
> & {
	markdown: string;
}): boolean {
	if (!isFirstSerialization) return false;
	if (!initialBodyHasContent) return false;
	return markdown.trim() === "";
}
