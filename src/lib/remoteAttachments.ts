import type { RemoteAttachments } from '../../packages/collab-client/src/remoteAttachments'
import { type RemoteImageImportResult, type RemotePasteImage, importRemoteImagesWith } from '../utils/remoteImagePaste'
import { resolveWebAttachmentUrl } from '../utils/vaultAttachments'
import { assertVaultWritable } from './offline/offlineMode'
import { trackEvent } from './telemetry'
import { createRemoteAttachmentClient } from './vaultBackend'

/**
 * Images on a Tolaria remote (TOL-204), loaded only once an editor needs them: uploads and
 * imports become files under `attachments/` on the server, and notes link them with the same
 * portable `attachments/...` path the desktop app writes. Display goes through an address made
 * here, because the server only answers requests that carry the session's bearer token.
 */

const displayUrls = new Map<string, Promise<string>>()

function attachments(): RemoteAttachments {
  const client = createRemoteAttachmentClient()
  if (!client) throw new Error('No Tolaria remote is configured')
  return client
}

/** Stores a pasted, dropped or picked image; resolves with the path the note links. */
export async function uploadRemoteImage(file: File): Promise<string> {
  assertVaultWritable('uploading an image')
  const client = attachments()
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { path } = await client.save({ filename: file.name, bytes })
  trackEvent('web_attachment_uploaded', { mime_type: file.type || 'unknown', size_bytes: bytes.byteLength })
  return path
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/**
 * An object URL belongs to this page: opened in a tab of its own, a script in an SVG would run
 * with everything the page may do. A data URL has no rights, so an SVG gets one (TOL-659).
 */
function displayUrl(blob: Blob): string | Promise<string> {
  return blob.type === 'image/svg+xml' ? dataUrl(blob) : URL.createObjectURL(blob)
}

function attachmentDisplayUrl(attachmentPath: string): Promise<string> {
  const cached = displayUrls.get(attachmentPath)
  if (cached) return cached

  const loaded = attachments().read(attachmentPath).then(displayUrl)
  displayUrls.set(attachmentPath, loaded)
  // A failed read is retried the next time the image renders.
  loaded.catch(() => displayUrls.delete(attachmentPath))
  return loaded
}

/** The URL an editor shows for an image: one made of its bytes for vault attachments. */
export function resolveRemoteAttachmentUrl(url: string): Promise<string> {
  return resolveWebAttachmentUrl({ url, loadAttachmentUrl: attachmentDisplayUrl })
}

/** Has the server download pasted remote images into the vault, within its SSRF limits. */
export function importRemoteImagesToVault(images: RemotePasteImage[]): Promise<RemoteImageImportResult> {
  assertVaultWritable('importing images')
  const client = attachments()
  return importRemoteImagesWith(images, image => client.importFromUrl(image.url).then(({ path }) => path))
}
