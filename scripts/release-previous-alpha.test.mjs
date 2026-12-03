import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { previousAlphaTag } from './release-previous-alpha.mjs'

const repo = mkdtempSync(join(tmpdir(), 'tolaria-previous-alpha-'))
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
const commit = (message) => git('commit', '--allow-empty', '--quiet', '-m', message)
const notesSince = (tag) => git('log', '--format=%s', `${tag}..HEAD`).split('\n')

git('init', '--quiet')
git('config', 'user.email', 'release@example.com')
git('config', 'user.name', 'Release Test')
git('config', 'commit.gpgsign', 'false')
git('config', 'tag.gpgsign', 'false')
commit('bridge era change')
git('tag', 'alpha-v2027.8.30-alpha.0001')
commit('older 2026 change')
git('tag', 'alpha-v2026.12.3-alpha.0003')
commit('change already in .0004')
git('tag', 'alpha-v2026.12.3-alpha.0004')
git('tag', 'v2026-12-03')
commit('new change')

after(() => rmSync(repo, { force: true, recursive: true }))

describe('previousAlphaTag', () => {
  it('picks the nearest alpha in history over a higher-named bridge tag', () => {
    const previous = previousAlphaTag({ cwd: repo, currentTag: 'alpha-v2026.12.3-alpha.0005' })
    assert.equal(previous, 'alpha-v2026.12.3-alpha.0004')
    assert.deepEqual(notesSince(previous), ['new change'])
  })

  it('skips the tag being released when it already points at HEAD', () => {
    git('tag', 'alpha-v2026.12.3-alpha.0005')
    try {
      assert.equal(
        previousAlphaTag({ cwd: repo, currentTag: 'alpha-v2026.12.3-alpha.0005' }),
        'alpha-v2026.12.3-alpha.0004',
      )
    } finally {
      git('tag', '-d', 'alpha-v2026.12.3-alpha.0005')
    }
  })

  it('returns an empty string when no earlier alpha exists', () => {
    assert.equal(previousAlphaTag({ cwd: repo, ref: 'alpha-v2027.8.30-alpha.0001', currentTag: 'alpha-v2027.8.30-alpha.0001' }), '')
  })
})
