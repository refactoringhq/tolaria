import * as Clipboard from 'expo-clipboard'
import { ActionSheetIOS, Alert, Share } from 'react-native'
import { beforeEach, expect, it, vi } from 'vitest'
import { showMobileWysiwygLinkMenu } from './MobileWysiwygLinkMenu.native'

const nativeUi = vi.hoisted(() => ({
  options: null as { options: string[] } | null,
  select: null as ((index: number) => void) | null,
  isPad: false
}))

vi.mock('react-native', () => ({
  ActionSheetIOS: {
    showActionSheetWithOptions: vi.fn((options, select) => {
      nativeUi.options = options
      nativeUi.select = select
    })
  },
  Alert: { alert: vi.fn() },
  Platform: {
    OS: 'ios',
    get isPad() {
      return nativeUi.isPad
    }
  },
  Share: { share: vi.fn() }
}))
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }))

beforeEach(() => {
  nativeUi.options = null
  nativeUi.select = null
  nativeUi.isPad = false
  vi.clearAllMocks()
})

it('uses an anchored-safe native alert presentation on iPad', () => {
  nativeUi.isPad = true
  showMobileWysiwygLinkMenu(
    { href: 'https://example.com', intent: 'menu' },
    { onOpen: vi.fn(), onEdit: vi.fn(), onChangeTarget: vi.fn() }
  )
  expect(ActionSheetIOS.showActionSheetWithOptions).not.toHaveBeenCalled()
  expect(Alert.alert).toHaveBeenCalledOnce()
  expect(Alert.alert).toHaveBeenCalledWith(
    'Link',
    undefined,
    expect.arrayContaining([expect.objectContaining({ text: 'Edit link' })])
  )
})

it('offers native open, edit, copy, and share actions for an external URL', () => {
  const handlers = {
    onOpen: vi.fn(),
    onEdit: vi.fn(),
    onChangeTarget: vi.fn()
  }
  const action = { href: 'https://example.com', intent: 'menu' as const }

  showMobileWysiwygLinkMenu(action, handlers)

  expect(nativeUi.options?.options).toEqual(['Open', 'Edit link', 'Copy link', 'Share', 'Cancel'])
  nativeUi.select?.(0)
  nativeUi.select?.(1)
  nativeUi.select?.(2)
  nativeUi.select?.(3)
  expect(handlers.onOpen).toHaveBeenCalledWith(action)
  expect(handlers.onEdit).toHaveBeenCalledWith(action)
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(action.href)
  expect(Share.share).toHaveBeenCalledWith({
    message: action.href,
    url: action.href
  })
  expect(ActionSheetIOS.showActionSheetWithOptions).toHaveBeenCalledOnce()
})

it('offers open, change-target, and copy actions for wikilinks', () => {
  const handlers = {
    onOpen: vi.fn(),
    onEdit: vi.fn(),
    onChangeTarget: vi.fn()
  }
  const action = {
    href: 'tolaria://wikilink/Target%20Note',
    intent: 'menu' as const
  }

  showMobileWysiwygLinkMenu(action, handlers)

  expect(nativeUi.options?.options).toEqual(['Open note', 'Change target', 'Copy link', 'Cancel'])
  nativeUi.select?.(0)
  nativeUi.select?.(1)
  nativeUi.select?.(2)
  expect(handlers.onOpen).toHaveBeenCalledWith(action)
  expect(handlers.onChangeTarget).toHaveBeenCalledWith(action)
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(action.href)
  expect(handlers.onEdit).not.toHaveBeenCalled()
})
