import { isMac } from './platform'

/** Translated Properties labels include the default shortcut, which is ⌥⌘I on macOS. */
export function withPlatformPropertiesShortcut(label: string): string {
  return isMac() ? label.replace('⌘⇧I', '⌥⌘I') : label
}
