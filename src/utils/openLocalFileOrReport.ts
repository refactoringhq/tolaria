import { reportExternalOpenFailure } from './externalOpenFailure'
import { openLocalFile } from './url'

/** Open a local file with the system default app; on failure log it and tell the window to show a message. */
export async function openLocalFileOrReport(absolutePath: string, vaultPath?: string): Promise<void> {
  try {
    await openLocalFile(absolutePath, vaultPath)
  } catch (error) {
    console.warn('[opener] Failed to open file:', error)
    reportExternalOpenFailure({ target: 'file', copied: false })
  }
}
