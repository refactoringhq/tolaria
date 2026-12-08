import { EDITOR_TAB_INDENT_WIDTH_OPTIONS } from '../lib/editorTabIndentWidth'
import { EDITOR_FONT_CHOICES, EDITOR_FONT_SIZE_OPTIONS, type EditorFontChoice } from '../lib/editorTypography'
import type { TranslationKey } from '../lib/i18n'
import { SelectControl, SettingsRow } from './SettingsControls'
import type { SettingsBodyProps, Translate } from './settingsPanelModel'
import { Input } from './ui/input'

type EditorTypographySettingsProps = Pick<
  SettingsBodyProps,
  | 't'
  | 'editorFontChoice'
  | 'setEditorFontChoice'
  | 'editorCustomFont'
  | 'setEditorCustomFont'
  | 'editorFontSize'
  | 'setEditorFontSize'
  | 'editorTabIndentWidth'
  | 'setEditorTabIndentWidth'
>

function fontChoiceLabelKey(choice: EditorFontChoice): TranslationKey {
  switch (choice) {
    case 'default':
      return 'settings.editorFont.default'
    case 'system':
      return 'settings.editorFont.system'
    case 'serif':
      return 'settings.editorFont.serif'
    case 'mono':
      return 'settings.editorFont.mono'
    case 'custom':
      return 'settings.editorFont.custom'
  }
}

function fontSizeOptions(t: Translate, currentSize: number) {
  const sizes = new Set<number>([...EDITOR_FONT_SIZE_OPTIONS, currentSize])
  return [...sizes]
    .sort((left, right) => left - right)
    .map(size => ({
      value: `${size}`,
      label: t('settings.editorFontSize.option', { size })
    }))
}

function CustomFontInput({
  t,
  editorCustomFont,
  setEditorCustomFont
}: Pick<EditorTypographySettingsProps, 't' | 'editorCustomFont' | 'setEditorCustomFont'>) {
  return (
    <Input
      value={editorCustomFont}
      placeholder={t('settings.editorFont.customPlaceholder')}
      aria-label={t('settings.editorFont.customLabel')}
      onChange={event => setEditorCustomFont(event.target.value)}
      data-testid='settings-editor-custom-font'
      className='mt-2 w-full bg-transparent'
    />
  )
}

export function EditorTypographySettings({
  t,
  editorFontChoice,
  setEditorFontChoice,
  editorCustomFont,
  setEditorCustomFont,
  editorFontSize,
  setEditorFontSize,
  editorTabIndentWidth,
  setEditorTabIndentWidth
}: EditorTypographySettingsProps) {
  return (
    <>
      <SettingsRow label={t('settings.editorFont.label')} description={t('settings.editorFont.description')}>
        <SelectControl
          ariaLabel={t('settings.editorFont.label')}
          value={editorFontChoice}
          onValueChange={value => setEditorFontChoice(value as EditorFontChoice)}
          options={EDITOR_FONT_CHOICES.map(choice => ({
            value: choice,
            label: t(fontChoiceLabelKey(choice))
          }))}
          testId='settings-editor-font'
        />
        {editorFontChoice === 'custom' && (
          <CustomFontInput t={t} editorCustomFont={editorCustomFont} setEditorCustomFont={setEditorCustomFont} />
        )}
      </SettingsRow>
      <SettingsRow
        label={t('settings.editorTabIndentWidth.label')}
        description={t('settings.editorTabIndentWidth.description')}
      >
        <SelectControl
          ariaLabel={t('settings.editorTabIndentWidth.label')}
          value={`${editorTabIndentWidth}`}
          onValueChange={value => setEditorTabIndentWidth(Number(value))}
          options={EDITOR_TAB_INDENT_WIDTH_OPTIONS.map(width => ({
            value: `${width}`,
            label: t('settings.editorTabIndentWidth.option', { width })
          }))}
          testId='settings-editor-tab-indent-width'
        />
      </SettingsRow>
      <SettingsRow label={t('settings.editorFontSize.label')} description={t('settings.editorFontSize.description')}>
        <SelectControl
          ariaLabel={t('settings.editorFontSize.label')}
          value={`${editorFontSize}`}
          onValueChange={value => setEditorFontSize(Number(value))}
          options={fontSizeOptions(t, editorFontSize)}
          testId='settings-editor-font-size'
        />
      </SettingsRow>
    </>
  )
}
