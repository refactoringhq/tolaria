import {
  publishedMarkdownLinkVault,
  resolveMarkdownLinkTargets,
  type MarkdownLinkVault,
} from '../utils/markdownNoteLinkTargets'
import type { EditorEntryContentMetadata, EditorEntryMetadataResult } from './editorEntryMetadata'

/**
 * Folds the worker's Markdown link destinations into `outgoingLinks`, so a
 * typed `[label](note.md)` reaches Backlinks on the same idle sync as a `[[wikilink]]`.
 */
export function withMarkdownNoteLinks(
  result: EditorEntryMetadataResult,
  sourcePath: string,
  vault: MarkdownLinkVault | null = publishedMarkdownLinkVault(),
): Partial<EditorEntryContentMetadata> {
  const { markdownLinks = [], ...metadata } = result
  if (markdownLinks.length === 0 || !vault) return metadata

  const markdownTargets = resolveMarkdownLinkTargets(markdownLinks, sourcePath, vault)
  if (markdownTargets.length === 0) return metadata
  return { ...metadata, outgoingLinks: [...new Set([...(metadata.outgoingLinks ?? []), ...markdownTargets])].sort() }
}
