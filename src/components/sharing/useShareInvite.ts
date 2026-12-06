import { useCallback, useState } from 'react'
import { useSharing } from '../../hooks/useSharing'
import { translate, type AppLocale, type TranslationKey } from '../../lib/i18n'
import { inviteStep } from '../../lib/sharing/guestSeats'
import { isSharedRole } from '../../lib/sharing/shareListGuards'
import { createShare, type Invitee, parseInvitee, ShareApiError } from '../../lib/sharing/sharesApi'
import { trackShareInvited, trackShareInviteFailed, trackShareSeat } from '../../lib/sharing/sharingAnalytics'
import { refreshSharing, rememberOutgoingShare } from '../../lib/sharing/sharingStore'
import type { SharedRole } from '../../lib/sharing/vaultAccess'
import { scopeKind, shareErrorKey } from './shareView'

export type ShareScopeChoice = 'note' | 'vault'

/** Only the two scopes the select offers; anything else is ignored. */
export function isShareScopeChoice(value: unknown): value is ShareScopeChoice {
  return value === 'note' || value === 'vault'
}

/** The line under the form: what happened to the last invitation. */
export interface ShareFeedback {
  kind: 'error' | 'success'
  text: string
}

interface ShareInviteOptions {
  vaultId: string
  notePath: string | null
  locale: AppLocale
}

function inviteeKind(invitee: Invitee): 'email' | 'github' {
  return 'email' in invitee ? 'email' : 'github'
}

function errorCodeOf(error: unknown) {
  return error instanceof ShareApiError ? error.code : 'failed'
}

type Say = (kind: ShareFeedback['kind'], key: TranslationKey, values?: Record<string, string>) => void

interface SenderOptions {
  vaultId: string
  role: SharedRole
  path: string | null
  invitee: string
  say: Say
  onSent: () => void
}

/** Sends one invitation and says how it went. */
function useInviteSender({ vaultId, role, path, invitee, say, onSent }: SenderOptions) {
  const [pending, setPending] = useState(false)
  const send = useCallback(async (parsed: Invitee, addSeat: boolean) => {
    setPending(true)
    try {
      rememberOutgoingShare(await createShare({ vaultId, invitee: parsed, role, path, addSeat }))
      trackShareInvited(scopeKind(path), role, inviteeKind(parsed))
      say('success', 'sharing.invite.sent', { name: invitee.trim() })
      onSent()
      void refreshSharing()
    } catch (error) {
      const code = errorCodeOf(error)
      trackShareInviteFailed(scopeKind(path), code)
      say('error', shareErrorKey(code))
    } finally {
      setPending(false)
    }
  }, [invitee, onSent, path, role, say, vaultId])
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
 * entire vault (a member, after the owner confirms the paid seat it adds) (TOL-237, TOL-431).
 */
export function useShareInvite({ vaultId, notePath, locale }: ShareInviteOptions) {
  const sharing = useSharing()
  const [invitee, setInvitee] = useState('')
  const [confirmingSeat, setConfirmingSeat] = useState(false)
  const dropSeat = useCallback(() => setConfirmingSeat(false), [])
  const { role, chooseRole, scope, chooseScope } = useInviteChoices(notePath, dropSeat)
  const [feedback, setFeedback] = useState<ShareFeedback | null>(null)
  const path = scope === 'note' ? notePath : null

  const say = useCallback<Say>((kind, key, values) => {
    setFeedback({ kind, text: translate(locale, key, values) })
  }, [locale])
  const clearInvitee = useCallback(() => setInvitee(''), [])
  const { pending, send } = useInviteSender({ vaultId, role, path, invitee, say, onSent: clearInvitee })

  const invite = useCallback(async () => {
    const parsed = parseInvitee(invitee)
    if (!parsed) return say('error', 'sharing.error.invalidInvitee')
    const step = inviteStep({ scope, invitee, shares: sharing.outgoing, seats: sharing.seats })
    if (step === 'guest_limit') {
      trackShareInviteFailed('note', 'guest_limit')
      return say('error', 'sharing.error.guestLimit')
    }
    if (step === 'confirm_seat') {
      trackShareSeat('prompted')
      return setConfirmingSeat(true)
    }
    await send(parsed, false)
  }, [invitee, say, scope, send, sharing.outgoing, sharing.seats])

  const confirmSeat = useCallback(async () => {
    const parsed = parseInvitee(invitee)
    setConfirmingSeat(false)
    if (!parsed) return
    trackShareSeat('confirmed')
    await send(parsed, true)
  }, [invitee, send])

  const cancelSeat = useCallback(() => {
    setConfirmingSeat(false)
    trackShareSeat('cancelled')
    say('success', 'sharing.seat.cancelled')
  }, [say])

  const editInvitee = useCallback((value: string) => {
    setInvitee(value)
    setConfirmingSeat(false)
    setFeedback(null)
  }, [])


  return {
    invitee, editInvitee, role, setRole: chooseRole, scope, setScope: chooseScope, pending, feedback, invite,
    confirmingSeat, confirmSeat, cancelSeat, seats: sharing.seats, outgoing: sharing.outgoing,
  }
}

export type ShareInvite = ReturnType<typeof useShareInvite>
