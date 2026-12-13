// Throwaway vault for the Linux render latency gate (TOL-512): a copy of demo-vault-v2
// plus a short typing note, a long note, enough small notes to make the list scroll and notes
// with one long code block (TOL-537, TOL-541). Every note is generated; none comes from a real vault.
import { execFileSync } from 'node:child_process'
import { cpSync } from 'node:fs'
import path from 'node:path'

import { ensureDir, removeTree, writeFile } from './linux-render-perf-files.ts'

export const TYPING_NOTE_TITLE = 'Perf Typing Probe'
export const LONG_NOTE_TITLE = 'Perf Long Scroll Note'
export const LIST_NOTE_COUNT = 1200
// TOL-537: one fenced block of about 710 lines (about 34 KB) made every key outside it slow.
export const CODE_BLOCK_LINE_COUNT = 710
// The 710-line block of the vendec report (about 34 KB) as `pine`, with no language and as
// `text`, plus a shorter and a longer `pine` block (TOL-541).
export const CODE_BLOCK_CASES = [
  { language: 'pine', title: 'Perf Long Pine Block' },
  { language: '', title: 'Perf Long Unlabeled Block' },
  { language: 'text', title: 'Perf Long Text Block' },
  { language: 'pine', lines: 100, title: 'Perf Short Pine Block' },
  { language: 'pine', lines: 1500, title: 'Perf Huge Pine Block' },
]

export function codeBlockLines({ lines = CODE_BLOCK_LINE_COUNT }) {
  return lines
}

export function codeBlockScenario(codeBlockCase) {
  return `typing-code-${codeBlockCase.language || 'none'}-${codeBlockLines(codeBlockCase)}-1920x1080`
}

function noteFile(title, body) {
  return `---\ntype: Note\n---\n\n# ${title}\n\n${body}\n`
}

export function typingNote() {
  return noteFile(TYPING_NOTE_TITLE, 'A short note for the typing latency check.')
}

export function codeBlockNote(codeBlockCase) {
  const { language, title } = codeBlockCase
  const lines = Array.from({ length: codeBlockLines(codeBlockCase) }, (_, index) => `plot(close + ${index + 1}, title="P${index + 1}", color=color.blue)`)
  return noteFile(title, `# Long code block typing check\n\n\`\`\`${language}\n${lines.join('\n')}\n\`\`\``)
}

function longNoteSection(index) {
  const sentence = `Section ${index} keeps a steady paragraph of ordinary prose so the editor has real text to paint while it scrolls.`
  return [`## Section ${index}`, '', `${sentence} ${sentence}`, '', `- First point for section ${index}`, `- Second point for section ${index}`, ''].join('\n')
}

export function longNote(sections = 120) {
  const body = Array.from({ length: sections }, (_, index) => longNoteSection(index + 1)).join('\n')
  return noteFile(LONG_NOTE_TITLE, body)
}

export function listNoteName(index) {
  return `perf-list-${String(index).padStart(4, '0')}.md`
}

export function listNote(index) {
  return noteFile(`Perf list entry ${index}`, `Filler entry ${index} for the note list scroll check.`)
}

function commitFixture(vaultDir) {
  // A git hook exports GIT_DIR and friends; they must never point the fixture at the repo.
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))),
    GIT_AUTHOR_EMAIL: 'perf@localhost',
    GIT_AUTHOR_NAME: 'Perf',
    GIT_COMMITTER_EMAIL: 'perf@localhost',
    GIT_COMMITTER_NAME: 'Perf',
  }
  for (const args of [
    ['init', '-q', '-b', 'main'],
    ['add', '-A'],
    ['commit', '-qm', 'perf fixture'],
  ]) {
    execFileSync('git', args, { cwd: vaultDir, env })
  }
}

export function createFixtureVault({ repoRoot, vaultDir }) {
  removeTree({ dir: vaultDir })
  cpSync(path.join(repoRoot, 'demo-vault-v2'), vaultDir, {
    filter: source => path.basename(source) !== '.git',
    recursive: true,
  })
  writeFile({ file: path.join(vaultDir, 'perf-typing-probe.md'), content: typingNote() })
  CODE_BLOCK_CASES.forEach((codeBlockCase, index) => {
    writeFile({ file: path.join(vaultDir, `perf-long-code-${index + 1}.md`), content: codeBlockNote(codeBlockCase) })
  })
  writeFile({ file: path.join(vaultDir, 'perf-long-scroll-note.md'), content: longNote() })
  const listDir = ensureDir({ dir: path.join(vaultDir, 'perf-list') })
  for (let index = 1; index <= LIST_NOTE_COUNT; index += 1) {
    writeFile({ file: path.join(listDir, listNoteName(index)), content: listNote(index) })
  }
  commitFixture(vaultDir)
  return vaultDir
}
