import { isMac } from './platform'

/**
 * Whether a key belongs to an open input method (Japanese, Chinese…). WebKit ends the composition
 * before the Return that confirms it, so that keydown is only recognizable by key code 229.
 */
export function isMacosCompositionKey(event: Event | undefined): boolean {
  return isMac() && event instanceof KeyboardEvent && (event.isComposing || event.keyCode === 229)
}
