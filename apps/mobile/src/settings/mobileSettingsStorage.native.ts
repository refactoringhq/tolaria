import { File, Paths } from 'expo-file-system'
import { defaultMobileSettings, type MobileSettings, parseMobileSettings } from './mobileSettings'

function settingsFile(suffix = '') { return new File(Paths.document, '.tolaria-mobile-config', `settings.json${suffix}`) }

export async function readMobileSettings(): Promise<MobileSettings> {
  const current = settingsFile()
  const backup = settingsFile('.backup')
  try {
    if (current.exists) return parseMobileSettings(await current.text())
  } catch (error) {
    if (!backup.exists) throw error
  }
  if (!backup.exists) return parseMobileSettings(null)
  // A stale backup may predate a withdrawal. Match Swift's conservative recovery.
  const { theme, autoRename } = parseMobileSettings(await backup.text())
  return { ...defaultMobileSettings, theme, ...(autoRename === false ? { autoRename } : {}) }
}

export async function writeMobileSettings(settings: MobileSettings) {
  const content = JSON.stringify(settings)
  parseMobileSettings(content)
  const current = settingsFile()
  const pending = settingsFile('.pending')
  pending.parentDirectory.create({ intermediates: true, idempotent: true })
  pending.write(content)
  parseMobileSettings(await pending.text())
  if (current.exists) await preserveCurrentSettings(current)
  await pending.move(settingsFile())
}

async function preserveCurrentSettings(current: File) {
  const backup = settingsFile('.backup')
  let valid = false
  try { parseMobileSettings(await current.text()); valid = true } catch { /* Preserve a valid recovery copy. */ }
  if (!valid) {
    parseMobileSettings(await backup.text())
    current.delete()
    return
  }
  if (backup.exists) backup.delete()
  await current.move(backup)
}
