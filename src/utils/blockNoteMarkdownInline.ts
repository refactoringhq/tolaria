const WORD_CHARACTER_RE = /[\p{L}\p{N}]/u
const MARKDOWN_ESCAPABLE_PUNCTUATION_RE = /[!"#$%&'()*+,\-./:;<=>?@[\]^_`{|}~]/u

function shouldEscapeBackslash(nextCharacter: string): boolean {
  return nextCharacter !== '{' && MARKDOWN_ESCAPABLE_PUNCTUATION_RE.test(nextCharacter)
}

function isInsideWord(previousCharacter: string, nextCharacter: string): boolean {
  return WORD_CHARACTER_RE.test(previousCharacter) && WORD_CHARACTER_RE.test(nextCharacter)
}

function escapeCharacter(character: string, previousCharacter: string, nextCharacter: string): string {
  if (character === '\\') return shouldEscapeBackslash(nextCharacter) ? '\\\\' : character
  if (character === '_') return isInsideWord(previousCharacter, nextCharacter) ? character : '\\_'
  return character === '`' || character === '*' ? `\\${character}` : character
}

export function escapeInlineMarkdownText(text: string): string {
  const characters = [...text]
  return characters.map((character, index) => (
    escapeCharacter(character, characters.at(index - 1) ?? '', characters.at(index + 1) ?? '')
  )).join('')
}

/** Puts the markers around the text and leaves its outer spaces outside: `** Tip: **` would not be bold. */
export function wrapInlineMarkdown(text: string, marker: string): string {
  const content = text.trim()
  if (!content) return text
  const start = text.indexOf(content)
  return `${text.slice(0, start)}${marker}${content}${marker}${text.slice(start + content.length)}`
}
