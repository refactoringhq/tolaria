import { isMac } from './platform'

/**
 * ⌘ on macOS, where Control has its own meanings (text movement, secondary click).
 * Other platforms accept either modifier.
 */
export function hasCommandModifier(event: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return isMac() ? event.metaKey && !event.ctrlKey : event.metaKey || event.ctrlKey
}
