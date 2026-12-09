export const EXTERNAL_OPEN_FAILED_EVENT = 'tolaria:external-open-failed'

export interface ExternalOpenFailure {
  target: 'link' | 'file'
  copied: boolean
}

type ExternalOpenFailureListener = (failure: ExternalOpenFailure) => void

/** Tells the active window that the system opener could not open a link or file. */
export function reportExternalOpenFailure(failure: ExternalOpenFailure): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<ExternalOpenFailure>(EXTERNAL_OPEN_FAILED_EVENT, { detail: failure }))
}

export function subscribeToExternalOpenFailures(listener: ExternalOpenFailureListener): () => void {
  const handleFailure = (event: Event) => {
    listener((event as CustomEvent<ExternalOpenFailure>).detail)
  }
  window.addEventListener(EXTERNAL_OPEN_FAILED_EVENT, handleFailure)
  return () => window.removeEventListener(EXTERNAL_OPEN_FAILED_EVENT, handleFailure)
}
