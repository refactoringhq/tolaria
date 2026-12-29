import { beforeEach, expect, it, vi } from 'vitest'
import { defaultMobileSettings } from './mobileSettings'
import { createMobileSettingsController } from './mobileSettingsController'
import { readMobileSettings, writeMobileSettings } from './mobileSettingsStorage.native'

const disk = vi.hoisted(() => ({ files: new Map<string, string>(), failPublish: false }))
vi.mock('expo-file-system', () => ({
  Paths: { document: '/documents' },
  File: class {
    uri: string
    constructor(...parts: string[]) { this.uri = parts.join('/') }
    get exists() { return disk.files.has(this.uri) }
    get parentDirectory() { return { create: () => {} } }
    async text() { return disk.files.get(this.uri) ?? '' }
    write(value: string) { disk.files.set(this.uri, value) }
    delete() { disk.files.delete(this.uri) }
    async move(target: { uri: string }) {
      await Promise.resolve()
      if (disk.failPublish && this.uri.endsWith('.pending')) throw new Error('interrupted')
      const value = disk.files.get(this.uri)
      if (value === undefined) throw new Error('missing file')
      disk.files.set(target.uri, value)
      disk.files.delete(this.uri)
      this.uri = target.uri
    }
  },
}))

const current = '/documents/.tolaria-mobile-config/settings.json'
beforeEach(() => { disk.files.clear(); disk.failPublish = false })

it.each([null, '{'])('recovers appearance without restoring old grants when current settings are %s', async (raw) => {
  const previous = { autoGit: true, analytics: true, crashReporting: true, updateChannel: 'alpha', theme: 'dark' }
  disk.files.set(`${current}.backup`, JSON.stringify(previous))
  if (raw !== null) disk.files.set(current, raw)
  const controller = createMobileSettingsController({ read: readMobileSettings, write: writeMobileSettings })
  await controller.load()
  expect(controller.snapshot().ready).toBe(true)
  expect(controller.snapshot().settings).toEqual({ ...defaultMobileSettings, theme: 'dark' })
  expect(disk.files.get(`${current}.backup`)).toBe(JSON.stringify(previous))
})

it('retains the Swift filename preference through a React Native theme change', async () => {
  const original = { ...defaultMobileSettings, autoRename: false, analytics: true, updateChannel: 'alpha' }
  disk.files.set(current, JSON.stringify(original))
  const controller = createMobileSettingsController({ read: readMobileSettings, write: writeMobileSettings })
  await controller.load()
  expect(await controller.update({ theme: 'light' })).toBe(true)
  expect(await readMobileSettings()).toEqual({ ...original, theme: 'light' })
  expect(JSON.parse(disk.files.get(current) ?? '{}')).toEqual({ ...original, theme: 'light' })
})

it('keeps automatic renaming off after an interrupted return to React Native', async () => {
  const previous = { ...defaultMobileSettings, autoRename: false, analytics: true, crashReporting: true }
  await writeMobileSettings(previous)
  disk.failPublish = true
  await expect(writeMobileSettings({ ...previous, theme: 'dark' })).rejects.toThrow('interrupted')
  expect(await readMobileSettings()).toEqual({ ...defaultMobileSettings, autoRename: false })
})

it('recovers the previous settings after an interrupted publication', async () => {
  await writeMobileSettings(defaultMobileSettings)
  disk.failPublish = true
  await expect(writeMobileSettings({ ...defaultMobileSettings, autoGit: true })).rejects.toThrow('interrupted')
  expect(await readMobileSettings()).toEqual(defaultMobileSettings)
})

it('preserves a valid backup when replacing a corrupt current file', async () => {
  disk.files.set(current, 'broken')
  disk.files.set(`${current}.backup`, JSON.stringify(defaultMobileSettings))
  disk.failPublish = true
  await expect(writeMobileSettings({ ...defaultMobileSettings, autoGit: true })).rejects.toThrow('interrupted')
  expect(await readMobileSettings()).toEqual(defaultMobileSettings)
})

it('refuses to overwrite unrecoverable settings with defaults', async () => {
  disk.files.set(current, 'broken')
  await expect(writeMobileSettings(defaultMobileSettings)).rejects.toThrow()
  expect(disk.files.get(current)).toBe('broken')
})
