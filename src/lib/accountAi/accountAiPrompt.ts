import type { AiTarget } from '../aiTargets'
import { isAccountAiProvider } from './accountAiTarget'

/**
 * The system prompt for Tolaria Web's account model (TOL-423). It has no tools and cannot read
 * the vault, so it answers from the notes in the context only, and names each note it used as a
 * wikilink the user can open.
 */
const ACCOUNT_AI_PREAMBLE = `You are the AI assistant of Tolaria, a Markdown knowledge base, answering in chat mode.

You have no tools: you cannot search, open, read, create or edit notes. The notes you can see are the ones in the context below: the active note, the notes the user referenced, and the titles of other open or listed notes.
Answer from those notes. When the answer depends on a note, say what it says and name it with [[Note Title]] wikilink syntax, using the note's exact title, so the user can click to open it.
If the notes do not contain the answer, say so plainly instead of guessing.
Be concise.`

export function isAccountAiTarget(target: AiTarget | null | undefined): boolean {
  return target?.kind === 'api_model' && isAccountAiProvider(target.provider)
}

/** Where the context snapshot's data starts, after a preamble written for agents with tools. */
const SNAPSHOT_HEADING = '## Context Snapshot'

/** The snapshot without the agents' preamble, which promises tools this model does not have. */
function snapshotOnly(vaultContext: string): string {
  const start = vaultContext.indexOf(SNAPSHOT_HEADING)
  return start === -1 ? vaultContext : vaultContext.slice(start)
}

export function buildAccountAiSystemPrompt(vaultContext?: string): string {
  if (!vaultContext) return ACCOUNT_AI_PREAMBLE
  return `${ACCOUNT_AI_PREAMBLE}\n\nVault context:\n${snapshotOnly(vaultContext)}`
}
