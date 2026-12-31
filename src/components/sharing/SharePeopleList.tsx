import { useState } from 'react'
import { useSharing } from '../../hooks/useSharing'
import { translate, type AppLocale } from '../../lib/i18n'
import { accessKindOf } from '../../lib/sharing/guestSeats'
import { ShareInvitationRow } from './ShareInvitationRow'
import { SharePersonRow } from './SharePersonRow'
import { invitationsFor, sharesFor } from './shareView'
import type { ShareInvite } from './useShareInvite'
import { useShareListActions } from './useShareListActions'

interface SharePeopleListProps {
  vaultId: string
  /** The note whose people are listed; null lists everyone in the vault. */
  notePath: string | null
  form: Pick<ShareInvite, 'say' | 'hush'>
  locale: AppLocale
}

/** Who was invited and who has access, with their role and a way to take it away (TOL-237, TOL-638). */
export function SharePeopleList({ vaultId, notePath, form, locale }: SharePeopleListProps) {
  const sharing = useSharing()
  const [now] = useState(() => Date.now())
  const actions = useShareListActions(vaultId, form)
  const invitations = invitationsFor(sharing.invitations, notePath)
  const shares = sharesFor(sharing.outgoing, notePath)
  const shared = { inVault: notePath === null, actions, locale }
  return (
    <section className="flex flex-col gap-2" aria-label={translate(locale, 'sharing.people.title')}>
      <h3 className="m-0 text-xs font-medium text-foreground">{translate(locale, 'sharing.people.title')}</h3>
      {invitations.length + shares.length === 0
        ? <p className="m-0 text-xs text-muted-foreground" data-testid="share-people-empty">{translate(locale, 'sharing.people.empty')}</p>
        : (
            <ul className="m-0 flex list-none flex-col gap-2 p-0" data-testid="share-people">
              {invitations.map((invitation) => <ShareInvitationRow key={invitation.id} invitation={invitation} now={now} {...shared} />)}
              {shares.map((share) => (
                <SharePersonRow key={share.id} share={share} kind={accessKindOf(sharing.outgoing, share.grantee.userId)} {...shared} />
              ))}
            </ul>
          )}
    </section>
  )
}
