// Throwaway vault for the Linux render latency gate (TOL-512): a copy of demo-vault-v2
// plus a short typing note, a long note and enough small notes to make the list scroll.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const TYPING_NOTE_TITLE = 'Perf Typing Probe'
export const LONG_NOTE_TITLE = 'Perf Long Scroll Note'
export const LIST_NOTE_COUNT = 1200

function noteFile(title, body) {
  return `---\ntype: Note\n---\n\n# ${title}\n\n${body}\n`
}

export function typingNote() {
  return noteFile(TYPING_NOTE_TITLE, 'A short note for the typing latency check.')
}

function longNoteSection(index) {
  const sentence = `Section ${index} keeps a steady paragraph of ordinary prose so the editor has real text to paint while it scrolls.`
  return [
    `## Section ${index}`,
    '',
    `${sentence} ${sentence}`,
    '',
    `- First point for section ${index}`,
    `- Second point for section ${index}`,
    '',
  ].join('\n')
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
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-qm', 'perf fixture']]) {
    execFileSync('git', args, { cwd: vaultDir, env })
  }
}

export function createFixtureVault({ repoRoot, vaultDir }) {
  rmSync(vaultDir, { force: true, recursive: true })
  cpSync(path.join(repoRoot, 'demo-vault-v2'), vaultDir, {
    filter: source => path.basename(source) !== '.git',
    recursive: true,
  })
  writeFileSync(path.join(vaultDir, 'perf-typing-probe.md'), typingNote())
  writeFileSync(path.join(vaultDir, 'perf-long-scroll-note.md'), longNote())
  const listDir = path.join(vaultDir, 'perf-list')
  mkdirSync(listDir, { recursive: true })
  for (let index = 1; index <= LIST_NOTE_COUNT; index += 1) {
    writeFileSync(path.join(listDir, listNoteName(index)), listNote(index))
  }
  commitFixture(vaultDir)
  return vaultDir
}
