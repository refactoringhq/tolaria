/**
 * Whether AI agents and MCP tools may use a vault (ADR 0333, ADR 0334).
 * Isolated: AI started in the vault sees only that vault, and AI started
 * elsewhere does not see it.
 */
export type VaultAiAccess = 'shared' | 'isolated' | 'off'

export interface VaultOption {
  label: string
  path: string
  alias?: string
  shortLabel?: string | null
  color?: string | null
  icon?: string | null
  mounted?: boolean
  managedDefault?: boolean
  available?: boolean
  aiAccess?: VaultAiAccess
}
