import type { ComponentProps } from 'react'
import { DesktopAddRemoteDialog } from './DesktopAddRemoteDialog'
import { GitSetupDialog } from './GitRequiredModal'
import { RenameDetectedBanner } from './RenameDetectedBanner'
import { UpdateBanner } from './UpdateBanner'
import { SessionNotices } from './web-chrome/SessionNotices'
import { SubscriptionNotices } from './web-chrome/SubscriptionNotices'
import { WebWorkspaceNotices } from './web-chrome/WebWorkspaceNotices'

type UpdateBannerProps = ComponentProps<typeof UpdateBanner>

interface AppWorkspaceStatusProps {
  primaryDesktopWindow: boolean
  /** Only in the web app. */
  web?: ComponentProps<typeof WebWorkspaceNotices> & { onExport: () => void }
  updaterAvailable: boolean
  update: UpdateBannerProps
  rename: ComponentProps<typeof RenameDetectedBanner>
  gitFeaturesEnabled: boolean
  addRemote: ComponentProps<typeof DesktopAddRemoteDialog>
  gitSetup: ComponentProps<typeof GitSetupDialog>
}

function WorkspaceBanners({ web, updaterAvailable, update, rename }: Pick<
  AppWorkspaceStatusProps, 'web' | 'updaterAvailable' | 'update' | 'rename'
>) {
  return (
    <div data-testid="app-bottom-banner-stack" style={{ display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
      {updaterAvailable && <UpdateBanner {...update} />}
      <RenameDetectedBanner {...rename} />
      {web && <SubscriptionNotices locale={web.sync.locale} onExport={web.onExport} />}
      {web && <SessionNotices locale={web.sync.locale} />}
    </div>
  )
}

function WorkspaceGitDialogs({ primaryDesktopWindow, gitFeaturesEnabled, addRemote, gitSetup }: Pick<
  AppWorkspaceStatusProps, 'primaryDesktopWindow' | 'gitFeaturesEnabled' | 'addRemote' | 'gitSetup'
>) {
  return (
    <>
      {primaryDesktopWindow && (
        <DesktopAddRemoteDialog
          {...addRemote}
          key={addRemote.vaultPath}
          isGitVault={gitFeaturesEnabled && addRemote.isGitVault}
        />
      )}
      <GitSetupDialog {...gitSetup} open={gitFeaturesEnabled && gitSetup.open} />
    </>
  )
}

export function AppWorkspaceStatus(props: AppWorkspaceStatusProps) {
  return (
    <>
      <WorkspaceBanners
        web={props.web}
        updaterAvailable={props.updaterAvailable}
        update={props.update}
        rename={props.rename}
      />
      {props.web && <WebWorkspaceNotices {...props.web} />}
      <WorkspaceGitDialogs
        primaryDesktopWindow={props.primaryDesktopWindow}
        gitFeaturesEnabled={props.gitFeaturesEnabled}
        addRemote={props.addRemote}
        gitSetup={props.gitSetup}
      />
    </>
  )
}
