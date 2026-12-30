import type { MobileViewFilterCondition, MobileViewFilterNode } from './mobileWorkspaceModel'

const MAX_EXPRESSION_DEPTH = 32
const MAX_EXPRESSION_TOKENS = 8_192
type BaseText = string
type BaseFileIndex = number
type LiteralValue = string | number | boolean
type Operand =
  | { kind: 'call'; path: string[]; args: Operand[] }
  | { kind: 'literal'; value: LiteralValue | { date: string } }
  | { kind: 'property'; path: string[] }
type Token = { kind: 'identifier' | 'number' | 'operator' | 'punctuation' | 'string'; value: string }
type FilterWarning = (warning: { expression: string; kind: 'unsupported_filter' }) => void

export function convertBaseExpression(expression: BaseText, warn: FilterWarning): MobileViewFilterNode {
  try {
    return new BaseExpressionParser(tokenize(expression)).parse()
  } catch {
    warn({ kind: 'unsupported_filter', expression: expression.trim() })
    return { any: [] }
  }
}

export function invertBaseFilterNode(node: MobileViewFilterNode): MobileViewFilterNode | null {
  if ('all' in node) {
    const children = node.all.map(invertBaseFilterNode)
    return children.every(Boolean) ? { any: children as MobileViewFilterNode[] } : null
  }
  if ('any' in node) {
    const children = node.any.map(invertBaseFilterNode)
    return children.every(Boolean) ? { all: children as MobileViewFilterNode[] } : null
  }
  const inverse: Record<string, string> = {
    any_of: 'none_of',
    contains: 'not_contains',
    equals: 'not_equals',
    is_empty: 'is_not_empty',
    is_not_empty: 'is_empty',
    none_of: 'any_of',
    not_contains: 'contains',
    not_equals: 'equals'
  }
  const op = inverse[node.op]
  return op ? { ...node, op: op as typeof node.op } : null
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let index = 0
  while (index < source.length) {
    if (/\s/u.test(source[index])) {
      index += 1
      continue
    }
    const [token, next] = readToken(source, index)
    tokens.push(token)
    if (tokens.length > MAX_EXPRESSION_TOKENS) throw new Error('expression too complex')
    index = next
  }
  return tokens
}

function readToken(source: BaseText, index: BaseFileIndex): [Token, number] {
  const rest = source.slice(index)
  const operator = readOperator(rest)
  if (operator) return [{ kind: 'operator', value: operator }, index + operator.length]
  const punctuation = readPunctuation(rest)
  if (punctuation) return [{ kind: 'punctuation', value: punctuation }, index + 1]
  const quote = source[index]
  if (quote === '"' || quote === "'") return readString(source, index, quote)
  const number = readNumber(rest)
  if (number) return [{ kind: 'number', value: number }, index + number.length]
  const identifier = readIdentifier(rest)
  if (identifier) return [{ kind: 'identifier', value: identifier }, index + identifier.length]
  throw new Error('unsupported token')
}

function readOperator(source: BaseText): BaseText | undefined {
  return /^(?:&&|\|\||==|!=|>=|<=|[!<>])/u.exec(source)?.[0]
}

function readPunctuation(source: BaseText): BaseText | undefined {
  return /^[().,]/u.exec(source)?.[0]
}

function readNumber(source: BaseText): BaseText | undefined {
  return /^\d+(?:\.\d+)?/u.exec(source)?.[0]
}

function readIdentifier(source: BaseText): BaseText | undefined {
  return /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(source)?.[0]
}

function readString(source: BaseText, start: BaseFileIndex, quote: BaseText): [Token, number] {
  let value = ''
  for (let index = start + 1; index < source.length; index += 1) {
    const current = source[index]
    if (current === '\\' && index + 1 < source.length) {
      value += source[index + 1]
      index += 1
    } else if (current === quote) {
      return [{ kind: 'string', value }, index + 1]
    } else {
      value += current
    }
  }
  throw new Error('unterminated string')
}

class BaseExpressionParser {
  private position = 0
  private nesting = 0

  constructor(private readonly tokens: Token[]) {}

  parse(): MobileViewFilterNode {
    const node = this.parseOr()
    if (this.position !== this.tokens.length) throw new Error('unexpected token')
    return node
  }

