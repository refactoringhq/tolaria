import { useId } from 'react'
import { Copy, Link } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { translate, type AppLocale, type TranslationKey } from '../../lib/i18n'
import { LINK_CHOICES, type LinkChoice, useShareLink } from './useShareLink'

interface ShareLinkSectionProps {
  vaultId: string
  notePath: string
  locale: AppLocale
}

const CHOICE_KEYS = new Map<LinkChoice, TranslationKey>([
  ['off', 'sharing.link.off'],
  ['viewer', 'sharing.link.viewer'],
  ['commenter', 'sharing.link.commenter'],
  ['editor', 'sharing.link.editor'],
])

function choiceLabel(choice: LinkChoice, locale: AppLocale): string {
  return translate(locale, CHOICE_KEYS.get(choice) ?? 'sharing.link.off')
}

/**
 * Anyone with the link (TOL-431): no access, view, comment or edit, for this note only. A link
 * visitor needs no account, is not a member, a named guest or a seat, and is revoked at once.
 */
export function ShareLinkSection({ vaultId, notePath, locale }: ShareLinkSectionProps) {
  const control = useShareLink({ vaultId, notePath, locale })
  const id = useId()
  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3" aria-labelledby={id} data-testid="share-link-section">
      <div className="flex items-center gap-2">
        <Link size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        <h3 id={id} className="m-0 flex-1 text-xs font-medium text-foreground">{translate(locale, 'sharing.link.title')}</h3>
        <Select value={control.choice} onValueChange={(next) => void control.choose(next)} disabled={control.busy}>
          <SelectTrigger aria-label={translate(locale, 'sharing.link.label')} className="h-8 w-[8.5rem] shrink-0" data-testid="share-link-role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LINK_CHOICES.map((choice) => (
              <SelectItem key={choice} value={choice}>{choiceLabel(choice, locale)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {control.link && (
        <div className="flex gap-2">
          <Input readOnly value={control.link.url} className="h-8 min-w-0 flex-1 text-xs" aria-label={translate(locale, 'sharing.link.title')} data-testid="share-link-url" />
          <Button type="button" variant="outline" size="sm" onClick={() => void control.copy()} data-testid="share-link-copy">
            <Copy />
            {translate(locale, 'sharing.link.copy')}
          </Button>
        </div>
      )}
      <p className="m-0 text-xs text-muted-foreground">{translate(locale, 'sharing.link.hint')}</p>
      {control.feedback && (
        <p
          role={control.feedback.kind === 'error' ? 'alert' : 'status'}
          className={control.feedback.kind === 'error' ? 'm-0 text-xs text-[var(--accent-red)]' : 'm-0 text-xs text-muted-foreground'}
          data-testid="share-link-status"
        >
          {control.feedback.text}
        </p>
      )}
    </section>
  )
}
