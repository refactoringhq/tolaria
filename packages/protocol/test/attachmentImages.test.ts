import { describe, expect, it } from 'vitest'
import { attachmentImageType } from '../src/attachmentImages.ts'

describe('the media type of an image among the attachments', () => {
  it.each([
    ['attachments/trip.png', 'image/png'],
    ['attachments/trip.JPG', 'image/jpeg'],
    ['attachments/trip.jpeg', 'image/jpeg'],
    ['attachments/2027/trip.webp', 'image/webp'],
    ['attachments/trip.avif', 'image/avif'],
    ['attachments/trip.gif', 'image/gif'],
    ['attachments/trip.bmp', 'image/bmp'],
    ['attachments/trip.tif', 'image/tiff'],
    ['attachments/trip.tiff', 'image/tiff'],
    ['attachments/trip.svg', 'image/svg+xml'],
    ['attachments/salaries.md.png', 'image/png'],
  ])('knows %s', (path, type) => {
    expect(attachmentImageType(path)).toBe(type)
  })

  it.each([
    'trip.png',
    'images/trip.png',
    'Attachments/trip.png',
    'attachments',
    'attachments.png',
    'my/attachments/trip.png',
    '/attachments/trip.png',
    'attachments/trip',
    'attachments/trip.png/salaries.pdf',
    'attachments/salaries.pdf',
    'attachments/salaries.md',
    'attachments/trip.html',
    'attachments/trip.xml',
    'attachments/trip.png.txt',
    'attachments/trip.png\n',
    'attachments/trip.png ',
    'attachments/trip.constructor',
    'attachments/trip.__proto__',
  ])('has none for %j', (path) => {
    expect(attachmentImageType(path)).toBeNull()
  })
})
