import { useEffect } from 'react'
import { applyScrollbarVisibility, isAlwaysShowScrollbarsEnabled } from '../lib/scrollbarVisibility'

export function useScrollbarVisibility(alwaysShowScrollbars: boolean | null | undefined): void {
  const alwaysShow = isAlwaysShowScrollbarsEnabled(alwaysShowScrollbars)

  useEffect(() => {
    applyScrollbarVisibility(document, alwaysShow)
  }, [alwaysShow])
}
