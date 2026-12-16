const TIMELINE_PERIOD_DELIMITER_PATTERN = /^(\s*)(.*?)(:\s+.*)$/u
const TIMELINE_NON_PERIOD_LINE_PATTERN = /^\s*(?:$|%%|#|title\b|section\b|accTitle\s*:|accDescr\s*:|accDescr\s*\{|\})/iu
const LAYOUT_CONFIG_KEY_PATTERN = /(?:^|[\s{,'"])layout['"]?\s*:/mu
const FRONTMATTER_FENCE = '---'
const TIMELINE_KEYWORD = 'timeline'
const MINDMAP_KEYWORD = 'mindmap'
const STATEMENT_WORD_SEPARATOR = /\s/u

// Mermaid lays mindmaps out on spokes by default; the tidy tree puts branches left and right of the root.
const MINDMAP_TREE_LAYOUT = 'tidy-tree'
const MINDMAP_TREE_LAYOUT_DIRECTIVE = `%%{init: {"layout": "${MINDMAP_TREE_LAYOUT}"}}%%`

function frontmatterLineCount(lines: string[]): number {
  if (lines[0]?.trim() !== FRONTMATTER_FENCE) return 0

  const closingIndex = lines.findIndex((line, index) => index > 0 && line.trim() === FRONTMATTER_FENCE)
  return closingIndex === -1 ? 0 : closingIndex + 1
}

function firstStatementIndex(lines: string[]): number {
  const bodyStart = frontmatterLineCount(lines)
  const offset = lines.slice(bodyStart).findIndex((line) => {
    const trimmed = line.trim()
    return trimmed.length > 0 && !trimmed.startsWith('%%')
  })
  return offset === -1 ? -1 : bodyStart + offset
}

function diagramKeyword(statement: string): string {
  return statement.split(STATEMENT_WORD_SEPARATOR, 1)[0].toLowerCase()
}

function encodeTimelinePeriodLabelColons(line: string): string {
  if (TIMELINE_NON_PERIOD_LINE_PATTERN.test(line)) return line

  const match = TIMELINE_PERIOD_DELIMITER_PATTERN.exec(line)
  if (!match) return line

  const [, indent, periodLabel, rest] = match
  if (!periodLabel.trim().includes(':')) return line

  // Mermaid timeline uses ":" as a field separator, so clock labels need entity colons for rendering.
  return `${indent}${periodLabel.replaceAll(':', '&#58;')}${rest}`
}

function withMindmapTreeLayout(lines: string[], headerIndex: number): string[] {
  const configLines = lines.slice(0, headerIndex).join('\n')
  if (LAYOUT_CONFIG_KEY_PATTERN.test(configLines)) return lines

  return [...lines.slice(0, headerIndex), MINDMAP_TREE_LAYOUT_DIRECTIVE, ...lines.slice(headerIndex)]
}

interface MermaidRenderSourceOptions {
  mindmapTreeLayout: boolean
}

/** Adjusts the Mermaid source for rendering only; the note keeps the source as written. */
export function prepareMermaidSourceForRender(
  diagram: string,
  { mindmapTreeLayout }: MermaidRenderSourceOptions,
): string {
  const lines = diagram.split('\n')
  const headerIndex = firstStatementIndex(lines)
  const header = headerIndex === -1 ? '' : lines.at(headerIndex) ?? ''
  const keyword = diagramKeyword(header.trim())

  if (keyword === TIMELINE_KEYWORD) return lines.map(encodeTimelinePeriodLabelColons).join('\n')
  if (mindmapTreeLayout && keyword === MINDMAP_KEYWORD) return withMindmapTreeLayout(lines, headerIndex).join('\n')
  return diagram
}
