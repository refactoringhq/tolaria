import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useHasNoVault } from '../../hooks/useAccount'
import { useSharing } from '../../hooks/useSharing'
import { translate, type AppLocale } from '../../lib/i18n'
import { showsOthersVault } from '../../lib/sharing/sharedVaultLocation'
import { refreshSharing } from '../../lib/sharing/sharingStore'
import { sharedRowsOf } from '../shared-notes/sharedRows'
import { IncomingShareRow } from './IncomingShareRow'

interface SharedWithMeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Opens the share dialog for the user's own vault; absent when they have none to share. */
  onShareVault?: () => void
  locale: AppLocale
}

function IncomingShares({ locale }: { locale: AppLocale }) {
  const { incoming } = useSharing()
  if (incoming.length === 0) {
    return <p className="m-0 text-sm text-muted-foreground" data-testid="shared-with-me-empty">{translate(locale, 'sharing.sharedWithMe.empty')}</p>
  }
  const rows = sharedRowsOf({ shares: incoming, entries: [], vaultId: null, locale })
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="shared-with-me-list">
      {rows.map((row) => <IncomingShareRow key={row.share.id} row={row} locale={locale} />)}
    </ul>
  )
}

function SharedWithMeFooter({ onShareVault, locale }: Pick<SharedWithMeDialogProps, 'onShareVault' | 'locale'>) {
  const inSharedVault = showsOthersVault()
  const hasNoVault = useHasNoVault()
  if (inSharedVault ? hasNoVault : !onShareVault) return null
  return (
    <DialogFooter>
      {inSharedVault
        ? <Button type="button" variant="outline" onClick={() => window.location.assign('/')} data-testid="shared-with-me-home">{translate(locale, 'sharing.sharedWithMe.myVault')}</Button>
        : <Button type="button" variant="outline" onClick={onShareVault} data-testid="shared-with-me-share-vault">{translate(locale, 'sharing.sharedWithMe.shareVault')}</Button>}
    </DialogFooter>
  )
}

/** What other people shared with the user, to open in the shell (TOL-237) or to give up (TOL-675). */
export function SharedWithMeDialog({ open, onOpenChange, onShareVault, locale }: SharedWithMeDialogProps) {
  useEffect(() => {
    if (open) void refreshSharing()
  }, [open])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-md" data-testid="shared-with-me-dialog">
        <DialogHeader>
          <DialogTitle>{translate(locale, 'sharing.sharedWithMe.title')}</DialogTitle>
          <DialogDescription>{translate(locale, 'sharing.sharedWithMe.description')}</DialogDescription>
        </DialogHeader>
        <IncomingShares locale={locale} />
        <SharedWithMeFooter onShareVault={onShareVault} locale={locale} />
      </DialogContent>
    </Dialog>
  )
}