  private parseOr(): MobileViewFilterNode {
    return this.parseChain('||', () => this.parseAnd(), 'any')
  }

  private parseAnd(): MobileViewFilterNode {
    return this.parseChain('&&', () => this.parseUnary(), 'all')
  }

  private parseChain(
    operator: string,
    parseItem: () => MobileViewFilterNode,
    kind: 'all' | 'any'
  ): MobileViewFilterNode {
    const nodes = [parseItem()]
    while (this.eat(operator)) nodes.push(parseItem())
    return nodes.length === 1 ? nodes[0] : ({ [kind]: nodes } as MobileViewFilterNode)
  }

  private parseUnary(): MobileViewFilterNode {
    if (this.eat('!'))
      return this.nested(() => {
        const inverted = invertBaseFilterNode(this.parseUnary())
        if (!inverted) throw new Error('unsupported negation')
        return inverted
      })
    if (this.eat('('))
      return this.nested(() => {
        const node = this.parseOr()
        this.expect(')')
        return node
      })
    return this.parseComparison()
  }

  private parseComparison(): MobileViewFilterNode {
    const left = this.parseOperand()
    const next = this.peek()
    const operator =
      next?.kind === 'operator' && ['==', '!=', '<', '>', '<=', '>='].includes(next.value) ? this.take().value : null
    if (!operator) return truthyNode(left)
    return comparisonNode(left, operator, this.parseOperand())
  }

  private parseOperand(): Operand {
    const token = this.take()
    if (token.kind === 'string') return stringOperand(token.value)
    if (token.kind === 'number') return numberOperand(token.value)
    if (token.kind !== 'identifier') throw new Error('expected operand')
    return this.parseIdentifierOperand(token.value)
  }

  private parseIdentifierOperand(identifier: BaseText): Operand {
    const literal = booleanOperand(identifier)
    if (literal) return literal
    const path = [identifier]
    while (this.eat('.')) path.push(this.expectKind('identifier').value)
    if (!this.eat('(')) return { kind: 'property', path }
    return this.nested(() => ({ kind: 'call', path, args: this.parseArguments() }))
  }

  private parseArguments(): Operand[] {
    const args: Operand[] = []
    if (this.eat(')')) return args
    while (true) {
      args.push(this.parseOperand())
      if (this.eat(')')) return args
      this.expect(',')
    }
  }

  private nested<Result>(parse: () => Result): Result {
    if (this.nesting >= MAX_EXPRESSION_DEPTH) throw new Error('expression nested too deeply')
    this.nesting += 1
    try {
      return parse()
    } finally {
      this.nesting -= 1
    }
  }

  private peek(): Token | undefined {
    return this.tokens[this.position]
  }

  private take(): Token {
    const token = this.tokens[this.position]
    if (!token) throw new Error('unexpected end')
    this.position += 1
    return token
  }

  private eat(value: BaseText): boolean {
    if (this.peek()?.value !== value) return false
    this.position += 1
    return true
  }

  private expect(value: BaseText): void {
    if (!this.eat(value)) throw new Error(`expected ${value}`)
  }

  private expectKind(kind: Token['kind']): Token {
    const token = this.take()
    if (token.kind !== kind) throw new Error('unexpected token type')
    return token
  }
}

function comparisonNode(left: Operand, operator: BaseText, right: Operand): MobileViewFilterNode {
  const operands = comparisonOperands(left, operator, right)
  if (!operands) throw new Error('comparison needs a property')
  const literal = constantValue(operands.literal)
  const op = comparisonOperator(operands.operator, literal)
  if (!op) throw new Error('unsupported comparison')
  return { field: propertyField(operands.property.path), op, value: literalValue(literal) }
}

function comparisonOperands(left: Operand, operator: BaseText, right: Operand) {
  const propertyOnLeft = left.kind === 'property'
  const property = propertyOnLeft ? left : right
  if (property.kind !== 'property') return null
  return {
    literal: propertyOnLeft ? right : left,
    operator: propertyOnLeft ? operator : reverseComparisonOperator(operator),
    property
  }
}

function reverseComparisonOperator(operator: BaseText): BaseText {
  return ({ '<': '>', '>': '<' } as Record<string, BaseText>)[operator] ?? operator
}

