import { isDroppedConnection } from './droppedConnection'

export type SyncFailureKind = 'retry' | 'authentication' | 'conflict' | 'provider' | 'local'

const namedFailures = new Map<string, SyncFailureKind>([
  ['githubNetworkFailed', 'retry'],
  ['githubRequestTimeout', 'retry'],
  ['pushRejected', 'retry'],
  ['syncDeferred', 'retry'],
  ['githubAuthorizationExpired', 'authentication'],
  ['githubAuthorizationFailed', 'authentication'],
  ['githubCredentialStoreFailed', 'authentication'],
  ['linkedFolderUnavailable', 'provider'],
  ['mergeConflict', 'conflict'],
  ['linkedFolderConflict', 'conflict']
])

export function syncFailureKind(error: unknown): SyncFailureKind {
  if (!(error instanceof Error)) return 'local'
  const named = namedFailures.get(error.message)
  if (named) return named
  if (error.name === 'FolderOpenFailure') return 'provider'
  const status = httpStatus(error)
  if ([401, 403].includes(status)) return 'authentication'
  if ([408, 429].includes(status) || status >= 500) return 'retry'
  return isNetworkFailure(error) ? 'retry' : 'local'
}

function isNetworkFailure(error: Error) {
  return error.name === 'AbortError' || /timed out/i.test(error.message) || isDroppedConnection(error)
}

function httpStatus(error: Error) {
  const data = 'data' in error && error.data
  if (!data || typeof data !== 'object' || !('statusCode' in data)) return 0
  return typeof data.statusCode === 'number' ? data.statusCode : 0
}

export function retryRequested(value: unknown) {
  return typeof value === 'object' && value !== null && 'retry' in value && value.retry === true
}
