import { useEffect } from 'react'
import { translate, type AppLocale, type TranslationKey } from '../lib/i18n'
import { subscribeToExternalOpenFailures, type ExternalOpenFailure } from '../utils/externalOpenFailure'

function externalOpenFailureKey({ target, copied }: ExternalOpenFailure): TranslationKey {
  if (target === 'file') return 'externalOpen.fileFailed'
  return copied ? 'externalOpen.linkFailedCopied' : 'externalOpen.linkFailed'
}

/** Shows a toast whenever the system opener fails to open a link or file in this window. */
export function useExternalOpenFailureToast(locale: AppLocale, onToast: (message: string | null) => void): void {
  useEffect(() => subscribeToExternalOpenFailures((failure) => {
    onToast(translate(locale, externalOpenFailureKey(failure)))
  }), [locale, onToast])
}
