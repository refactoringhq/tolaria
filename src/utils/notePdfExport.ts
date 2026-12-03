import type { AppLocale } from '../lib/i18n'
import { trackNotePdfExportFailed, trackNotePdfExportStarted } from '../lib/productAnalytics'
import { isTauri } from '../mock-tauri'

export const NOTE_PDF_EXPORT_CLASS = 'tolaria-note-pdf-exporting'

const DEFAULT_CLEANUP_DELAY_MS = 30_000
const PDF_EXTENSION = '.pdf'
const UNSAFE_FILENAME_CHARACTERS = '<>:"/\\|?*'

export type NotePdfExportSource = 'breadcrumb' | 'app_command' | 'note_list_context_menu'
export type NotePdfPaperSize = 'A4' | 'Letter'
export type NotePdfExportFailureReason = 'export_unavailable' | 'export_error'

export class NotePdfExportUnavailableError extends Error {
  constructor() {
    super('PDF export is not available in this window.')
    this.name = 'NotePdfExportUnavailableError'
  }
}

interface NotePdfExportOptions {
  canSaveNativePdf?: () => Promise<boolean>
  cleanupDelayMs?: number
  defaultFilename?: string
  documentObject?: Document
  nativePrint?: (paperSize: NotePdfPaperSize) => Promise<void>
  nativeSavePdf?: (outputPath: string) => Promise<void>
  paperSize?: NotePdfPaperSize
  print?: () => void | Promise<void>
  saveDialog?: (defaultFilename: string) => Promise<string | null>
  source: NotePdfExportSource
  windowObject?: Window
}

export function defaultNotePdfPaperSize(locale: AppLocale, systemLocale = navigator.language): NotePdfPaperSize {
  if (locale !== 'en') return 'A4'
  const region = systemLocale.replace('_', '-').split('-').at(-1)?.toUpperCase()
  return region === 'US' || region === 'CA' ? 'Letter' : 'A4'
}

function applyPdfPaperSize(documentObject: Document, paperSize: NotePdfPaperSize): () => void {
  const style = documentObject.createElement('style')
  style.id = 'tolaria-pdf-page-size'
  style.textContent = `@page { size: ${paperSize}; margin: 18mm; }`
  documentObject.head.append(style)
  return () => style.remove()
}

type ResolvedPdfExport = {
  cleanupAfterRun: boolean
  run: () => void | Promise<void>
}
type PdfExportResolution = ResolvedPdfExport | 'cancelled' | null

function waitForPrintStyles(windowObject: Window): Promise<void> {
  return new Promise((resolve) => {
    windowObject.requestAnimationFrame(() => {
      windowObject.requestAnimationFrame(() => {
        resolve()
      })
    })
  })
}

export function cleanupNotePdfExportPrintMode(documentObject: Document = document): void {
  documentObject.body.classList.remove(NOTE_PDF_EXPORT_CLASS)
}

function schedulePrintModeCleanup(documentObject: Document, windowObject: Window, cleanupDelayMs: number): () => void {
  let cleaned = false
  let timeoutId: number | null = null

  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    cleanupNotePdfExportPrintMode(documentObject)
    windowObject.removeEventListener('afterprint', cleanup)
    if (timeoutId !== null) windowObject.clearTimeout(timeoutId)
  }

  windowObject.addEventListener('afterprint', cleanup)
  timeoutId = windowObject.setTimeout(cleanup, cleanupDelayMs)
  return cleanup
}

function resolvePrintFunction(
  windowObject: Window,
  { print }: Pick<NotePdfExportOptions, 'print'>,
): PdfExportResolution {
  if (print) return { cleanupAfterRun: false, run: print }
  return typeof windowObject.print === 'function'
    ? {
        cleanupAfterRun: false,
        run: () => {
          windowObject.print()
        },
      }
    : null
}

function ensurePdfExtension(path: string): string {
  return path.toLowerCase().endsWith(PDF_EXTENSION) ? path : `${path}${PDF_EXTENSION}`
}

function stripExportableExtension(filename: string): string {
  return filename.replace(/\.(?:html?|markdown|md)$/i, '')
}

function sanitizeFilenameStem(filename: string): string {
  return Array.from(filename, (character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint < 32 || UNSAFE_FILENAME_CHARACTERS.includes(character) ? '-' : character
  }).join('')
}

