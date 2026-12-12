import { useEffect } from 'react'
import type { VaultEntry } from '../types'
import { publishMarkdownLinkVault } from '../utils/markdownNoteLinkTargets'

/** Keeps the editor's live Markdown-link resolution pointed at the open vault's notes. */
export function useMarkdownLinkVault(entries: readonly VaultEntry[], defaultRoot: string): void {
  useEffect(() => {
    publishMarkdownLinkVault({ defaultRoot, entries })
  }, [defaultRoot, entries])
  useEffect(() => () => publishMarkdownLinkVault(null), [])
}
