import type {
  LocalVaultFrontmatter,
  LocalVaultFrontmatterValue,
} from './localVaultFrontmatter'
import {
  canonicalMobileFrontmatterWriteKey,
  isMobileFrontmatterWriteAlias,
} from '../../../../src/utils/systemMetadata'
import {
  parseLocalVaultDocument,
  serializeLocalVaultFrontmatterKey,
  serializeLocalVaultFrontmatterScalar,
} from './localVaultFrontmatter'

type FrontmatterKey = string

const keepsExistingKey = new Set(['status', 'tags'])

export const writeMobileFrontmatterValue = (
  frontmatter: LocalVaultFrontmatter,
  key: FrontmatterKey,
  value: LocalVaultFrontmatterValue | undefined,
): LocalVaultFrontmatter => {
  const canonicalKey = canonicalMobileFrontmatterWriteKey(key)
  const isAlias = isMobileFrontmatterWriteAlias(key)
  const keepExistingKey = keepsExistingKey.has(canonicalKey)
  const writeKey = keepExistingKey
    ? Object.keys(frontmatter).find((existingKey) => canonicalMobileFrontmatterWriteKey(existingKey) === canonicalKey) ?? canonicalKey
    : isAlias ? canonicalKey : key
  const frontmatterWithoutAliases = deleteFrontmatterAliases(frontmatter, canonicalKey, writeKey)

  const nextFrontmatter = { ...frontmatterWithoutAliases }
  if (shouldRemoveFrontmatterValue(value)) {
    Reflect.deleteProperty(nextFrontmatter, writeKey)
    return nextFrontmatter
  }

  nextFrontmatter[writeKey] = value as LocalVaultFrontmatterValue
  return nextFrontmatter
}

export function writeMobileFrontmatterContentValue(
  content: string,
  key: FrontmatterKey,
  value: LocalVaultFrontmatterValue | undefined,
): string {
  const document = parseLocalVaultDocument(content)
  return serializeMobileLocalVaultDocument(
    writeMobileFrontmatterValue(document.frontmatter, key, value),
    document.body,
  )
}

export function serializeMobileLocalVaultDocument(
  frontmatter: LocalVaultFrontmatter,
  body: string,
): string {
  const entries = Object.entries(frontmatter).filter(([, value]) => value !== null && value !== undefined)
  if (entries.length === 0) return body

  return `---\n${entries.map(([key, value]) => serializeFrontmatterEntry(key, value)).join('\n')}\n---\n${body}`
}

function deleteFrontmatterAliases(
  frontmatter: LocalVaultFrontmatter,
  canonicalKey: FrontmatterKey,
  keptKey: FrontmatterKey,
): LocalVaultFrontmatter {
  const nextFrontmatter = { ...frontmatter }
  for (const key of Object.keys(frontmatter)) {
    if (key !== keptKey && canonicalMobileFrontmatterWriteKey(key) === canonicalKey) {
      Reflect.deleteProperty(nextFrontmatter, key)
    }
  }
  return nextFrontmatter
}

function shouldRemoveFrontmatterValue(
  value: LocalVaultFrontmatterValue | undefined,
): boolean {
  return value === undefined || value === null || (Array.isArray(value) && value.length === 0)
}

function serializeFrontmatterEntry(
  key: FrontmatterKey,
  value: LocalVaultFrontmatterValue,
): string {
  const frontmatterKey = serializeLocalVaultFrontmatterKey(key)
  if (Array.isArray(value)) {
    return `${frontmatterKey}:\n${value.map((item) => `  - ${serializeLocalVaultFrontmatterScalar(item)}`).join('\n')}`
  }

  return `${frontmatterKey}: ${serializeLocalVaultFrontmatterScalar(value)}`
}
