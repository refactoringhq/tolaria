import { describe, expect, it } from 'vitest'
import {
  nativeWysiwygDocumentWithExternalLink,
  nativeWysiwygDocumentWithoutExternalLink
} from './MobileWysiwygExternalLinkBridgeModel'

describe('native WYSIWYG external link bridge model', () => {
  it('replaces a selected link label and target without changing surrounding text', () => {
    expect(
      nativeWysiwygDocumentWithExternalLink({
        json: {
          content: [
            {
              content: [{ text: 'Read Tolaria docs today', type: 'text' }],
              type: 'paragraph'
            }
          ],
          type: 'doc'
        },
        href: 'https://new.example/docs',
        label: 'Updated docs',
        selection: { from: 6, to: 18 }
      })
    ).toEqual({
      content: [
        {
          content: [
            { text: 'Read ', type: 'text' },
            {
              marks: [{ attrs: { href: 'https://new.example/docs' }, type: 'link' }],
              text: 'Updated docs',
              type: 'text'
            },
            { text: ' today', type: 'text' }
          ],
          type: 'paragraph'
        }
      ],
      type: 'doc'
    })
  })

  it('removes link marks from the selected text range', () => {
    expect(nativeWysiwygDocumentWithoutExternalLink(removalInput)).toEqual(removalExpected)
  })

  it('returns null when the selected range does not contain an external link mark', () => {
    expect(
      nativeWysiwygDocumentWithoutExternalLink({
        json: {
          content: [
            {
              content: [{ text: 'Tolaria', type: 'text' }],
              type: 'paragraph'
            }
          ],
          type: 'doc'
        },
        selection: { from: 1, to: 8 }
      })
    ).toBeNull()
  })

  it('can remove all link marks when selection is unavailable', () => {
    expect(
      nativeWysiwygDocumentWithoutExternalLink({
        json: {
          content: [
            {
              content: [
                {
                  marks: [
                    {
                      attrs: { href: 'https://tolaria.app/docs' },
                      type: 'link'
                    }
                  ],
                  text: 'Tolaria',
                  type: 'text'
                }
              ],
              type: 'paragraph'
            }
          ],
          type: 'doc'
        }
      })
    ).toEqual({
      content: [
        {
          content: [
            {
              text: 'Tolaria',
              type: 'text'
            }
          ],
          type: 'paragraph'
        }
      ],
      type: 'doc'
    })
  })
})

const removalInput = {
  json: {
    content: [
      {
        content: [
          {
            marks: [
              {
                attrs: { href: 'https://tolaria.app/docs' },
                type: 'link'
              }
            ],
            text: 'Tolaria',
            type: 'text'
          },
          {
            marks: [{ attrs: { href: 'https://example.com' }, type: 'link' }],
            text: ' docs',
            type: 'text'
          }
        ],
        type: 'paragraph'
      }
    ],
    type: 'doc'
  },
  selection: { from: 1, to: 8 }
}

const removalExpected = {
  content: [
    {
      content: [
        { text: 'Tolaria', type: 'text' },
        {
          marks: [{ attrs: { href: 'https://example.com' }, type: 'link' }],
          text: ' docs',
          type: 'text'
        }
      ],
      type: 'paragraph'
    }
  ],
  type: 'doc'
}
