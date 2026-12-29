/** What an image in the vault is served as, by the ending of its name. */
const IMAGE_TYPES = new Map([
  ['avif', 'image/avif'],
  ['bmp', 'image/bmp'],
  ['gif', 'image/gif'],
  ['jpeg', 'image/jpeg'],
  ['jpg', 'image/jpeg'],
  ['png', 'image/png'],
  ['svg', 'image/svg+xml'],
  ['tif', 'image/tiff'],
  ['tiff', 'image/tiff'],
  ['webp', 'image/webp'],
])

/** Where notes keep their images. */
export const ATTACHMENTS_FOLDER = 'attachments'

/** The media type of an image among the vault's attachments; null for every other file. */
export function attachmentImageType(path: string): string | null {
  if (!path.startsWith(`${ATTACHMENTS_FOLDER}/`)) return null
  const extension = /\.([a-z]+)$/i.exec(path)?.[1] ?? ''
  return IMAGE_TYPES.get(extension.toLowerCase()) ?? null
}
