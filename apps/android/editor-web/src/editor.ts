import { Editor, Extension, InputRule, Node, mergeAttributes } from '@tiptap/core'
import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import { Table } from '@tiptap/extension-table'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { TableRow } from '@tiptap/extension-table-row'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import Typography from '@tiptap/extension-typography'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import { mobileMarkdownBodyToTentapHtml } from '../../../mobile/src/workspace/mobileMarkdownHtmlBlocks'
import { tiptapJsonToMobileMarkdown, WIKILINK_HREF_PREFIX } from '../../../mobile/src/workspace/mobileTiptapMarkdown'

interface AndroidBridge {
  onReady(): void
  onMarkdownChanged(noteId: string, markdown: string, activeStateJson: string): void
  onSelectionChanged(activeStateJson: string, inlineTriggerJson: string): void
  onFocusChanged(focused: boolean): void
  onWikilinkClicked(target: string): void
  onExternalLinkClicked(url: string): void
  onScrollChanged(scrollY: number): void
  onFindResult(count: number, activeIndex: number): void
}

declare global {
  interface Window {
    TolariaBridge?: AndroidBridge
    tolariaEditor?: TolariaEditorApi
  }
}

interface ThemePayload {
  bg: string
  text: string
  heading: string
  muted: string
  faint: string
  primary: string
  primarySoft: string
  border: string
  well: string
  codeBg: string
  codeFg: string
  fontFamily: string
  fontSizeSp: number
  wide: boolean
  dark: boolean
}

interface TolariaEditorApi {
  setDocument(noteId: string, markdownBody: string, editable: boolean, vaultBaseUrl: string): void
  setEditable(editable: boolean): void
  setTheme(themeJson: string): void
  execCommand(action: string, payloadJson?: string): void
  applyInlineCompletion(replaceChars: number, kind: string, label: string, insertValue: string): void
  applySlashCommand(replaceChars: number, action: string): void
  setFind(query: string, caseSensitive: boolean, regex: boolean, activeIndex: number): void
  replaceActiveFind(replacement: string): void
  replaceAllFind(replacement: string): void
  focus(): void
  blur(): void
}

// Custom Tolaria nodes matching mobileMarkdownHtmlBlocks / mobileTiptapMarkdown 1:1
const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') || el.textContent?.replace(/^\$\$\s*|\s*\$\$$/g, '') || '',
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-type="mathBlock"]' }]
  },
  renderHTML({ HTMLAttributes }) {
    const latex = String(HTMLAttributes.latex || '')
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'mathBlock', 'data-latex': latex, class: 'tolaria-special-block' }),
      ['div', { class: 'tolaria-special-badge' }, 'Math'],
      ['div', {}, latex],
    ]
  },
})

const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') || el.textContent?.replace(/^\$|\$$/g, '') || '',
      },
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-type="mathInline"]' }, { tag: 'span.math--inline[data-latex]' }]
  },
  renderHTML({ HTMLAttributes }) {
    const latex = String(HTMLAttributes.latex || '')
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-type': 'mathInline', 'data-latex': latex, class: 'tolaria-inline-math' }),
      latex,
    ]
  },
})

const MobileDiagram = Node.create({
  name: 'mobileDiagram',
  group: 'block',
  atom: true,
  addAttributes() {
    return {
      source: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-source') || el.textContent || '',
      },
      kind: {
        default: 'diagram',
        parseHTML: (el) => el.getAttribute('data-diagram-kind') || 'diagram',
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-type="mobileDiagram"]' }]
  },
  renderHTML({ HTMLAttributes }) {
    const kind = String(HTMLAttributes.kind || 'Diagram')
    const source = String(HTMLAttributes.source || '')
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'mobileDiagram', class: 'tolaria-special-block' }),
      ['div', { class: 'tolaria-special-badge' }, kind],
      ['div', {}, source],
    ]
  },
})

const TolariaTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tolariaAlignment: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-tolaria-alignment'),
        renderHTML: (attrs) =>
          attrs.tolariaAlignment
            ? { 'data-tolaria-alignment': attrs.tolariaAlignment, style: `text-align: ${attrs.tolariaAlignment}` }
            : {},
      },
    }
  },
})

const TolariaTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tolariaAlignment: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-tolaria-alignment'),
        renderHTML: (attrs) =>
          attrs.tolariaAlignment
            ? { 'data-tolaria-alignment': attrs.tolariaAlignment, style: `text-align: ${attrs.tolariaAlignment}` }
            : {},
      },
    }
  },
})

// Live input rule converting typed `[[Target]]` or `[[Target|Alias]]` directly into a styled Tolaria wikilink
const WikilinkInputRuleExtension = Extension.create({
  name: 'tolariaWikilinkInput',
  addInputRules() {
    return [
      new InputRule({
        find: /\[\[([^\[\]]+)\]\]$/,
        handler: ({ state, range, match }) => {
          const inner = (match[1] || '').trim()
          if (!inner) return
          const pipeIdx = inner.indexOf('|')
          const target = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim()
          const label = (pipeIdx >= 0 ? inner.slice(pipeIdx + 1) : target).trim()
          if (!target || !label) return
          const linkMark = state.schema.marks.link
          if (!linkMark) return
          const href = `${WIKILINK_HREF_PREFIX}${encodeURIComponent(target)}`
          state.tr.replaceWith(range.from, range.to, state.schema.text(label, [linkMark.create({ href })]))
        },
      }),
    ]
  },
})

// ProseMirror Find & Replace Decoration plugin
interface FindMatchRange {
  from: number
  to: number
}

interface FindState {
  query: string
  caseSensitive: boolean
  regex: boolean
  activeIndex: number
  matches: FindMatchRange[]
}

const findPluginKey = new PluginKey<FindState>('tolariaFind')

function computeFindMatches(doc: Editor['state']['doc'], query: string, caseSensitive: boolean, useRegex: boolean): FindMatchRange[] {
  if (!query) return []
  let pattern: RegExp
  try {
    const src = useRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    pattern = new RegExp(src, caseSensitive ? 'g' : 'gi')
  } catch {
    return []
  }
  const matches: FindMatchRange[] = []
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return
    pattern.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = pattern.exec(node.text)) !== null) {
      if (m[0].length === 0) {
        pattern.lastIndex += 1
        continue
      }
      matches.push({ from: pos + m.index, to: pos + m.index + m[0].length })
      if (matches.length >= 500) return false
    }
    return
  })
  return matches
}

const FindHighlightExtension = Extension.create({
  name: 'tolariaFindHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findPluginKey,
        state: {
          init: () => ({ query: '', caseSensitive: false, regex: false, activeIndex: 0, matches: [] }),
          apply(tr, prev) {
            const meta = tr.getMeta(findPluginKey) as Partial<FindState> | undefined
            if (meta) {
              const query = meta.query ?? prev.query
              const caseSensitive = meta.caseSensitive ?? prev.caseSensitive
              const regex = meta.regex ?? prev.regex
              const matches = computeFindMatches(tr.doc, query, caseSensitive, regex)
              const activeIndex = matches.length === 0 ? 0 : ((meta.activeIndex ?? prev.activeIndex) % matches.length + matches.length) % matches.length
              return { query, caseSensitive, regex, activeIndex, matches }
            }
            if (tr.docChanged && prev.query) {
              const matches = computeFindMatches(tr.doc, prev.query, prev.caseSensitive, prev.regex)
              const activeIndex = matches.length === 0 ? 0 : Math.min(prev.activeIndex, matches.length - 1)
              return { ...prev, matches, activeIndex }
            }
            return prev
          },
        },
        props: {
          decorations(state) {
            const st = findPluginKey.getState(state)
            if (!st || st.matches.length === 0) return DecorationSet.empty
            const decos = st.matches.map((m, i) =>
              Decoration.inline(m.from, m.to, {
                class: i === st.activeIndex ? 'tolaria-find-active' : 'tolaria-find-match',
              }),
            )
            return DecorationSet.create(state.doc, decos)
          },
        },
      }),
    ]
  },
})

