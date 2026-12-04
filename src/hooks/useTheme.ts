import { useMemo } from 'react'
import themeConfig from '../theme.json'

type ThemeValue = string | number | Record<string, unknown> | unknown[]

function isThemeBranch(value: ThemeValue): value is Record<string, ThemeValue> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

interface ThemeEntry {
  key: string
  cssKey: string
  value: ThemeValue
}

function isUnitlessThemeNumber({ key, cssKey }: ThemeEntry): boolean {
  return /weight|lineHeight|opacity/i.test(key)
    || cssKey.includes('line-height')
    || cssKey.includes('font-weight')
}

function themeCssValue(entry: ThemeEntry, value: string | number): string {
  if (typeof value !== 'number') return String(value)
  if (isUnitlessThemeNumber(entry)) return String(value)
  return `${value}px`
}

function themeEntryVars(entry: ThemeEntry): Record<string, string> {
  const { cssKey, value } = entry
  if (Array.isArray(value)) return {} // skip arrays (e.g. nestedBulletSymbols)
  if (isThemeBranch(value)) return flattenTheme(value, `${cssKey}-`)
  if (typeof value !== 'string' && typeof value !== 'number') return {}
  return { [cssKey]: themeCssValue(entry, value) }
}

/** Convert a nested theme config object into a flat map of CSS custom properties */
function flattenTheme(
  obj: Record<string, ThemeValue>,
  prefix = '--'
): Record<string, string> {
  const result: Record<string, string> = {}

  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) continue
    Object.assign(result, themeEntryVars({ key, cssKey: `${prefix}${camelToKebab(key)}`, value }))
  }

  return result
}

/**
 * Settings > Appearance sets `--editor-user-font-family` and `--editor-font-scale` on the
 * document root (see `applyEditorTypography`); every editor font size scales together.
 */
function withEditorTypographyOverrides(vars: Record<string, string>): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [key, value] of Object.entries(vars)) {
    Reflect.set(result, key, key.endsWith('-font-size') ? `calc(${value} * var(--editor-font-scale, 1))` : value)
  }
  result['--editor-font-family'] = `var(--editor-user-font-family, ${vars['--editor-font-family']})`
  return result
}

function camelToKebab(str: string): string {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
}

export function useEditorTheme() {
  const { cssVars, styleString } = useMemo(() => {
    const vars = withEditorTypographyOverrides(flattenTheme(themeConfig as Record<string, ThemeValue>))
    const str = Object.entries(vars)
      .map(([k, v]) => `${k}: ${v};`)
      .join('\n')
    return { cssVars: vars, styleString: str }
  }, [])

  return { themeConfig, cssVars, styleString }
}
