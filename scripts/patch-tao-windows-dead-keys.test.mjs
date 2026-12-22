import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import {
  cachedCratePath,
  cargoPatchConfig,
  lockedPackage,
  mergedCargoConfig,
  patchDeadCharUnwrap,
  verifyChecksum,
} from './patch-tao-windows-dead-keys.mjs'

// The dead-char arm of tao 0.35.3's platform_impl/windows/keyboard.rs.
const tao0353DeadCharArm = `
      win32wm::WM_DEADCHAR | win32wm::WM_SYSDEADCHAR => {
        *result = ProcResult::Value(LRESULT(0));
        // At this point, we know that there isn't going to be any more events related to
        // this key press
        let event_info = self.event_info.take().unwrap();
        let mut layouts = LAYOUT_CACHE.lock();
        let ev = event_info.finalize(&mut layouts.strings);
`

// The same arm on tao's dev branch, after upstream's fix.
const upstreamFixedArm = `
        WM_DEADCHAR | WM_SYSDEADCHAR => {
          let Some(event_info) = self.event_info.lock().take() else {
            trace!("Received a DEADCHAR message but no \`event_info\` was available, returning.");
            return MatchResult::Nothing;
          };
`

const lockText = `
[[package]]
name = "tauri"
version = "2.11.5"

[[package]]
name = "tao"
version = "0.35.3"
source = "registry+https://github.com/rust-lang/crates.io-index"
checksum = "abc123"
dependencies = [
 "bitflags 2.10.0",
]
`

function windowsReleaseJob() {
  const config = readFileSync('.circleci/config.yml', 'utf8')
  const start = config.indexOf('  build-windows-release:')
  return config.slice(start, config.indexOf('\n  publish-github-release:', start))
}

describe('tao dead-char patch for Windows releases', () => {
  it('replaces the unwrap that panics when a system command swallowed the key-down', () => {
    const { status, source } = patchDeadCharUnwrap(tao0353DeadCharArm)

    assert.equal(status, 'patched')
    assert.doesNotMatch(source, /event_info\.take\(\)\.unwrap\(\)/)
    assert.match(source, /let Some\(event_info\) = self\.event_info\.take\(\) else \{\n\s+\/\/ TOL-607.*\n\s+return vec!\[\];\n\s+\};/)
    assert.match(source, /let ev = event_info\.finalize/)
  })

  it('leaves a tao that already ships the guard alone', () => {
    assert.deepEqual(patchDeadCharUnwrap(upstreamFixedArm), { status: 'already-fixed' })
  })

  it('fails loudly when tao changed so the patch no longer fits', () => {
    assert.throws(() => patchDeadCharUnwrap('fn unrelated() {}'), /update the TOL-607 patch/)
    const unwrapElsewhere = `fn other() { let event_info = self.event_info.take().unwrap(); }`
    assert.throws(() => patchDeadCharUnwrap(unwrapElsewhere), /update the TOL-607 patch/)
  })

  it('reads the locked tao version and checksum', () => {
    assert.deepEqual(lockedPackage(lockText, 'tao'), { version: '0.35.3', checksum: 'abc123' })
    assert.throws(() => lockedPackage(lockText, 'wry'), /Expected one locked wry package, found 0/)
  })

  it('only trusts a download that matches Cargo.lock', () => {
    const bytes = Buffer.from('tao crate bytes')
    const checksum = createHash('sha256').update(bytes).digest('hex')

    assert.doesNotThrow(() => verifyChecksum(bytes, checksum))
    assert.throws(() => verifyChecksum(Buffer.from('tampered'), checksum), /does not match Cargo\.lock/)
  })

  it("takes the crate from Cargo's own checksum-checked download, never a hand-built URL", () => {
    const cargoHome = mkdtempSync(join(tmpdir(), 'tol-607-cargo-'))
    try {
      const crate = join(cargoHome, 'registry', 'cache', 'index.crates.io-1949cf8c6b5b557f', 'tao-0.35.3.crate')
      mkdirSync(join(crate, '..'), { recursive: true })
      writeFileSync(crate, 'tao crate bytes')

      assert.equal(cachedCratePath({ cargoHome, name: 'tao', version: '0.35.3' }), crate)
      assert.throws(() => cachedCratePath({ cargoHome, name: 'tao', version: '0.36.0' }), /Cargo did not download tao-0\.36\.0\.crate/)
    } finally {
      rmSync(cargoHome, { recursive: true, force: true })
    }
    assert.doesNotMatch(readFileSync('scripts/patch-tao-windows-dead-keys.mjs', 'utf8'), /\bfetch\(/)
  })

  it('points Cargo at the patched crate with forward slashes', () => {
    assert.equal(
      cargoPatchConfig('C:\\project\\src-tauri\\target\\tol-607-tao\\tao-0.35.3'),
      '[patch.crates-io]\ntao = { path = "C:/project/src-tauri/target/tol-607-tao/tao-0.35.3" }\n',
    )
  })

  it('writes the Cargo patch once, even when the release step runs again', () => {
    const patch = cargoPatchConfig('C:/tao-0.35.3')

    assert.equal(mergedCargoConfig('', patch), patch)
    assert.equal(mergedCargoConfig('[net]\nretry = 3\n', patch), `[net]\nretry = 3\n${patch}`)
    assert.equal(mergedCargoConfig(patch, patch), null)
    assert.throws(() => mergedCargoConfig('[patch.crates-io]\nwry = { path = "x" }\n', patch), /merge the TOL-607 tao patch/)
  })

  it('patches tao before every Windows release build', () => {
    const job = windowsReleaseJob()
    const patch = job.indexOf('node --experimental-strip-types scripts/patch-tao-windows-dead-keys.mjs')
    const build = job.indexOf('pnpm tauri build --target x86_64-pc-windows-msvc')

    assert.ok(patch > 0 && patch < build, 'tao must be patched before the build')
  })
})