let currentNoteId = ''
let currentVaultBaseUrl = ''
let lastSerializedMarkdown = ''
let suppressUpdates = false
let emitTimer: number | null = null

function stripVaultBaseUrl(md: string, vaultBaseUrl: string): string {
  if (!vaultBaseUrl) return md
  const base = vaultBaseUrl.endsWith('/') ? vaultBaseUrl : `${vaultBaseUrl}/`
  if (!md.includes(base)) return md
  return md.split(base).join('')
}

function serializeEditorMarkdown(ed: Editor): string {
  const raw = tiptapJsonToMobileMarkdown(ed.getJSON(), {
    vaultRootUri: currentVaultBaseUrl || null,
  })
  return stripVaultBaseUrl(raw, currentVaultBaseUrl)
}

function resolveRelativeImageUrls(html: string, vaultBaseUrl: string): string {
  if (!vaultBaseUrl) return html
  const base = vaultBaseUrl.endsWith('/') ? vaultBaseUrl : `${vaultBaseUrl}/`
  return html.replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/gi, (_full, pre: string, src: string, post: string) => {
    if (/^(https?:|data:|file:|blob:|tolaria:)/i.test(src)) return `${pre}${src}${post}`
    const clean = src.replace(/^\.\//, '').replace(/^\/+/, '')
    return `${pre}${base}${encodeURI(clean)}${post}`
  })
}

function collectActiveState(editor: Editor): string {
  return JSON.stringify({
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    strike: editor.isActive('strike'),
    code: editor.isActive('code'),
    highlight: editor.isActive('highlight'),
    h1: editor.isActive('heading', { level: 1 }),
    h2: editor.isActive('heading', { level: 2 }),
    h3: editor.isActive('heading', { level: 3 }),
    h4: editor.isActive('heading', { level: 4 }),
    h5: editor.isActive('heading', { level: 5 }),
    h6: editor.isActive('heading', { level: 6 }),
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    taskList: editor.isActive('taskList'),
    blockquote: editor.isActive('blockquote'),
    codeBlock: editor.isActive('codeBlock'),
    table: editor.isActive('table'),
    link: editor.isActive('link'),
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
  })
}

