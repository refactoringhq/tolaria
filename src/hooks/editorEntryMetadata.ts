import type { VaultEntry } from '../types'
import { extractMarkdownLinkDestinations, type MarkdownLinkDestination } from '../utils/markdownLinkDestinations'
import { countWords, extractOutgoingLinks, extractSnippet, splitFrontmatter } from '../utils/wikilinks'

export interface EditorEntryMetadataRequest {
  content: string
  includeSavedMetadata: boolean
  path: string
}

export type EditorEntryContentMetadata = Pick<
  VaultEntry,
  'modifiedAt' | 'outgoingLinks' | 'snippet' | 'wordCount'
>

/** Worker output: entry metadata plus Markdown link destinations still to resolve against the vault. */
export type EditorEntryMetadataResult = Partial<EditorEntryContentMetadata> & {
  markdownLinks?: MarkdownLinkDestination[]
}

export function deriveEditorEntryContentMetadata(
  request: EditorEntryMetadataRequest,
): EditorEntryMetadataResult & Pick<VaultEntry, 'outgoingLinks' | 'wordCount'> {
  const { content, includeSavedMetadata } = request
  const metadata: EditorEntryMetadataResult & Pick<VaultEntry, 'outgoingLinks' | 'wordCount'> = {
    outgoingLinks: content.includes('[[') ? extractOutgoingLinks(content) : [],
    markdownLinks: content.includes('](') ? extractMarkdownLinkDestinations(splitFrontmatter(content)[1]) : [],
    wordCount: countWords(content),
  }
  if (!includeSavedMetadata) return metadata

  return {
    ...metadata,
    snippet: extractSnippet(content),
    modifiedAt: Math.floor(Date.now() / 1000),
  }
}
