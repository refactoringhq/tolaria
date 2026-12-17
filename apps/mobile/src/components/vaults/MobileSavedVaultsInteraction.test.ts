// @vitest-environment jsdom
import { act, createElement, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MobileSavedVaults } from './MobileSavedVaults'

type Props = { children?: ReactNode; testID?: string; label?: string; onPress?: () => void; disabled?: boolean }
function Surface(props: Props) {
  return createElement('div', { 'data-testid': props.testID }, props.children)
}
function Control(props: Props) {
  return createElement('button', { type: 'button', 'data-testid': props.testID,
    onClick: props.onPress, disabled: props.disabled }, props.label)
}
const analytics = vi.hoisted(() => ({ capture: vi.fn() }))
function TextField(props: { testID?: string; value?: string; onChangeText?: (value: string) => void; onEndEditing?: (event: { nativeEvent: { text: string } }) => void }) {
  return createElement('input', { 'data-testid': props.testID, value: props.value,
    onChange: (event: Event) => props.onChangeText?.((event.target as HTMLInputElement).value),
    onBlur: (event: Event) => props.onEndEditing?.({ nativeEvent: { text: (event.target as HTMLInputElement).value } }) })
}
vi.mock('react-native', () => ({ View: Surface, StyleSheet: { create: (styles: object) => styles } }))
vi.mock('phosphor-react-native', () => ({ FolderOpen: () => null, GithubLogo: () => null, X: () => null }))
vi.mock('../../ui/theme/useMobileTheme', () => ({ useMobileStyles: () => ({}), useMobileColors: () => ({}) }))
vi.mock('../../workspace/nativeWorkspaceAccess', () => ({ optionalNativeWorkspaceAccessModule: () => null }))
vi.mock('../../ui/MobileButton', () => ({ MobileButton: Control }))
vi.mock('../../ui/MobileIconButton', () => ({ MobileIconButton: Control }))
vi.mock('../../ui/MobileTextInput', () => ({ MobileTextInput: TextField }))
vi.mock('../../analytics/useMobileAnalytics', () => ({ useMobileAnalytics: () => analytics }))
vi.mock('../ui/text', () => ({ Text: Surface }))

let root: ReturnType<typeof createRoot>
let host: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals() })

it.each([false, true])('keeps Open local folder inside Available Vaults, including an empty catalog (busy=%s)', async busy => {
  const openFolder = vi.fn(async () => undefined)
  const manager: ComponentProps<typeof MobileSavedVaults>['manager'] = { busy, openFolder,
    catalog: { localVaults: [], vaults: [], updateAlias: vi.fn(async () => 'laputa') }, active: { selection: null, git: null },
    select: vi.fn(async () => undefined), selectLocal: vi.fn(async () => undefined), forget: vi.fn(async () => undefined), forgetImpact: vi.fn(async () => ({ kind: 'git' as const, deletesCopy: true, pending: false })) }
  await act(async () => root.render(createElement(MobileSavedVaults, { manager })))
  const section = host.querySelector('[data-testid="saved-vaults"]')
  expect(section?.textContent).toContain('Available vaults')
  const action = section?.querySelector<HTMLButtonElement>('[data-testid="open-local-vault"]')
  expect(action).not.toBeNull()
  expect(action?.disabled).toBe(busy)
  await act(async () => action?.click())
  expect(openFolder).toHaveBeenCalledTimes(busy ? 0 : 1)
})

it('saves the edited slug without sending it to analytics', async () => {
  const updateAlias = vi.fn(async () => 'laputa')
  const manager: ComponentProps<typeof MobileSavedVaults>['manager'] = { busy: false, openFolder: vi.fn(),
    catalog: { localVaults: [], vaults: [{ id: 'stable-id', label: 'Personal Vault', repositoryUrl: 'https://github.com/example/vault' }], updateAlias },
    active: { selection: null, git: null }, select: vi.fn(async () => undefined), selectLocal: vi.fn(async () => undefined),
    forget: vi.fn(async () => undefined), forgetImpact: vi.fn(async () => ({ kind: 'git' as const, deletesCopy: true, pending: false })) }
  await act(async () => root.render(createElement(MobileSavedVaults, { manager })))
  const input = host.querySelector<HTMLInputElement>('[data-testid="vault-slug-stable-id"]')
  if (!input) throw new Error('Vault slug input was not rendered')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'Laputa')
    input.dispatchEvent(new Event('change', { bubbles: true }))
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  })
  expect(updateAlias).toHaveBeenCalledWith('stable-id', 'Laputa')
  expect(analytics.capture).toHaveBeenCalledWith({ name: 'mobile_setting_changed', setting: 'vaultSlug' })
  expect(JSON.stringify(analytics.capture.mock.calls)).not.toContain('Laputa')
})

type Impact = { kind: 'git' | 'local'; deletesCopy: boolean; pending: boolean }
async function removeFlow(impact: Impact) {
  const forget = vi.fn(async () => undefined)
  const forgetImpact = vi.fn(async () => impact)
  const manager: ComponentProps<typeof MobileSavedVaults>['manager'] = { busy: false, openFolder: vi.fn(),
    catalog: { localVaults: [], vaults: [{ id: 'vault-one', label: 'Notes', repositoryUrl: 'https://github.com/team/notes' }], updateAlias: vi.fn(async () => 'notes') },
    active: { selection: null, git: null }, select: vi.fn(async () => undefined), selectLocal: vi.fn(async () => undefined), forget, forgetImpact }
  await act(async () => root.render(createElement(MobileSavedVaults, { manager })))
  await act(async () => host.querySelector<HTMLButtonElement>('[data-testid="forget-vault-vault-one"]')?.click())
  return { forget, forgetImpact, message: host.querySelector('[data-testid="forget-vault-message"]')?.textContent ?? '',
    confirm: host.querySelector<HTMLButtonElement>('[data-testid="confirm-forget-vault"]') }
}

it('names the unsynced work and the loss before deleting a Git copy that has pending changes', async () => {
  const { forget, forgetImpact, message, confirm } = await removeFlow({ kind: 'git', deletesCopy: true, pending: true })
  expect(forgetImpact).toHaveBeenCalledWith('vault-one')
  expect(message).toContain('Notes has changes that are not on GitHub yet')
  expect(message).toContain('lost for good')
  expect(confirm?.textContent).toBe('Delete changes and remove vault')
  expect(forget).not.toHaveBeenCalled()
  await act(async () => confirm?.click())
  expect(forget).toHaveBeenCalledExactlyOnceWith('vault-one')
})

it('uses the plain copy wording when nothing is pending and the list wording when no copy is deleted', async () => {
  const clean = await removeFlow({ kind: 'git', deletesCopy: true, pending: false })
  expect(clean.message).toContain('deletes its copy on this phone')
  expect(clean.message).not.toContain('lost for good')
  expect(clean.confirm?.textContent).toBe('Remove vault')
  await act(async () => root.unmount()); root = createRoot(host)
  const linked = await removeFlow({ kind: 'local', deletesCopy: false, pending: false })
  expect(linked.message).toContain('Files on disk are not deleted')
})

it('warns that an imported local copy lives only on the phone', async () => {
  const { message, confirm } = await removeFlow({ kind: 'local', deletesCopy: true, pending: true })
  expect(message).toContain('lives only on this phone')
  expect(confirm?.textContent).toBe('Delete changes and remove vault')
})
