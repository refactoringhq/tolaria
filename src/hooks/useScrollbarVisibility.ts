import { useEffect } from 'react'
import { watchScrollbarPaint } from '../lib/scrollbarPaintWatcher'
import {
  applyScrollbarVisibility,
  isAlwaysShowScrollbarsEnabled,
  rebuildScrollbars,
} from '../lib/scrollbarVisibility'

/** `themeKey` changes whenever scrollbar colours change (light, dark, hybrid sidebar). */
export function useScrollbarVisibility(
  alwaysShowScrollbars: boolean | null | undefined,
  themeKey: string,
): void {
  const alwaysShow = isAlwaysShowScrollbarsEnabled(alwaysShowScrollbars)

  useEffect(() => {
    const changed = applyScrollbarVisibility(document, alwaysShow)
    // WebKit also keeps old scrollbar colours after a theme change until containers are rebuilt.
    if (!changed && alwaysShow) rebuildScrollbars(document)
  }, [alwaysShow, themeKey])

  useEffect(() => (alwaysShow ? watchScrollbarPaint(document) : undefined), [alwaysShow])
}
