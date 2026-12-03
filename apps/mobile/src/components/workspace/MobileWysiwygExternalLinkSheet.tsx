import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { mobileText } from '../../i18n/mobileText'
import { MobileButton } from '../../ui/MobileButton'
import {
  MobilePanel,
  MobileToolbar,
  MobileToolbarSpacer,
  MobileToolbarTitle
} from '../../ui/MobilePanel'
import { MobileTextInput } from '../../ui/MobileTextInput'
import type { MobileMetrics } from '../../ui/mobileMetrics'
import type { MobileColors } from '../../ui/theme/mobilePalette'
import { useMobileStyles } from '../../ui/theme/useMobileTheme'
import { useMobileModalDismiss } from '../../workspace/useMobileModalDismiss'

import {
  nativeWysiwygCanSaveExternalLink,
  nativeWysiwygNormalizedExternalLink
} from './MobileWysiwygExternalLinkSheetModel'

type MobileWysiwygExternalLinkSheetProps = {
  initialUrl: string
  initialLabel?: string
  onApply: (url: string, label: string) => void
  onClose: () => void
  onRemove: () => void
}

export function MobileWysiwygExternalLinkSheet({
  initialUrl,
  initialLabel,
  onApply,
  onClose,
  onRemove
}: MobileWysiwygExternalLinkSheetProps) {
  useMobileModalDismiss(onClose)
  const { styles } = useMobileStyles(createThemeStyles)
  const [url, setUrl] = useState(initialUrl)
  const [label, setLabel] = useState(initialLabel ?? '')
  const normalizedUrl = useMemo(() => nativeWysiwygNormalizedExternalLink(url), [url])
  const canSave = nativeWysiwygCanSaveExternalLink(url) && label.trim().length > 0
  const saveLink = () => {
    if (normalizedUrl && label.trim()) onApply(normalizedUrl, label.trim())
  }

  return (
    <View style={styles.host} testID='editor-wysiwyg-link-sheet'>
      <Pressable style={styles.backdrop} testID='editor-wysiwyg-link-backdrop' onPress={onClose} />
      <MobilePanel style={styles.panel}>
        <MobileToolbar testID='editor-wysiwyg-link-toolbar'>
          <MobileToolbarTitle title={mobileText('editor.formatting.link')} />
          <MobileToolbarSpacer />
          <MobileButton label={mobileText('common.cancel')} variant='ghost' onPress={onClose} />
        </MobileToolbar>
        <LinkSheetFields
          initialLabel={initialLabel}
          label={label}
          onLabelChange={setLabel}
          onUrlChange={setUrl}
          onSubmit={saveLink}
          styles={styles}
          url={url}
        />
        <LinkSheetActions
          canSave={canSave}
          hasExistingLink={initialUrl.length > 0}
          onRemove={onRemove}
          onSave={saveLink}
          styles={styles}
        />
      </MobilePanel>
    </View>
  )
}

function LinkSheetFields({
  initialLabel,
  label,
  onLabelChange,
  onUrlChange,
  onSubmit,
  styles,
  url
}: {
  initialLabel?: string
  label: string
  onLabelChange: (value: string) => void
  onUrlChange: (value: string) => void
  onSubmit: () => void
  styles: ReturnType<typeof createThemeStyles>['styles']
  url: string
}) {
  return (
    <View style={styles.content}>
      <MobileTextInput
        autoFocus={!initialLabel}
        label={mobileText('editor.linkText')}
        returnKeyType='next'
        testID='editor-wysiwyg-link-label'
        value={label}
        onChangeText={onLabelChange}
      />
      <MobileTextInput
        autoFocus={Boolean(initialLabel)}
        keyboardType='url'
        label={mobileText('inspector.properties.valueKind.url')}
        returnKeyType='done'
        testID='editor-wysiwyg-link-url'
        value={url}
        onChangeText={onUrlChange}
        onSubmitEditing={onSubmit}
      />
    </View>
  )
}

function LinkSheetActions({
  canSave,
  hasExistingLink,
  onRemove,
  onSave,
  styles
}: {
  canSave: boolean
  hasExistingLink: boolean
  onRemove: () => void
  onSave: () => void
  styles: ReturnType<typeof createThemeStyles>['styles']
}) {
  return (
    <View style={styles.footer}>
      {hasExistingLink ? (
        <MobileButton
          label={mobileText('common.remove')}
          style={styles.removeButton}
          variant='ghost'
          onPress={onRemove}
        />
      ) : null}
      <MobileToolbarSpacer />
      <MobileButton disabled={!canSave} label={mobileText('common.save')} onPress={onSave} />
    </View>
  )
}

function createThemeStyles(mobileColors: MobileColors, metrics: MobileMetrics) {
  const { space: mobileSpace } = metrics
  const styles = StyleSheet.create({
    backdrop: {
      ...StyleSheet.absoluteFill
    },
    content: {
      gap: mobileSpace.md,
      padding: mobileSpace.md
    },
    footer: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: mobileSpace.sm
    },
    host: {
      ...StyleSheet.absoluteFill,
      justifyContent: 'flex-end',
      padding: mobileSpace.md
    },
    panel: {
      borderColor: mobileColors.border,
      borderWidth: StyleSheet.hairlineWidth,
      shadowColor: mobileColors.text,
      shadowOffset: { height: 12, width: 0 },
      shadowOpacity: 0.12,
      shadowRadius: 24
    },
    removeButton: {
      alignSelf: 'flex-start'
    }
  })
  return { mobileColors, styles }
}
