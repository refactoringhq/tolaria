import { vi } from 'vitest'

const MACOS_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'

/** Makes `isMac()` true. Undo with `vi.restoreAllMocks()`. */
export function mockMacosPlatform(): void {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(MACOS_USER_AGENT)
}
