import { useEffect } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { translate, type AppLocale } from '../../lib/i18n'
import { refreshSharing } from '../../lib/sharing/sharingStore'
import { PublicLinksList } from './PublicLinksList'
import { ShareLinkSection } from './ShareLinkSection'
import { SharePeopleList } from './SharePeopleList'
import { ShareInviteForm } from './ShareInviteForm'
import { useShareInvite } from './useShareInvite'

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  vaultId: string
  /** The note the dialog was opened on; null shares the vault. */
  notePath: string | null
  noteTitle?: string
  locale: AppLocale
}

function ShareDialogBody({ vaultId, notePath, noteTitle = '', locale }: Omit<ShareDialogProps, 'open' | 'onOpenChange'>) {
  const form = useShareInvite({ vaultId, notePath, noteTitle, locale })
  const listedFor = form.scope === 'note' ? notePath : null
  return (
    <>
      <ShareInviteForm form={form} canShareNote={notePath !== null} locale={locale} />
      <SharePeopleList vaultId={vaultId} notePath={listedFor} form={form} locale={locale} />
      {listedFor
        ? <ShareLinkSection notePath={listedFor} noteTitle={noteTitle} locale={locale} />
        : <PublicLinksList locale={locale} />}
    </>
  )
}

/**
 * Invite people to a note as guests or to the entire vault as members, whether they have an account
 * or not (TOL-638), change their role or take it away (TOL-237), and share the note with anyone who
 * has its link (TOL-431). The vault's dialog lists the links of all its notes (TOL-674).
 */
export function ShareDialog({ open, onOpenChange, ...shared }: ShareDialogProps) {
  const { locale } = shared
  useEffect(() => {
    if (open) void refreshSharing()
  }, [open])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-md"
        data-testid="share-dialog"
      >
        <DialogHeader>
          <DialogTitle>{translate(locale, 'sharing.dialog.title')}</DialogTitle>
          <DialogDescription>{translate(locale, 'sharing.dialog.description')}</DialogDescription>
        </DialogHeader>
        {open && <ShareDialogBody {...shared} />}
      </DialogContent>
    </Dialog>
  )
}
