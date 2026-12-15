import type { VaultEntry } from '../types'

const NOTE_PATH = '/vault/note/test.md'

export const makeEntry = (overrides: Partial<VaultEntry> = {}): VaultEntry => ({
  path: NOTE_PATH,
  filename: 'test.md',
  title: 'Test Note',
  isA: 'Note',
  aliases: [],
  belongsTo: [],
  relatedTo: [],
  status: 'Active',
  archived: false,
  organized: false,
  favorite: false,
  favoriteIndex: null,
  modifiedAt: 1700000000,
  createdAt: 1700000000,
  fileSize: 100,
  snippet: '',
  wordCount: 0,
  relationships: {},
  icon: null,
  color: null,
  order: null,
  sidebarLabel: null,
  template: null,
  sort: null,
  view: null,
  visible: null,
  outgoingLinks: [],
  properties: {},
  listPropertiesDisplay: [],
  hasH1: false,
  ...overrides,
})

export const makeTypeEntry = (title: string, overrides: Partial<VaultEntry> = {}): VaultEntry =>
  makeEntry({ isA: 'Type', title, path: `/vault/${title.toLowerCase()}.md`, ...overrides })
