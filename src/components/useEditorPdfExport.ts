import { createElement, useCallback, useEffect, useState, type MutableRefObject } from 'react'
import type { ReactNode } from 'react'
import { translate, type AppLocale } from '../lib/i18n'
import { PdfPaperSizeDialog } from './PdfPaperSizeDialog'
import { trackNotePdfExportFailed } from '../lib/productAnalytics'
import { defaultNotePdfPaperSize, notePdfExportFilename, printActiveNoteAsPdf, type NotePdfExportSource, type NotePdfPaperSize } from '../utils/notePdfExport'
import type { VaultEntry } from '../types'
import { isMarkdownEntry } from '../utils/typeDefinitions'
import { isHtmlFileEntry } from '../utils/filePreview'
import { errorMessage } from '../utils/vaultErrors'

interface EditorPdfExportTab {
  entry: VaultEntry
}

interface UseEditorPdfExportParams {
  activeTab: EditorPdfExportTab | null
  diffMode: boolean
  handleToggleDiffExclusive: () => void | Promise<void>
  handleToggleRawExclusive: () => void
  locale?: AppLocale
  onToast?: (message: string | null) => void
  pdfExportRef?: MutableRefObject<((source?: NotePdfExportSource) => void) | null>
  rawMode: boolean
}

interface PreparePdfExportModeParams {
  diffMode: boolean
  handleToggleDiffExclusive: () => void | Promise<void>
  handleToggleRawExclusive: () => void
  rawMode: boolean
  setPendingSource: (source: NotePdfExportSource | null) => void
  source: NotePdfExportSource
}

interface PdfExportErrorParams {
  error: unknown
  locale: AppLocale
  onToast?: (message: string | null) => void
}

interface PendingPdfExportParams {
  activeTab: EditorPdfExportTab | null
  diffMode: boolean
  locale: AppLocale
  onToast?: (message: string | null) => void
  pendingSource: NotePdfExportSource | null
  paperSize: NotePdfPaperSize
  rawMode: boolean
  setPendingSource: (source: NotePdfExportSource | null) => void
}

function isPdfExportableTab(activeTab: EditorPdfExportTab | null): activeTab is EditorPdfExportTab {
  return Boolean(activeTab && (isMarkdownEntry(activeTab.entry) || isHtmlFileEntry(activeTab.entry)))
}

function reportPdfExportError({ error, locale, onToast }: PdfExportErrorParams): void {
  onToast?.(
    translate(locale, 'editor.exportPdf.failed', {
      error: errorMessage(error),
    }),
  )
}

async function preparePdfExportMode({
  diffMode,
  handleToggleDiffExclusive,
  handleToggleRawExclusive,
  rawMode,
  setPendingSource,
  source,
}: PreparePdfExportModeParams): Promise<void> {
  if (diffMode) await Promise.resolve(handleToggleDiffExclusive())
  if (rawMode) handleToggleRawExclusive()
  setPendingSource(source)
}

function usePendingPdfExport({
  activeTab,
  diffMode,
  locale,
  onToast,
  pendingSource,
  paperSize,
  rawMode,
  setPendingSource,
}: PendingPdfExportParams): void {
  useEffect(() => {
    if (!pendingSource || diffMode || rawMode || !isPdfExportableTab(activeTab)) return

    let cancelled = false
    const defaultFilename = notePdfExportFilename(activeTab.entry.filename)

    void printActiveNoteAsPdf({ defaultFilename, paperSize, source: pendingSource })
      .catch((error: unknown) => {
        if (!cancelled) reportPdfExportError({ error, locale, onToast })
      })
      .finally(() => {
        if (!cancelled) setPendingSource(null)
      })

    return () => {
      cancelled = true
    }
  }, [activeTab, diffMode, locale, onToast, paperSize, pendingSource, rawMode, setPendingSource])
}

function useRegisteredPdfExportHandler(
  pdfExportRef: MutableRefObject<((source?: NotePdfExportSource) => void) | null> | undefined,
  exportNoteAsPdf: (source?: NotePdfExportSource) => void,
): void {
  useEffect(() => {
    if (!pdfExportRef) return undefined

    pdfExportRef.current = exportNoteAsPdf
    return () => {
      if (pdfExportRef.current === exportNoteAsPdf) {
        pdfExportRef.current = null
      }
    }
  }, [exportNoteAsPdf, pdfExportRef])
}

export function useEditorPdfExport(options: UseEditorPdfExportParams): { dialog: ReactNode; exportNoteAsPdf: (source?: NotePdfExportSource) => void } {
  const {
    activeTab,
    diffMode,
    handleToggleDiffExclusive,
    handleToggleRawExclusive,
    locale = 'en',
    onToast,
    pdfExportRef,
    rawMode,
  } = options
  const [pendingSource, setPendingSource] = useState<NotePdfExportSource | null>(null)
  const [dialogSource, setDialogSource] = useState<NotePdfExportSource | null>(null)
  const [paperSize, setPaperSize] = useState<NotePdfPaperSize>(() => defaultNotePdfPaperSize(locale))

  const exportNoteAsPdf = useCallback(
    (source: NotePdfExportSource = 'breadcrumb') => {
    if (!isPdfExportableTab(activeTab)) {
      trackNotePdfExportFailed(source, 'export_unavailable')
      onToast?.(translate(locale, 'editor.exportPdf.unavailable'))
      return
    }
    setPaperSize(defaultNotePdfPaperSize(locale))

    void preparePdfExportMode({
      diffMode,
      handleToggleDiffExclusive,
      handleToggleRawExclusive,
      rawMode,
      setPendingSource: setDialogSource,
      source,
      }).catch((error: unknown) => {
      reportPdfExportError({ error, locale, onToast })
    })
    },
    [activeTab, diffMode, handleToggleDiffExclusive, handleToggleRawExclusive, locale, onToast, rawMode],
  )

  usePendingPdfExport({
    activeTab,
    diffMode,
    locale,
    onToast,
    pendingSource,
    paperSize,
    rawMode,
    setPendingSource,
  })
  useRegisteredPdfExportHandler(pdfExportRef, exportNoteAsPdf)

  const confirmExport = useCallback(() => {
    setPendingSource(dialogSource)
    setDialogSource(null)
  }, [dialogSource])
  const cancelExport = useCallback(() => setDialogSource(null), [])
  const dialog: ReactNode = createElement(PdfPaperSizeDialog, {
    locale,
    onCancel: cancelExport,
    onConfirm: confirmExport,
    onPaperSizeChange: setPaperSize,
    open: dialogSource !== null,
    paperSize,
  })

  return { dialog, exportNoteAsPdf }
}