function detectInlineTrigger(editor: Editor): string {
  const { selection } = editor.state
  if (!selection.empty) return ''
  const $from = selection.$from
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')

  const wiki = textBefore.match(/\[\[([^\[\]\n]{0,40})$/)
  if (wiki) {
    return JSON.stringify({ kind: 'wikilink', query: wiki[1], replaceChars: wiki[0].length })
  }
  const slash = textBefore.match(/^\/([a-zA-Z0-9_-]{0,24})$/)
  if (slash && $from.parent.type.name === 'paragraph') {
    return JSON.stringify({ kind: 'slash', query: slash[1], replaceChars: slash[0].length })
  }
  const mention = textBefore.match(/(?:^|\s)@([A-Za-z0-9_.-]{1,30})$/)
  if (mention) {
    return JSON.stringify({ kind: 'mention', query: mention[1], replaceChars: mention[1].length + 1 })
  }
  const emoji = textBefore.match(/(?:^|\s):([a-z0-9_+-]{2,24})$/)
  if (emoji) {
    return JSON.stringify({ kind: 'emoji', query: emoji[1], replaceChars: emoji[1].length + 1 })
  }
  return ''
}

const mountEl = document.getElementById('editor')!

const editor = new Editor({
  element: mountEl,
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: false,
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Link.configure({
      openOnClick: false,
      autolink: true,
      protocols: ['http', 'https', 'mailto', 'tolaria'],
      validate: () => true,
    }),
    Highlight,
    Table.configure({ resizable: false }),
    TableRow,
    TolariaTableHeader,
    TolariaTableCell,
    Image.configure({ allowBase64: true }),
    Placeholder.configure({ placeholder: 'Start writing…' }),
    Typography,
    MathBlock,
    MathInline,
    MobileDiagram,
    WikilinkInputRuleExtension,
    FindHighlightExtension,
  ],
  content: '',
  onUpdate: ({ editor: ed }) => {
    if (suppressUpdates) return
    if (emitTimer !== null) window.clearTimeout(emitTimer)
    emitTimer = window.setTimeout(() => {
      emitTimer = null
      const md = serializeEditorMarkdown(ed)
      if (md !== lastSerializedMarkdown) {
        lastSerializedMarkdown = md
        window.TolariaBridge?.onMarkdownChanged(currentNoteId, md, collectActiveState(ed))
      } else {
        window.TolariaBridge?.onSelectionChanged(collectActiveState(ed), detectInlineTrigger(ed))
      }
    }, 60)
  },
  onSelectionUpdate: ({ editor: ed }) => {
    if (suppressUpdates) return
    window.TolariaBridge?.onSelectionChanged(collectActiveState(ed), detectInlineTrigger(ed))
  },
  onFocus: () => {
    window.TolariaBridge?.onFocusChanged(true)
    window.TolariaBridge?.onSelectionChanged(collectActiveState(editor), detectInlineTrigger(editor))
  },
  onBlur: () => {
    window.TolariaBridge?.onFocusChanged(false)
  },
})

// Route link & wikilink taps cleanly back to native Kotlin
mountEl.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null
  const anchor = target?.closest('a')
  if (!anchor) return
  const href = anchor.getAttribute('href') || ''
  if (!href) return
  event.preventDefault()
  event.stopPropagation()
  if (href.startsWith(WIKILINK_HREF_PREFIX)) {
    const linkTarget = decodeURIComponent(href.slice(WIKILINK_HREF_PREFIX.length))
    window.TolariaBridge?.onWikilinkClicked(linkTarget)
  } else {
    window.TolariaBridge?.onExternalLinkClicked(href)
  }
})

window.addEventListener(
  'scroll',
  () => {
    window.TolariaBridge?.onScrollChanged(Math.round(window.scrollY || document.documentElement.scrollTop || 0))
  },
  { passive: true },
)

function notifyFindState() {
  const st = findPluginKey.getState(editor.state)
  if (!st) return
  window.TolariaBridge?.onFindResult(st.matches.length, st.activeIndex)
  const active = st.matches[st.activeIndex]
  if (active) {
    try {
      const coords = editor.view.coordsAtPos(active.from)
      if (coords.top < 40 || coords.bottom > window.innerHeight - 80) {
        window.scrollBy({ top: coords.top - window.innerHeight / 3, behavior: 'smooth' })
      }
    } catch {
      // Ignore viewport measurement errors during layout transitions
    }
  }
}

function flushImmediateMarkdown() {
  if (emitTimer !== null) {
    window.clearTimeout(emitTimer)
    emitTimer = null
  }
  const md = serializeEditorMarkdown(editor)
  lastSerializedMarkdown = md
  window.TolariaBridge?.onMarkdownChanged(currentNoteId, md, collectActiveState(editor))
}

