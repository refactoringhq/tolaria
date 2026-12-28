import type { MobileProperty, MobilePropertyValue } from './mobileWorkspaceModel'

export function humanizeRelationshipKey(label: string): string {
  return label.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase())
}

export function mobileProperties(properties: Record<string, unknown>): MobileProperty[] {
  return Object.entries(properties).map(([key, value]) => ({
    key,
    label: humanizeRelationshipKey(key),
    value: mobilePropertyValue(value)
  }))
}

export function mobilePropertyValue(value: unknown): MobilePropertyValue {
  if (Array.isArray(value)) return value.flatMap(scalarPropertyArrayItem)
  return isMobilePropertyScalar(value) ? value : ''
}

function scalarPropertyArrayItem(value: unknown): string[] {
  return isMobilePropertyScalar(value) ? [String(value)] : []
}

function isMobilePropertyScalar(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
}
