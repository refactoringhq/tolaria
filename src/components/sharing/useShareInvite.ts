import { useCallback, useState } from 'react'
import { useSharing } from '../../hooks/useSharing'
import { translate, type AppLocale, type TranslationKey } from '../../lib/i18n'
import { shareHeldBy } from '../../lib/sharing/guestSeats'
import type { SeatQuote } from '../../lib/sharing/invitationRecords'
import { type InviteOutcome, type InviteRequest, sendInvitation } from '../../lib/sharing/invitations'
import { isSharedRole } from '../../lib/sharing/shareListGuards'
import { parseInvitee, personLabel } from '../../lib/sharing/sharesApi'
import { trackShareInvited, trackShareInviteFailed, trackShareSeat } from '../../lib/sharing/sharingAnalytics'
import { getSharing, refreshSharing, rememberInvitation, rememberOutgoingShare } from '../../lib/sharing/sharingStore'
import type { SharedRole } from '../../lib/sharing/vaultAccess'
import { scopeKind, shareErrorKey, shareFailureCode } from './shareView'

export type ShareScopeChoice = 'note' | 'vault'

/** Only the two scopes the select offers; anything else is ignored. */
export function isShareScopeChoice(value: unknown): value is ShareScopeChoice {
  return value === 'note' || value === 'vault'
}

/** The line under the form: what happened last, to an invitation or in the list of people. */
export interface ShareFeedback {
  kind: 'error' | 'success'
  text: string
}

interface ShareInviteOptions {
  vaultId: string
  notePath: string | null
  noteTitle: string
  locale: AppLocale
}

type Say = (kind: ShareFeedback['kind'], key: TranslationKey, values?: Record<string, string>) => void

/** Puts what was shared or offered in the list, and answers what the owner reads about it. */
function settle(outcome: Exclude<InviteOutcome, { kind: 'seat' }>): TranslationKey {
  if (outcome.kind === 'shared') {
    rememberOutgoingShare(outcome.share)
    return outcome.sent ? 'sharing.invite.emailed' : 'sharing.invite.sent'
  }
  const { invitation, sent } = outcome
  const again = getSharing().invitations.some(({ id }) => id === invitation.id)
  rememberInvitation(invitation)
  if (sent) return again ? 'sharing.invitation.sentAgain' : 'sharing.invitation.sent'
  return invitation.email ? 'sharing.invitation.notEmailed' : 'sharing.invitation.github'
}

interface SenderOptions {
  offer: Omit<InviteRequest, 'invitee' | 'confirmSeat'>
  invitee: string
  say: Say
  onSent: () => void
  onPrice: (quote: SeatQuote) => void
}

/** Sends one invitation and says how it went; before a new member comes the price of their seat. */
function useInviteSender({ offer, invitee, say, onSent, onPrice }: SenderOptions) {
  const [pending, setPending] = useState(false)
  const send = async (confirmSeat: boolean) => {
    const address = parseInvitee(invitee)
    if (!address) return say('error', 'sharing.error.invalidInvitee')
    const scope = scopeKind(offer.path)
    setPending(true)
    try {
      const outcome = await sendInvitation({ ...offer, invitee: address, confirmSeat })
      if (outcome.kind === 'seat') return onPrice(outcome.quote)
      trackShareInvited(scope, offer.role, 'email' in address ? 'email' : 'github', outcome.kind)
      say('success', settle(outcome), { name: invitee.trim() })
      onSent()
      void refreshSharing()
    } catch (error) {
      const code = shareFailureCode(error)
      trackShareInviteFailed(scope, code)
      say('error', shareErrorKey(code))
    } finally {
      setPending(false)
    }
  }
  return { pending, send }
}

/** The role and the scope chosen; any value the selects do not offer is ignored. */
function useInviteChoices(notePath: string | null, onScope: () => void) {
  const [role, setRole] = useState<SharedRole>('editor')
  const [scope, setScope] = useState<ShareScopeChoice>(notePath ? 'note' : 'vault')
  const chooseRole = useCallback((next: unknown) => {
    if (isSharedRole(next)) setRole(next)
  }, [])
  const chooseScope = useCallback((next: unknown) => {
    if (!isShareScopeChoice(next)) return
    setScope(next)
    onScope()
  }, [onScope])
  return { role, chooseRole, scope, chooseScope }
}

/**
 * The invitation form of the share dialog: who, which role, the note (a free guest) or the
 * entire vault (a member, after the owner has seen what the seat costs) (TOL-237, TOL-431, TOL-638).
 */
export function useShareInvite({ vaultId, notePath, noteTitle, locale }: ShareInviteOptions) {
  const sharing = useSharing()
  const [invitee, setInvitee] = useState('')
  const [quote, setQuote] = useState<SeatQuote | null>(null)
  const [feedback, setFeedback] = useState<ShareFeedback | null>(null)
  const startOver = useCallback(() => {
    setQuote(null)
    setFeedback(null)
  }, [])
  const { role, chooseRole, scope, chooseScope } = useInviteChoices(notePath, startOver)
  const path = scope === 'note' ? notePath : null

  const say: Say = (kind, key, values) => setFeedback({ kind, text: translate(locale, key, values) })
  const hush = () => setFeedback(null)
  const { pending, send } = useInviteSender({
    offer: { vaultId, role, path, title: noteTitle },
    invitee,
    say,
    onSent: () => setInvitee(''),
    onPrice: (price) => {
      trackShareSeat('prompted')
      setQuote(price)
    },
  })

  const invite = async () => {
    hush()
    const held = shareHeldBy(sharing.outgoing, invitee, path)
    if (held) return say('success', 'sharing.people.hasAccess', { name: personLabel(held.grantee) })
    await send(false)
  }
  const confirmSeat = async () => {
    setQuote(null)
    trackShareSeat('confirmed')
    await send(true)
  }
  const cancelSeat = () => {
    setQuote(null)
    trackShareSeat('cancelled')
    say('success', 'sharing.seat.cancelled')
  }
  const editInvitee = (value: string) => {
    setInvitee(value)
    startOver()
  }

  return {
    invitee, editInvitee, role, setRole: chooseRole, scope, setScope: chooseScope, pending, feedback, say, hush, invite,
    quote, confirmSeat, cancelSeat, seats: sharing.seats, outgoing: sharing.outgoing,
  }
}

export type ShareInvite = ReturnType<typeof useShareInvite>