window.tolariaEditor = {
  setDocument(noteId: string, markdownBody: string, editable: boolean, vaultBaseUrl: string) {
    currentVaultBaseUrl = vaultBaseUrl || ''
    const normalizedIncoming = markdownBody.replace(/\r\n/g, '\n').trimEnd()
    if (noteId === currentNoteId && normalizedIncoming === lastSerializedMarkdown) {
      if (editor.isEditable !== editable) editor.setEditable(editable, false)
      return
    }
    currentNoteId = noteId
    suppressUpdates = true
    try {
      const html = resolveRelativeImageUrls(
        mobileMarkdownBodyToTentapHtml(markdownBody, { diagrams: true }),
        currentVaultBaseUrl,
      )
      editor.setEditable(editable, false)
      editor.commands.setContent(html || '<p></p>', { emitUpdate: false })
      lastSerializedMarkdown = serializeEditorMarkdown(editor)
    } finally {
      suppressUpdates = false
    }
    window.TolariaBridge?.onSelectionChanged(collectActiveState(editor), '')
  },

  setEditable(editable: boolean) {
    editor.setEditable(editable, false)
  },

  setTheme(themeJson: string) {
    try {
      const t = JSON.parse(themeJson) as ThemePayload
      const root = document.documentElement.style
      root.setProperty('--bg', t.bg)
      root.setProperty('--text', t.text)
      root.setProperty('--heading', t.heading)
      root.setProperty('--muted', t.muted)
      root.setProperty('--faint', t.faint)
      root.setProperty('--primary', t.primary)
      root.setProperty('--primary-soft', t.primarySoft)
      root.setProperty('--border', t.border)
      root.setProperty('--well', t.well)
      root.setProperty('--code-bg', t.codeBg)
      root.setProperty('--code-fg', t.codeFg)
      root.setProperty('--font-family', t.fontFamily)
      root.setProperty('--font-size', `${t.fontSizeSp}px`)
      root.setProperty('--max-width', t.wide ? '1100px' : '720px')
      root.setProperty('--mark-bg', t.dark ? 'rgba(250, 204, 21, 0.28)' : '#fef08a')
      root.setProperty('--mark-fg', t.heading)
    } catch {
      // Ignore malformed theme JSON
    }
  },

  execCommand(action: string, payloadJson?: string) {
    let payload: Record<string, string> = {}
    if (payloadJson) {
      try { payload = JSON.parse(payloadJson) } catch { payload = {} }
    }
    const chain = editor.chain().focus()
    switch (action) {
      case 'BOLD': chain.toggleBold().run(); break
      case 'ITALIC': chain.toggleItalic().run(); break
      case 'STRIKE': chain.toggleStrike().run(); break
      case 'CODE': chain.toggleCode().run(); break
      case 'HIGHLIGHT': chain.toggleHighlight().run(); break
      case 'HEADING1': chain.toggleHeading({ level: 1 }).run(); break
      case 'HEADING2': chain.toggleHeading({ level: 2 }).run(); break
      case 'HEADING3': chain.toggleHeading({ level: 3 }).run(); break
      case 'HEADING4': chain.toggleHeading({ level: 4 }).run(); break
      case 'HEADING5': chain.toggleHeading({ level: 5 }).run(); break
      case 'HEADING6': chain.toggleHeading({ level: 6 }).run(); break
      case 'BULLET_LIST': chain.toggleBulletList().run(); break
      case 'ORDERED_LIST': chain.toggleOrderedList().run(); break
      case 'TASK_LIST': chain.toggleTaskList().run(); break
      case 'QUOTE': chain.toggleBlockquote().run(); break
      case 'CODE_BLOCK': chain.toggleCodeBlock().run(); break
      case 'DIVIDER': chain.setHorizontalRule().run(); break
      case 'INDENT':
        if (editor.can().sinkListItem('taskItem')) chain.sinkListItem('taskItem').run()
        else if (editor.can().sinkListItem('listItem')) chain.sinkListItem('listItem').run()
        break
      case 'OUTDENT':
        if (editor.can().liftListItem('taskItem')) chain.liftListItem('taskItem').run()
        else if (editor.can().liftListItem('listItem')) chain.liftListItem('listItem').run()
        break
      case 'TABLE':
        chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        break
      case 'TABLE_ADD_ROW_AFTER': chain.addRowAfter().run(); break
      case 'TABLE_ADD_COLUMN_AFTER': chain.addColumnAfter().run(); break
      case 'TABLE_DELETE_ROW': chain.deleteRow().run(); break
      case 'TABLE_DELETE_COLUMN': chain.deleteColumn().run(); break
      case 'WIKILINK':
        chain.insertContent('[[').run()
        break
      case 'LINK': {
        const url = payload.url || 'https://'
        const label = payload.label || 'link'
        if (editor.state.selection.empty) {
          chain.insertContent(`<a href="${url}">${label}</a>`).run()
        } else {
          chain.setLink({ href: url }).run()
        }
        break
      }
      case 'MERMAID':
        chain.insertContent({ type: 'codeBlock', attrs: { language: 'mermaid' }, content: [{ type: 'text', text: 'graph TD\n  A[Idea] --> B[Note]' }] }).run()
        break
      case 'MATH_BLOCK':
        chain.insertContent({ type: 'mathBlock', attrs: { latex: 'E = mc^2' } }).run()
        break
      case 'WHITEBOARD':
        chain.insertContent({ type: 'codeBlock', attrs: { language: 'tldraw' }, content: [{ type: 'text', text: '{}' }] }).run()
        break
      case 'PASTE_PLAIN_TEXT':
        if (payload.text) chain.insertContent(payload.text).run()
        break
      case 'ATTACHMENT':
        if (payload.markdown) {
          const html = resolveRelativeImageUrls(mobileMarkdownBodyToTentapHtml(payload.markdown), currentVaultBaseUrl)
          chain.insertContent(html).run()
        }
        break
      case 'UNDO':
        chain.undo().run()
        break
      case 'REDO':
        chain.redo().run()
        break
      default:
        break
    }
    flushImmediateMarkdown()
  },

  applyInlineCompletion(replaceChars: number, kind: string, label: string, insertValue: string) {
    const pos = editor.state.selection.from
    const from = Math.max(0, pos - replaceChars)
    if (kind === 'wikilink') {
      const target = insertValue.replace(/^\[\[|\]\]$/g, '').split('|')[0].trim()
      const href = `${WIKILINK_HREF_PREFIX}${encodeURIComponent(target)}`
      editor
        .chain()
        .focus()
        .deleteRange({ from, to: pos })
        .insertContent([
          { type: 'text', text: label || target, marks: [{ type: 'link', attrs: { href } }] },
          { type: 'text', text: ' ' },
        ])
        .run()
    } else {
      editor.chain().focus().deleteRange({ from, to: pos }).insertContent(`${insertValue} `).run()
    }
    flushImmediateMarkdown()
  },

  applySlashCommand(replaceChars: number, action: string) {
    const pos = editor.state.selection.from
    const from = Math.max(0, pos - replaceChars)
    editor.chain().focus().deleteRange({ from, to: pos }).run()
    window.tolariaEditor?.execCommand(action)
  },

  setFind(query: string, caseSensitive: boolean, regex: boolean, activeIndex: number) {
    const tr = editor.state.tr.setMeta(findPluginKey, { query, caseSensitive, regex, activeIndex })
    editor.view.dispatch(tr)
    notifyFindState()
  },

  replaceActiveFind(replacement: string) {
    const st = findPluginKey.getState(editor.state)
    if (!st || st.matches.length === 0) return
    const target = st.matches[st.activeIndex]
    if (!target) return
    editor.view.dispatch(editor.state.tr.insertText(replacement, target.from, target.to))
    flushImmediateMarkdown()
    notifyFindState()
  },

  replaceAllFind(replacement: string) {
    const st = findPluginKey.getState(editor.state)
    if (!st || st.matches.length === 0) return
    let tr = editor.state.tr
    for (let i = st.matches.length - 1; i >= 0; i -= 1) {
      const m = st.matches[i]
      tr = tr.insertText(replacement, m.from, m.to)
    }
    editor.view.dispatch(tr)
    flushImmediateMarkdown()
    notifyFindState()
  },

  focus() {
    editor.commands.focus('end')
  },

  blur() {
    editor.commands.blur()
  },
}

window.TolariaBridge?.onReady()
