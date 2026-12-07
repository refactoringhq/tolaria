/** Whether AI agents and MCP tools may use a vault (ADR 0329). */
export type VaultAiAccess = 'shared' | 'off'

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
