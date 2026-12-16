import { describe, expect, it } from 'vitest'
import { prepareMermaidSourceForRender as prepareWithOptions } from './mermaidRenderSource'

function prepareMermaidSourceForRender(diagram: string): string {
  return prepareWithOptions(diagram, { mindmapTreeLayout: true })
}

const TREE_LAYOUT = '%%{init: {"layout": "tidy-tree"}}%%'

describe('prepareMermaidSourceForRender', () => {
  it('leaves flowcharts and other diagram types unchanged', () => {
    const flowchart = 'flowchart LR\n  A[Draft] --> B[Saved]'
    expect(prepareMermaidSourceForRender(flowchart)).toBe(flowchart)
    expect(prepareMermaidSourceForRender('')).toBe('')
  })

  it('lays mindmaps out as a tree right before the mindmap statement', () => {
    expect(prepareMermaidSourceForRender('%% ideas\nmindmap\n  root((Ideas))\n    One')).toBe(
      `%% ideas\n${TREE_LAYOUT}\nmindmap\n  root((Ideas))\n    One`,
    )
  })

  it('keeps mindmap frontmatter at the top of the source', () => {
    const source = '---\ntitle: Ideas\n---\nmindmap\n  root((Ideas))'
    expect(prepareMermaidSourceForRender(source)).toBe(
      `---\ntitle: Ideas\n---\n${TREE_LAYOUT}\nmindmap\n  root((Ideas))`,
    )
  })

  it('keeps a layout the note already chose for its mindmap', () => {
    const frontmatterLayout = '---\nconfig:\n  layout: cose-bilkent\n---\nmindmap\n  root((Ideas))'
    const directiveLayout = '%%{init: {"layout": "elk"}}%%\nmindmap\n  root((Ideas))'
    expect(prepareMermaidSourceForRender(frontmatterLayout)).toBe(frontmatterLayout)
    expect(prepareMermaidSourceForRender(directiveLayout)).toBe(directiveLayout)
  })

  it('does not read a layout word inside mindmap labels as configuration', () => {
    const source = 'mindmap\n  root((Page layout: grids))'
    expect(prepareMermaidSourceForRender(source)).toBe(`${TREE_LAYOUT}\n${source}`)
  })

  it('encodes clock colons in timeline period labels, also after frontmatter', () => {
    expect(prepareMermaidSourceForRender('---\ntitle: Day\n---\ntimeline\n    08:00 : Wake up\n    title x')).toBe(
      '---\ntitle: Day\n---\ntimeline\n    08&#58;00 : Wake up\n    title x',
    )
  })

  it('leaves mindmaps unchanged when the tree layout is off', () => {
    const source = 'mindmap\n  root((Ideas))'
    expect(prepareWithOptions(source, { mindmapTreeLayout: false })).toBe(source)
  })

  it('treats an unclosed frontmatter fence as diagram text', () => {
    const source = '---\nmindmap'
    expect(prepareMermaidSourceForRender(source)).toBe(source)
  })

  it('reads the diagram keyword as a whole word in any case', () => {
    expect(prepareMermaidSourceForRender('timeline LR\n    08:00 : Wake up')).toBe('timeline LR\n    08&#58;00 : Wake up')
    expect(prepareMermaidSourceForRender('  MINDMAP\n  root')).toBe(`${TREE_LAYOUT}\n  MINDMAP\n  root`)
    expect(prepareMermaidSourceForRender('mindmaps\n  root')).toBe('mindmaps\n  root')
    expect(prepareMermaidSourceForRender('%% only a comment')).toBe('%% only a comment')
  })
})
