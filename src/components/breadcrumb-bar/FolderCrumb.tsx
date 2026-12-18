import { useMemo } from 'react'
import { Folder } from '@phosphor-icons/react'
import { translate } from '../../lib/i18n'
import { noteFolderSegments } from '../../utils/noteFolderPath'
import { isWebBuild } from '../../utils/webBuild'
import { BreadcrumbSeparator } from './BreadcrumbSeparator'
import type { BreadcrumbBarProps } from './breadcrumbBarProps'

/** The folder that holds the open note, from the vault root (TOL-598); desktop only. */
export function FolderCrumb({ entry, locale = 'en', vaultPath }: Pick<BreadcrumbBarProps, 'entry' | 'locale' | 'vaultPath'>) {
  const notePath = entry.path
  const noteVaultPath = entry.workspace?.path ?? vaultPath
  const segments = useMemo(
    () => noteFolderSegments({ notePath, vaultPath: noteVaultPath }),
    [notePath, noteVaultPath],
  )
  if (!segments || isWebBuild()) return null

  const label = segments.length > 0 ? segments.join(' / ') : translate(locale, 'editor.folder.root')
  const description = translate(locale, 'editor.folder.label', { name: label })
  return (
    <>
      <span
        className="flex min-w-0 max-w-[min(20rem,35vw)] items-center gap-1"
        data-testid="breadcrumb-folder-path"
        title={description}
      >
        <Folder aria-hidden="true" size={14} className="shrink-0" />
        <span className="truncate">{label}</span>
      </span>
      <BreadcrumbSeparator />
    </>
  )
}
