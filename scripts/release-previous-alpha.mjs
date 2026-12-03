import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// The previous alpha is the nearest alpha tag in HEAD's history, not the
// highest tag name: the 2027.* recovery-bridge tags sort after every 2026
// alpha, so a name-based pick made each alpha repeat all earlier notes.
export function previousAlphaTag({ currentTag = '', cwd = process.cwd(), ref = 'HEAD' } = {}) {
  const args = ['describe', '--tags', '--abbrev=0', '--match', 'alpha-v*']
  if (currentTag) args.push('--exclude', currentTag)
  args.push(ref)
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tag = previousAlphaTag({ currentTag: process.argv[2] ?? '' })
  process.stdout.write(tag ? `${tag}\n` : '')
}
