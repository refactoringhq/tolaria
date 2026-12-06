import { Button } from '@/components/ui/button'
import { guestPlaces } from '../../lib/sharing/guestSeats'
import { translate, type AppLocale } from '../../lib/i18n'
import type { ShareInvite } from './useShareInvite'

interface NoticeProps {
  form: ShareInvite
  locale: AppLocale
}

/**
 * Under the scope choice (TOL-431): the entire vault makes a member, which takes a paid seat;
 * this note makes a free guest, and says how many of the guest places are used.
 */
export function ShareAccessNote({ form, locale }: NoticeProps) {
  if (form.scope === 'vault') {
    return <p className="m-0 text-xs text-muted-foreground" data-testid="share-access-note">{translate(locale, 'sharing.access.member')}</p>
  }
  const places = guestPlaces(form.seats, form.outgoing)
  const values = { count: String(places.used), cap: String(places.cap) }
  const key = places.full ? 'sharing.access.guestFull' : 'sharing.access.guest'
  return (
    <p
      className={places.full ? 'm-0 text-xs text-[var(--accent-orange-text)]' : 'm-0 text-xs text-muted-foreground'}
      data-testid="share-access-note"
      data-full={places.full || undefined}
    >
      {translate(locale, key, values)}
    </p>
  )
}

function seatText(form: ShareInvite, locale: AppLocale): string {
  const name = form.invitee.trim()
  if (!form.seats) return translate(locale, 'sharing.seat.body', { name })
  const seats = form.seats.paidSeats
  return translate(locale, 'sharing.seat.bodyCount', { name, count: String(seats), next: String(seats + 1) })
}

/** Before anyone gets the entire vault: a paid seat will be added. Cancel adds nothing. */
export function SeatConfirmation({ form, locale }: NoticeProps) {
  return (
    <div
      role="alertdialog"
      aria-labelledby="share-seat-title"
      className="flex flex-col gap-2 rounded-md border border-border bg-muted p-3"
      data-testid="share-seat-confirmation"
    >
      <p id="share-seat-title" className="m-0 text-sm font-medium text-foreground">{translate(locale, 'sharing.seat.title')}</p>
      <p className="m-0 text-xs text-muted-foreground">{seatText(form, locale)}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={form.cancelSeat} data-testid="share-seat-cancel">
          {translate(locale, 'sharing.seat.cancel')}
        </Button>
        <Button type="button" size="sm" onClick={() => void form.confirmSeat()} disabled={form.pending} data-testid="share-seat-confirm">
          {translate(locale, 'sharing.seat.confirm')}
        </Button>
      </div>
    </div>
  )
}