function comparisonOperator(
  operator: BaseText,
  value: LiteralValue | { date: string }
): MobileViewFilterCondition['op'] | null {
  if (operator === '==') return 'equals'
  if (operator === '!=') return 'not_equals'
  if (!isDate(value)) return null
  if (operator === '<') return 'before'
  if (operator === '>') return 'after'
  return null
}

function truthyNode(operand: Operand): MobileViewFilterNode {
  if (operand.kind === 'property') return { field: propertyField(operand.path), op: 'is_not_empty' }
  if (operand.kind === 'call') return callNode(operand)
  throw new Error('literal cannot be a filter')
}

function callNode(operand: Extract<Operand, { kind: 'call' }>): MobileViewFilterNode {
  const { args, path } = operand
  const fileCall = fileCallNode(path, args)
  if (fileCall) return fileCall
  const method = path.at(-1)
  const field = propertyField(path.slice(0, -1))
  const propertyCall = propertyCallNode(field, method, args)
  if (propertyCall) return propertyCall
  throw new Error('unsupported call')
}

function fileCallNode(path: BaseText[], args: Operand[]): MobileViewFilterNode | null {
  if (path[0] !== 'file' || path.length !== 2) return null
  if (path[1] === 'hasTag') return tagCallNode(args)
  if (path[1] === 'hasProperty') return hasPropertyCallNode(args)
  return null
}

function tagCallNode(args: Operand[]): MobileViewFilterNode {
  const tags = args.map(stringConstant).map((tag) => tag.replace(/^#+/u, ''))
  if (!tags.length) throw new Error('tag needs a value')
  return { field: 'tags', op: 'any_of', value: tags }
}

function hasPropertyCallNode(args: Operand[]): MobileViewFilterNode {
  if (args.length !== 1) throw new Error('property check needs one argument')
  return { field: propertyField([stringConstant(args[0])]), op: 'is_not_empty' }
}

function propertyCallNode(field: BaseText, method: BaseText | undefined, args: Operand[]): MobileViewFilterNode | null {
  if (method === 'isEmpty' && args.length === 0) return { field, op: 'is_empty' }
  if (method !== 'contains' || args.length !== 1) return null
  return { field, op: 'contains', value: literalValue(constantValue(args[0])) }
}

function constantValue(operand: Operand): LiteralValue | { date: string } {
  if (operand.kind === 'literal') return operand.value
  if (operand.kind !== 'call') throw new Error('expected constant')
  const date = dateCallValue(operand)
  if (date) return date
  throw new Error('unsupported constant call')
}

function dateCallValue(operand: Extract<Operand, { kind: 'call' }>): { date: string } | null {
  if (operand.path.length !== 1) return null
  const [name] = operand.path
  if (!operand.args.length && ['today', 'now'].includes(name)) return { date: 'today' }
  if (name === 'date' && operand.args.length === 1) return { date: stringConstant(operand.args[0]) }
  return null
}

function stringConstant(value: unknown): BaseText {
  if (Array.isArray(value) && value.length === 1) return stringConstant(value[0])
  const literal = literalText(value)
  if (literal !== null) return literal
  throw new Error('expected string constant')
}

function literalText(value: unknown): BaseText | null {
  if (!isRecord(value) || value.kind !== 'literal') return null
  return typeof value.value === 'string' ? value.value : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function literalValue(value: LiteralValue | { date: string }): LiteralValue {
  return typeof value === 'object' ? value.date : value
}

function isDate(value: LiteralValue | { date: string }): value is { date: string } {
  return typeof value === 'object' && 'date' in value
}

function propertyField(path: string[]): string {
  if (path.length === 1) return path[0]
  if (path.length === 2) return rootedPropertyField(path)
  throw new Error('unsupported property path')
}

function rootedPropertyField([root, property]: BaseText[]): BaseText {
  if (root === 'note') return property
  if (root === 'file' && property === 'name') return 'filename'
  if (root === 'file' && property === 'tags') return 'tags'
  throw new Error('unsupported property path')
}

function stringOperand(value: BaseText): Operand {
  return { kind: 'literal', value }
}

function numberOperand(source: BaseText): Operand {
  const value = Number(source)
  if (!Number.isFinite(value)) throw new Error('invalid number')
  return { kind: 'literal', value }
}

function booleanOperand(source: BaseText): Operand | null {
  if (source !== 'true' && source !== 'false') return null
  return { kind: 'literal', value: source === 'true' }
}
