import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useHasNoVault } from '../../hooks/useAccount'
import { openPage } from '../../lib/account/accountPages'
import { translate, type AppLocale } from '../../lib/i18n'

interface AccessRevokedDialogProps {
  open: boolean
  onShowSharedWithMe: () => void
  /** A public link's visitor (TOL-431) has no account, so no "Shared with me" and no vault of their own. */
  linkVisitor?: boolean
  locale: AppLocale
}

function WayOut({ onShowSharedWithMe, locale }: Pick<AccessRevokedDialogProps, 'onShowSharedWithMe' | 'locale'>) {
  if (useHasNoVault()) {
    return (
      <DialogFooter>
        <Button type="button" onClick={() => openPage('/shared')} data-testid="access-revoked-shared-with-me">
          {translate(locale, 'sharing.sharedWithMe.title')}
        </Button>
      </DialogFooter>
    )
  }
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onShowSharedWithMe} data-testid="access-revoked-shared-with-me">
        {translate(locale, 'sharing.sharedWithMe.title')}
      </Button>
      <Button type="button" onClick={() => openPage('/')} data-testid="access-revoked-home">
        {translate(locale, 'sharing.sharedWithMe.myVault')}
      </Button>
    </DialogFooter>
  )
}

const keepOpen = (event: Event) => event.preventDefault()

/**
 * The owner took the share away while it was open (TOL-237). The page stops reconnecting and
 * says so; it cannot be dismissed into a vault it no longer shows.
 */
export function AccessRevokedDialog({ open, onShowSharedWithMe, linkVisitor = false, locale }: AccessRevokedDialogProps) {
  const description = linkVisitor ? 'sharing.revoked.linkDescription' : 'sharing.revoked.description'
  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={keepOpen}
        onPointerDownOutside={keepOpen}
        onInteractOutside={keepOpen}
        className="sm:max-w-sm"
        data-testid="access-revoked-dialog"
      >
        <DialogHeader>
          <DialogTitle>{translate(locale, 'sharing.revoked.title')}</DialogTitle>
          <DialogDescription>{translate(locale, description)}</DialogDescription>
        </DialogHeader>
        {!linkVisitor && <WayOut onShowSharedWithMe={onShowSharedWithMe} locale={locale} />}
      </DialogContent>
    </Dialog>
  )
}
