import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { FolderOpen, GithubLogo, X } from 'phosphor-react-native'
import { Text } from '../ui/text'
import { MobileButton } from '../../ui/MobileButton'
import { MobileIconButton } from '../../ui/MobileIconButton'
import { mobileText, type MobileTextKey } from '../../i18n/mobileText'
import { useMobileColors, useMobileStyles } from '../../ui/theme/useMobileTheme'
import type { useMobileVaults } from '../../workspace/git/useMobileVaults'
import { createVaultManagerStyles } from './vaultManagerStyles'
import { optionalNativeWorkspaceAccessModule } from '../../workspace/nativeWorkspaceAccess'
import type { ManagedForgetImpact } from '../../workspace/git/managedGitStorage'
import { MobileTextInput } from '../../ui/MobileTextInput'
import { useMobileAnalytics } from '../../analytics/useMobileAnalytics'
import { slugifyMobileWorkspaceAlias } from '../../workspace/mobileWorkspaceAlias'

type Manager = ReturnType<typeof useMobileVaults>
type SavedVaultsManager = Pick<Manager, 'active' | 'busy' | 'openFolder' | 'select' | 'selectLocal' | 'forget' | 'forgetImpact'> & {
  catalog: Pick<Manager['catalog'], 'localVaults' | 'vaults' | 'updateAlias'>
}
type SavedVault = { id: string; label: string; alias?: string; kind: 'local' | 'git'; select: () => Promise<unknown> }

type Removing = { id: string; label: string; impact: ManagedForgetImpact }

// Git clones and imported copies live in the app sandbox and are deleted with the entry; linked folders (iOS) are never touched.
// A copy holding work that is not saved elsewhere gets its own wording and a button that names the loss.
function removeCopy(impact: ManagedForgetImpact): { message: MobileTextKey; action: MobileTextKey } {
  if (!impact.deletesCopy) return { message: 'status.vault.removeConfirmMessage', action: 'status.vault.removeConfirmAction' }
  if (!impact.pending) return { message: 'mobile.vaults.removeCopyConfirmMessage', action: 'status.vault.removeConfirmAction' }
  return { message: impact.kind === 'git' ? 'mobile.vaults.removeCopyPendingMessage' : 'mobile.vaults.removeLocalCopyMessage',
    action: 'mobile.vaults.removeCopyPendingAction' }
}

export function MobileSavedVaults({ manager }: { manager: SavedVaultsManager }) {
  const styles = useMobileStyles(createVaultManagerStyles)
  const colors = useMobileColors()
  const [removing, setRemoving] = useState<Removing | null>(null)
  const vaults: SavedVault[] = [
    ...manager.catalog.localVaults.map(vault => ({ ...vault, kind: 'local' as const, select: () => manager.selectLocal(vault) })),
    ...manager.catalog.vaults.map(vault => ({ ...vault, kind: 'git' as const, select: () => manager.select(vault) })),
  ]
  return <View style={styles.section} testID="saved-vaults">
    <Text style={styles.label}>{mobileText('status.vault.availableHeader')}</Text>
    {vaults.map(vault => <SavedVaultRow key={vault.id} vault={vault} manager={manager}
      selected={manager.active.selection?.catalogVaultId === vault.id} styles={styles}
      onRemove={() => { void manager.forgetImpact(vault.id).catch((): ManagedForgetImpact => ({ kind: vault.kind, deletesCopy: true, pending: true }))
        .then(impact => setRemoving({ id: vault.id, label: vault.label, impact })) }} />)}
    <MobileButton disabled={manager.busy} label={mobileText('status.vault.openLocal')}
      icon={<FolderOpen size={16} color={colors.text} />} onPress={() => { void manager.openFolder() }} testID="open-local-vault" />
    <Text style={styles.detail}>{mobileText(optionalNativeWorkspaceAccessModule()?.syncLinkedWorkspace ? 'mobile.vaults.folderOpenHint' : 'mobile.vaults.localCopy')}</Text>
    {removing && <View style={styles.section} testID="forget-vault-confirmation">
      <Text style={styles.detail} testID="forget-vault-message">{mobileText(removeCopy(removing.impact).message).replace('{label}', removing.label)}</Text>
      <View style={styles.row}>
        <MobileButton disabled={manager.busy} label={mobileText('common.cancel')} variant="ghost" onPress={() => setRemoving(null)} />
        <MobileButton disabled={manager.busy} label={mobileText(removeCopy(removing.impact).action)} tone="danger"
          onPress={() => { void manager.forget(removing.id).then(() => setRemoving(null)) }} testID="confirm-forget-vault" />
      </View>
    </View>}
  </View>
}

function SavedVaultRow({ vault, manager, selected, styles, onRemove }: {
  vault: SavedVault
  manager: SavedVaultsManager
  selected: boolean
  styles: ReturnType<typeof createVaultManagerStyles>
  onRemove: () => void
}) {
  const colors = useMobileColors()
  const analytics = useMobileAnalytics()
  const [slug, setSlug] = useState(vault.alias ?? slugifyMobileWorkspaceAlias(vault.label) ?? '')
  const [slugError, setSlugError] = useState(false)
  return <View style={rowStyles.vault}>
    <View style={rowStyles.row}>
      <MobileButton disabled={manager.busy} label={vault.label} accessibilityState={{ selected }}
        icon={vault.kind === 'git' ? <GithubLogo size={18} color={colors.textMuted} /> : <FolderOpen size={18} color={colors.textMuted} />}
        style={[styles.vault, rowStyles.select]} variant={selected ? 'secondary' : 'ghost'}
        onPress={() => { void vault.select() }} testID={`select-vault-${vault.id}`} />
      {!manager.busy && <MobileIconButton accessibilityLabel={mobileText('status.vault.remove').replace('{label}', vault.label)}
        onPress={onRemove} testID={`forget-vault-${vault.id}`}><X size={16} color={colors.textMuted} /></MobileIconButton>}
    </View>
    <MobileTextInput label={mobileText('settings.workspaces.slug')} value={slug} editable={!manager.busy}
      autoCapitalize="none" autoCorrect={false} testID={`vault-slug-${vault.id}`}
      onChangeText={value => { setSlug(value); setSlugError(false) }}
      onEndEditing={({ nativeEvent }) => {
        void manager.catalog.updateAlias(vault.id, nativeEvent.text ?? '').then(savedAlias => {
          analytics.capture({ name: 'mobile_setting_changed', setting: 'vaultSlug' })
          setSlug(savedAlias)
          setSlugError(false)
        }).catch(() => setSlugError(true))
      }} />
    {slugError && <Text style={styles.error} accessibilityRole="alert">{mobileText('mobile.vaults.requestFailed')}</Text>}
  </View>
}

const rowStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  vault: { gap: 8 },
  select: { flex: 1, minWidth: 0 },
})
