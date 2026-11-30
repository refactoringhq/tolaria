import { isTauri } from '../../mock-tauri'
import { remoteVaultConfig } from '../vaultBackend/remoteConfig'
import {
  AccountAiError,
  readAccountAiModel,
  removeAccountAiModel,
  saveAccountAiModel,
  type AccountAiModel,
  type AccountAiModelRequest,
} from './accountAiApi'

/**
 * The page's view of the account's AI model (TOL-423): whether this page chats through the hosted
 * front at all (`off` on the desktop and the demo build), and which model the account saved.
 * Read once when first needed and again after the user saves or removes a key.
 */
export interface AccountAiState {
  /** `unknown` until the first answer; `unavailable` without the hosted AI API. */
  status: 'off' | 'unknown' | 'available' | 'unavailable'
  model: AccountAiModel | null
}

const OFF: AccountAiState = { status: 'off', model: null }
const UNKNOWN: AccountAiState = { status: 'unknown', model: null }

/** Only the web build talking to a server has the hosted front, and its AI API, next to it. */
export function accountAiActive(): boolean {
  return !isTauri() && remoteVaultConfig() !== null
}

let state: AccountAiState | null = null
let loading: Promise<void> | null = null
/** Bumped by every save and removal, so a read that started before one never undoes it. */
let generation = 0
const listeners = new Set<() => void>()

function publish(next: AccountAiState): void {
  state = next
  for (const listener of listeners) listener()
}

async function load(): Promise<void> {
  const started = generation
  try {
    const model = await readAccountAiModel()
    if (started === generation) publish({ status: 'available', model })
  } catch (error) {
    const unavailable = error instanceof AccountAiError && error.code === 'unavailable'
    if (unavailable && started === generation) publish({ status: 'unavailable', model: null })
  }
}

/** Reads the account's model again; one read at a time. A failed read keeps what was known. */
export function refreshAccountAi(): Promise<void> {
  if (!accountAiActive()) return Promise.resolve()
  loading ??= load().finally(() => {
    loading = null
  })
  return loading
}

export function getAccountAi(): AccountAiState {
  if (state) return state
  state = accountAiActive() ? UNKNOWN : OFF
  if (state === UNKNOWN) void refreshAccountAi()
  return state
}

export function subscribeAccountAi(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Saves a model and key on the account; the key goes to the front once and is not kept here. */
export async function saveAccountAi(request: AccountAiModelRequest): Promise<AccountAiModel> {
  const model = await saveAccountAiModel(request)
  generation += 1
  publish({ status: 'available', model })
  return model
}

export async function removeAccountAi(): Promise<void> {
  await removeAccountAiModel()
  generation += 1
  publish({ status: 'available', model: null })
}

/** Tests only. */
export function resetAccountAiForTests(next: AccountAiState | null = null): void {
  state = next
  loading = null
  listeners.clear()
}
