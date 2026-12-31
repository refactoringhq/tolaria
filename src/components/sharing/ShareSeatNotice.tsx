import { Button } from '@/components/ui/button'
import { type GuestPlaces, guestPlaces } from '../../lib/sharing/guestSeats'
import { translate, type AppLocale, type TranslationKey } from '../../lib/i18n'
import type { SeatQuote } from '../../lib/sharing/invitationRecords'
import { seatText } from './seatText'
import type { ShareInvite } from './useShareInvite'

interface NoticeProps {
  form: ShareInvite
  locale: AppLocale
}

function guestNote({ full, cap }: GuestPlaces): TranslationKey {
  if (!full) return 'sharing.access.guest'
  return cap === 0 ? 'sharing.access.guestNone' : 'sharing.access.guestFull'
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
  return (
    <p
      className={places.full ? 'm-0 text-xs text-[var(--accent-orange-text)]' : 'm-0 text-xs text-muted-foreground'}
      data-testid="share-access-note"
      data-full={places.full || undefined}
    >
      {translate(locale, guestNote(places), values)}
    </p>
  )
}

/** Before anyone is invited to the entire vault: what their seat costs and when it is charged. Cancel invites nobody. */
export function SeatConfirmation({ form, quote, locale }: NoticeProps & { quote: SeatQuote }) {
  return (
    <div
      role="alertdialog"
      aria-labelledby="share-seat-title"
      aria-describedby="share-seat-text"
      className="flex flex-col gap-2 rounded-md border border-border bg-muted p-3"
      data-testid="share-seat-confirmation"
    >
      <p id="share-seat-title" className="m-0 text-sm font-medium text-foreground">{translate(locale, 'sharing.seat.title')}</p>
      <p id="share-seat-text" className="m-0 text-xs text-muted-foreground">{seatText(form.invitee.trim(), quote, locale)}</p>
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
