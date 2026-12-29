import { useSharing } from '../../hooks/useSharing'
import type { AppLocale } from '../../lib/i18n'
import { LINK_ROLES, type LinkRole } from '../../lib/sharing/shareLinksApi'
import { useShareLinkActions } from './useShareLinkActions'

/** What the link select offers: off, or one of the link roles. */
export type LinkChoice = LinkRole | 'off'

export const LINK_CHOICES: readonly LinkChoice[] = ['off', ...LINK_ROLES]

/** Only the choices the select offers; anything else is ignored. */
export function isLinkChoice(value: unknown): value is LinkChoice {
  return LINK_CHOICES.includes(value as LinkChoice)
}

export interface ShareLinkOptions {
  notePath: string
  noteTitle: string
  locale: AppLocale
}

/** The note's anyone-with-the-link permission (TOL-431): turn it on, change it, copy it, revoke it. */
export function useShareLink({ notePath, noteTitle, locale }: ShareLinkOptions) {
  const { links } = useSharing()
  const link = links.find((candidate) => candidate.scope === notePath) ?? null
  const { busy, feedback, set, turnOff, copy } = useShareLinkActions(locale)

  const choose = async (choice: unknown) => {
    if (!isLinkChoice(choice)) return
    if (choice !== 'off') await set({ path: notePath, title: noteTitle, role: choice })
    else if (link) await turnOff(link)
  }

  return { link, choice: (link?.role ?? 'off') as LinkChoice, busy, feedback, choose, copy }
}
