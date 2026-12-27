import { useCallback, useState } from 'react'
import { useSharing } from '../../hooks/useSharing'
import { translate, type AppLocale, type TranslationKey } from '../../lib/i18n'
import { LINK_ROLES, type LinkRole, revokeShareLink, setShareLink, type ShareLink } from '../../lib/sharing/shareLinksApi'
import { ShareApiError } from '../../lib/sharing/sharesApi'
import { trackShareLinkCopied, trackShareLinkRevoked, trackShareLinkSet } from '../../lib/sharing/sharingAnalytics'
import { forgetShareLink, rememberShareLink } from '../../lib/sharing/sharingStore'
import { writeClipboardText } from '../../utils/clipboardText'
import type { ShareFeedback } from './useShareInvite'
import { shareErrorKey } from './shareView'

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

function errorKey(error: unknown): TranslationKey {
  return shareErrorKey(error instanceof ShareApiError ? error.code : 'failed')
}

async function applyChoice(options: ShareLinkOptions, link: ShareLink | null, choice: LinkChoice): Promise<TranslationKey | null> {
  if (choice !== 'off') {
    rememberShareLink(await setShareLink({ path: options.notePath, title: options.noteTitle, role: choice }))
    trackShareLinkSet(choice)
    return null
  }
  if (!link) return null
  await revokeShareLink(link.id)
  forgetShareLink(link.id)
  trackShareLinkRevoked()
  return 'sharing.link.revoked'
}

/** The note's anyone-with-the-link permission (TOL-431): turn it on, change it, copy it, revoke it. */
export function useShareLink(options: ShareLinkOptions) {
  const { notePath, locale } = options
  const sharing = useSharing()
  const link = sharing.links.find((candidate) => candidate.scope === notePath) ?? null
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<ShareFeedback | null>(null)

  const say = useCallback((kind: ShareFeedback['kind'], key: TranslationKey) => {
    setFeedback({ kind, text: translate(locale, key) })
  }, [locale])

  const choose = useCallback(async (choice: unknown) => {
    if (!isLinkChoice(choice)) return
    setBusy(true)
    setFeedback(null)
    try {
      const done = await applyChoice(options, link, choice)
      if (done) say('success', done)
    } catch (error) {
      say('error', errorKey(error))
    } finally {
      setBusy(false)
    }
  }, [link, options, say])

  const copy = useCallback(async () => {
    if (!link) return
    try {
      await writeClipboardText(link.url)
      trackShareLinkCopied(link.role)
      say('success', 'sharing.link.copied')
    } catch {
      say('error', 'sharing.error.failed')
    }
  }, [link, say])

  return { link, choice: (link?.role ?? 'off') as LinkChoice, busy, feedback, choose, copy }
}

export type ShareLinkControl = ReturnType<typeof useShareLink>