export function notePdfExportFilename(filename = 'Untitled Note'): string {
  const stem = sanitizeFilenameStem(stripExportableExtension(filename)).trim()
  return `${stem || 'Untitled Note'}${PDF_EXTENSION}`
}

async function openPdfSaveDialog(defaultFilename: string): Promise<string | null> {
  const { save } = await import('@tauri-apps/plugin-dialog')
  const outputPath = await save({
    defaultPath: defaultFilename,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  })
  return typeof outputPath === 'string' ? ensurePdfExtension(outputPath) : null
}

async function saveCurrentNativeWebviewPdf(outputPath: string): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('export_current_webview_pdf', { outputPath })
}

async function canSaveCurrentNativeWebviewPdf(): Promise<boolean> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<boolean>('can_export_current_webview_pdf')
}

async function printCurrentNativeWebview(paperSize: NotePdfPaperSize): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core')
  await invoke('print_current_webview', { paperSize })
}

async function resolveNativePdfExport({
  canSaveNativePdf = canSaveCurrentNativeWebviewPdf,
  defaultFilename = notePdfExportFilename(),
  nativePrint = printCurrentNativeWebview,
  nativeSavePdf = saveCurrentNativeWebviewPdf,
  paperSize = 'A4',
  saveDialog = openPdfSaveDialog,
}: Pick<
  NotePdfExportOptions,
  'canSaveNativePdf' | 'defaultFilename' | 'nativePrint' | 'nativeSavePdf' | 'paperSize' | 'saveDialog'
>): Promise<PdfExportResolution> {
  if (!(await canSaveNativePdf())) {
    return { cleanupAfterRun: false, run: () => nativePrint(paperSize) }
  }

  return resolveNativeSavePdf(defaultFilename, nativeSavePdf, saveDialog)
}

async function resolveNativeSavePdf(
  defaultFilename: string,
  nativeSavePdf: (outputPath: string) => Promise<void>,
  saveDialog: (defaultFilename: string) => Promise<string | null>,
): Promise<PdfExportResolution> {
  const outputPath = await saveDialog(defaultFilename)
  if (!outputPath) return 'cancelled'

  return {
    cleanupAfterRun: true,
    run: () => nativeSavePdf(outputPath),
  }
}

async function resolvePdfExport(
  windowObject: Window,
  options: Pick<
    NotePdfExportOptions,
    'canSaveNativePdf' | 'defaultFilename' | 'nativePrint' | 'nativeSavePdf' | 'paperSize' | 'print' | 'saveDialog'
  >,
): Promise<PdfExportResolution> {
  if (isTauri()) return resolveNativePdfExport(options)
  return resolvePrintFunction(windowObject, options)
}

export async function printActiveNoteAsPdf(options: NotePdfExportOptions): Promise<void> {
  const {
    cleanupDelayMs = DEFAULT_CLEANUP_DELAY_MS,
    canSaveNativePdf,
    defaultFilename,
    documentObject = document,
    nativePrint,
    nativeSavePdf,
    paperSize = 'A4',
    print,
    saveDialog,
    source,
    windowObject = window,
  } = options
  const exportDocument = await resolvePdfExport(windowObject, {
    canSaveNativePdf,
    defaultFilename,
    nativePrint,
    nativeSavePdf,
    paperSize,
    print,
    saveDialog,
  })
  if (exportDocument === 'cancelled') return
  if (!exportDocument) {
    trackNotePdfExportFailed(source, 'export_unavailable')
    throw new NotePdfExportUnavailableError()
  }

  trackNotePdfExportStarted(source, paperSize)
  documentObject.body.classList.add(NOTE_PDF_EXPORT_CLASS)
  const removePaperSize = applyPdfPaperSize(documentObject, paperSize)
  const cleanup = schedulePrintModeCleanup(documentObject, windowObject, cleanupDelayMs)
  windowObject.addEventListener('afterprint', removePaperSize, { once: true })

  try {
    await waitForPrintStyles(windowObject)
    await exportDocument.run()
    cleanupAfterPdfExport(exportDocument, removePaperSize)
  } catch (error) {
    cleanup()
    removePaperSize()
    trackNotePdfExportFailed(source, 'export_error')
    throw error
  }
}

function cleanupAfterPdfExport(
  exportDocument: ResolvedPdfExport,
  removePaperSize: () => void,
): void {
  if (exportDocument.cleanupAfterRun) removePaperSize()
}
