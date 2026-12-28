/// <reference lib="webworker" />

// Polyfills must be installed before PDF.js handles its first message.
import './pdfPreviewWorkerPolyfills'
import 'pdfjs-dist/legacy/build/pdf.worker.mjs'
