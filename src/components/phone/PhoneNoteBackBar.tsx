import { CaretLeft } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { usePhoneNoteStackControls } from '../../hooks/phoneNoteStackStore'
import { translate, type AppLocale } from '../../lib/i18n'
import { useSharedNotesReader } from '../../hooks/useSharedNotesView'
import { SharedNotePhoneBar } from '../shared-notes/SharedNotePhoneBar'
import { PhoneSyncStatus } from '../web-chrome/WebSyncPills'

interface PhoneNoteBackBarProps {
  notePath: string | null
  locale: AppLocale
}

/** The phone layout's way back from a note to the note list (TOL-193); absent elsewhere. */
export function PhoneNoteBackBar({ notePath, locale }: PhoneNoteBackBarProps) {
  const { active, backToList } = usePhoneNoteStackControls()
  const reader = useSharedNotesReader()
  if (!active) return null
  if (reader) return <SharedNotePhoneBar reader={reader} notePath={notePath} locale={locale} />
  return (
    <div className="app__phone-back-bar">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={backToList}
        aria-label={translate(locale, 'phone.action.backToNotes')}
        data-testid="phone-back-to-notes"
      >
        <CaretLeft size={16} weight="regular" />
        {translate(locale, 'phone.action.notes')}
      </Button>
      <PhoneSyncStatus locale={locale} />
    </div>
  )
}
