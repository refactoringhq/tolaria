import type { TiptapJsonNode } from '../../workspace/mobileDocumentContent'
import {
  mobileMarkdownSourceBlockFormat,
  mobileMarkdownSourceBlockLines
} from '../../workspace/mobileMarkdownSourceBlocks'
import type { NativeWysiwygMarkdownBlockAction } from './MobileWysiwygFormatCommands'

export function nativeWysiwygMarkdownBlockNode(
  action: NativeWysiwygMarkdownBlockAction
): TiptapJsonNode {
  if (action === 'codeBlock') return codeBlockNode()
  if (action === 'mathBlock') return mathBlockNode()
  if (action === 'table') return tableNode()
  return sourceParagraph(mobileMarkdownSourceBlockLines(action))
}

function codeBlockNode(): TiptapJsonNode {
  return {
    attrs: { language: 'text' },
    content: [
      {
        text: mobileMarkdownSourceBlockFormat('codeBlock')?.fallback ?? '',
        type: 'text'
      }
    ],
    type: 'codeBlock'
  }
}

function mathBlockNode(): TiptapJsonNode {
  return {
    attrs: {
      latex: mobileMarkdownSourceBlockFormat('mathBlock')?.fallback ?? ''
    },
    type: 'mathBlock'
  }
}

function tableNode(): TiptapJsonNode {
  return {
    content: [
      tableRow('tableHeader', ['Column', 'Value']),
      tableRow('tableCell', ['Item', 'Detail'])
    ],
    type: 'table'
  }
}

function tableRow(cellType: 'tableCell' | 'tableHeader', cells: string[]): TiptapJsonNode {
  return {
    content: cells.map(cell => tableCell(cellType, cell)),
    type: 'tableRow'
  }
}

function tableCell(cellType: 'tableCell' | 'tableHeader', text: string): TiptapJsonNode {
  return {
    content: [{ content: [{ text, type: 'text' }], type: 'paragraph' }],
    type: cellType
  }
}

function sourceParagraph(lines: string[]): TiptapJsonNode {
  return {
    content: lines.flatMap((line, index): TiptapJsonNode[] => [
      ...(index > 0 ? [{ type: 'hardBreak' }] : []),
      ...(line ? [{ text: line, type: 'text' }] : [])
    ]),
    type: 'paragraph'
  }
}
