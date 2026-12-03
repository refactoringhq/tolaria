import * as Clipboard from 'expo-clipboard'
import { ActionSheetIOS, Alert, Platform, Share } from 'react-native'
import { mobileText } from '../../i18n/mobileText'
import { parseMobileIncomingDeepLink } from '../../workspace/mobileDeepLinks'
import { mobileWikilinkHref } from '../../workspace/mobileWikilinks'
import type { NativeMobileWysiwygLinkAction } from './MobileWysiwygDocumentReads.native'

type LinkMenuHandlers = {
  onOpen: (action: NativeMobileWysiwygLinkAction) => void
  onEdit: (action: NativeMobileWysiwygLinkAction) => void
  onChangeTarget: (action: NativeMobileWysiwygLinkAction) => void
}

type MenuItem = { label: string; run: () => void }

export function showMobileWysiwygLinkMenu(
  action: NativeMobileWysiwygLinkAction,
  handlers: LinkMenuHandlers
): void {
  const items = linkMenuItems(action, handlers)
  if (items.length === 0) return

  if (Platform.OS === 'ios' && !Platform.isPad) {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        cancelButtonIndex: items.length - 1,
        options: items.map(item => item.label),
        title: mobileText('editor.formatting.link')
      },
      index => items[index]?.run()
    )
    return
  }

  Alert.alert(
    mobileText('editor.formatting.link'),
    undefined,
    items.map((item, index) => ({
      text: item.label,
      style: index === items.length - 1 ? 'cancel' : 'default',
      onPress: item.run
    }))
  )
}

function linkMenuItems(
  action: NativeMobileWysiwygLinkAction,
  handlers: LinkMenuHandlers
): MenuItem[] {
  if (action.href.startsWith(mobileWikilinkHref(''))) {
    return [
      {
        label: mobileText('editor.linkAction.openNote'),
        run: () => handlers.onOpen(action)
      },
      {
        label: mobileText('editor.linkAction.changeTarget'),
        run: () => handlers.onChangeTarget(action)
      },
      copyItem(action),
      cancelItem()
    ]
  }

  if (parseMobileIncomingDeepLink(action.href).kind === 'note') {
    return [
      {
        label: mobileText('editor.linkAction.openNote'),
        run: () => handlers.onOpen(action)
      },
      copyItem(action),
      cancelItem()
    ]
  }

  if (!isExternalLink(action.href)) return []
  return [
    {
      label: mobileText('editor.linkAction.open'),
      run: () => handlers.onOpen(action)
    },
    {
      label: mobileText('editor.linkAction.edit'),
      run: () => handlers.onEdit(action)
    },
    copyItem(action),
    {
      label: mobileText('editor.linkAction.share'),
      run: () => {
        void Share.share({ message: action.href, url: action.href })
      }
    },
    cancelItem()
  ]
}

function copyItem(action: NativeMobileWysiwygLinkAction): MenuItem {
  return {
    label: mobileText('editor.linkAction.copy'),
    run: () => {
      void Clipboard.setStringAsync(action.href)
    }
  }
}

function cancelItem(): MenuItem {
  return { label: mobileText('common.cancel'), run: () => undefined }
}

function isExternalLink(href: string): boolean {
  try {
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(new URL(href).protocol.toLowerCase())
  } catch {
    return false
  }
}
