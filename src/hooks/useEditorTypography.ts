import { useEffect } from 'react'
import { applyEditorTypography, normalizeEditorFontFamily, normalizeEditorFontSize } from '../lib/editorTypography'

export function useEditorTypography(
  fontFamily: string | null | undefined,
  fontSize: number | null | undefined,
): void {
  const normalizedFontFamily = normalizeEditorFontFamily(fontFamily)
  const normalizedFontSize = normalizeEditorFontSize(fontSize)

  useEffect(() => {
    applyEditorTypography(document, { fontFamily: normalizedFontFamily, fontSize: normalizedFontSize })
  }, [normalizedFontFamily, normalizedFontSize])
}
