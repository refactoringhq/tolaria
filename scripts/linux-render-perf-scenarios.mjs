// User flows measured by the Linux render latency gate (TOL-512). Each launch starts the app
// once with one window size and start environment, then runs its measurements in order.
import { setTimeout as delay } from 'node:timers/promises'
import {
  CODE_BLOCK_CASES,
  codeBlockScenario,
  FOLD_NOTE_CASES,
  FOLDED_SECTIONS,
  foldNoteAnchor,
  foldNoteScenario,
  foldSectionHeading,
  LONG_NOTE_TITLE,
  TYPING_NOTE_TITLE,
} from './linux-render-perf-fixture.mjs'
import { ACCELERATED_ENV, CPU_PAINT_ENV, scrollFrameIntervals, summarizeKeyLongTasks, summarizeSamples } from './linux-render-perf-gate.mjs'

export const TYPED_TEXT = 'the quick brown fox jumps over the lazy dog while we type'
export const TYPING_WARMUPS = 8
const KEY_GAP_MS = 60
const WHEEL_TICKS = 40
const WHEEL_GAP_MS = 40
const MIN_SCROLLED_PX = 300

// A painted keystroke next to a long code block took about 5 s on the vendec laptop before
// TOL-537; the wait for one key outlasts that so a regression reports a number, not a timeout.
const KEY_PAINT_TIMEOUT_MS = 60_000

export const LONG_NOTE_TYPING_SCENARIO = 'typing-long-note-1920x1080'

const LARGE = { height: 1080, width: 1920 }
const SMALL = { height: 700, width: 1000 }

export const LAUNCHES = [
  {
    env: CPU_PAINT_ENV,
    name: 'large',
    scale: 1,
    steps: [
      ['typing', 'typing-1920x1080'],
      ...CODE_BLOCK_CASES.map((codeBlockCase, index) => ['codeBlockTyping', codeBlockScenario(codeBlockCase), index]),
      ['scrollNote', 'scroll-note-1920x1080'],
      ['scrollList', 'scroll-list-1920x1080'],
      ['longNoteTyping', LONG_NOTE_TYPING_SCENARIO],
    ],
    windowSize: LARGE,
  },
  // The pre-fix build can take several seconds per key at 2,500 blocks. Keep that
  // stress pair available separately without replaying it on main on every retry.
  ...FOLD_NOTE_CASES.map((foldNoteCase, index) => ({
    diagnostic: foldNoteCase.blocks === 2500,
    env: CPU_PAINT_ENV,
    name: foldNoteCase.blocks === 1000 ? 'folded' : `folded-${foldNoteCase.blocks}`,
    scale: 1,
    steps: [
      ['foldTyping', foldNoteScenario(foldNoteCase, false), index, false],
      ['foldTyping', foldNoteScenario(foldNoteCase, true), index, true],
    ],
    windowSize: LARGE,
  })),
  {
    env: CPU_PAINT_ENV,
    name: 'small',
    scale: 1,
    steps: [['typing', 'typing-1000x700']],
    windowSize: SMALL,
  },
  {
    diagnostic: true,
    env: CPU_PAINT_ENV,
    name: 'large-hidpi',
    scale: 2,
    steps: [['typing', 'typing-1920x1080-hidpi2']],
    windowSize: LARGE,
  },
  {
    diagnostic: true,
    env: ACCELERATED_ENV,
    name: 'large-accelerated',
    scale: 1,
    steps: [['typing', 'typing-1920x1080-accelerated-env']],
    windowSize: LARGE,
  },
]

export function selectLaunches({ diagnostics, only = null }) {
  return LAUNCHES.filter(launch => (only ? launch.name === only : diagnostics || !launch.diagnostic))
}

export function requestedScenarios(launches) {
  return launches.flatMap(launch => launch.steps.map(([, scenarioName]) => scenarioName))
}

// Per key: the key-to-second-frame sample and the gaps between its callbacks, from which the
// gate counts long tasks (summarizeKeyLongTasks). No timer runs in the page, and a probe
// installed for an earlier note removes its listeners first, so each key pays for one probe.
export const TYPING_PROBE = `
window.__tolariaTypingProbeOff?.();
const state = { gaps: [], inputs: 0, samples: [] };
window.__tolariaRenderPerf = state;
const onKey = (event) => {
  if (event.key.length !== 1) return;
  const start = event.timeStamp;
  const handled = performance.now();
  requestAnimationFrame(() => {
    const first = performance.now();
    requestAnimationFrame(() => {
      const second = performance.now();
      state.gaps.push([handled - start, first - handled, second - first]);
      state.samples.push(second - start);
    });
  });
};
const onInput = () => { state.inputs += 1; };
window.addEventListener('keydown', onKey, true);
document.addEventListener('input', onInput, true);
window.__tolariaTypingProbeOff = () => {
  window.removeEventListener('keydown', onKey, true);
  document.removeEventListener('input', onInput, true);
};
return true;`

const SAMPLE_PAINTED = `
const expected = arguments[0];
const deadline = performance.now() + arguments[1];
return new Promise((resolve, reject) => {
  const check = () => {
    if (window.__tolariaRenderPerf.samples.length >= expected) resolve(true);
    else if (performance.now() > deadline) reject(new Error('keystroke ' + expected + ' was never painted'));
    else setTimeout(check, 5);
  };
  check();
});`

const SCROLL_PROBE = `
const target = document.querySelector(arguments[0]);
if (!target) return null;
const state = { frames: [], maxTop: target.scrollTop, running: true, scrolls: [], startTop: target.scrollTop };
window.__tolariaRenderPerf = state;
target.addEventListener('scroll', () => {
  state.scrolls.push(performance.now());
  state.maxTop = Math.max(state.maxTop, target.scrollTop);
}, { passive: true });
const tick = (time) => { state.frames.push(time); if (state.running) requestAnimationFrame(tick); };
requestAnimationFrame(tick);
const rect = target.getBoundingClientRect();
return { dpr: devicePixelRatio, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };`

const ELEMENT_CENTER = `
const match = [...document.querySelectorAll(arguments[0])].find((node) => (node.textContent ?? "").trim().startsWith(arguments[1]));
if (!match) return null;
if (arguments[2]) match.scrollIntoView({ block: "center" });
const rect = match.getBoundingClientRect();
return { dpr: devicePixelRatio, right: rect.right, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };`

function devicePoint(cssX, cssY, dpr) {
  return [String(Math.round(cssX * dpr)), String(Math.round(cssY * dpr))]
}

async function waitUntil({ check, label, timeoutMs = 20_000 }) {
  const deadline = Date.now() + timeoutMs
  try {
    while (Date.now() < deadline) {
      if (await check()) return
      await delay(250)
    }
  } catch (error) {
    throw new Error(`stopped waiting for ${label}: ${error.message}`, {
      cause: error,
    })
  }
  throw new Error(`timed out waiting for ${label}`)
}

function waitForPage({ app, script, args, label, timeoutMs }) {
  return waitUntil({ check: () => app.js(script, args), label, timeoutMs })
}

function waitForText({ app, selector, text, timeoutMs }) {
  const script = 'const node = document.querySelector(arguments[0]); return Boolean(node && node.innerText.includes(arguments[1]))'
  return waitForPage({
    app,
    args: [selector, text],
    label: `"${text}" in ${selector}`,
    script,
    timeoutMs,
  })
}

const QUICK_OPEN_FACTS = `
const palette = document.querySelector('[data-testid="quick-open-palette"]');
if (!palette) return { firstResult: null, open: false, query: '' };
const first = [...palette.querySelectorAll('button:not([aria-label])')].at(0);
return { firstResult: first ? first.innerText.trim() : null, open: true, query: palette.querySelector('input')?.value ?? '' };`

// Return on a query with no match yet creates a new empty note, so it is pressed only once the
// typed title is the selected (first) result.
export function quickOpenReady(facts, title) {
  return Boolean(facts?.open && facts.query === title && facts.firstResult?.startsWith(title))
}

const SCREEN_FACTS = `
return {
  dialogs: [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [data-testid="quick-open-palette"]')].map((node) => node.getAttribute('aria-label') || node.getAttribute('data-testid') || node.innerText.trim().slice(0, 40)),
  editor: document.querySelector('.bn-editor')?.innerText ?? null,
  text: document.body ? document.body.innerText : '',
  title: document.title,
};`
const SUMMARY_TEXT_CHARS = 300

function excerpt(text, chars) {
  return text.replace(/\s+/g, ' ').trim().slice(0, chars) || '(empty)'
}

export function screenSummary({ dialogs, editor, text, title }) {
  const shownEditor = editor === null ? 'none' : excerpt(editor, SUMMARY_TEXT_CHARS)
  return `window "${title}"; dialogs: ${dialogs.length ? dialogs.join(', ') : 'none'}; editor: ${shownEditor}; text: ${excerpt(text, SUMMARY_TEXT_CHARS)}`
}

export async function describeScreen(app) {
  return screenSummary(await app.js(SCREEN_FACTS))
}

const QUICK_OPEN_ATTEMPTS = 3

async function quickOpenTitle(app, title) {
  app.key('Escape')
  app.key('ctrl+p')
  await waitForPage({
    app,
    label: 'quick open',
    script: 'return Boolean(document.querySelector(\'[data-testid="quick-open-palette"] input\') === document.activeElement)',
  })
  app.xdotool(['type', '--delay', '30', title])
  // A debug build indexing the fixture vault on a CI machine can take a while to find it.
  await waitUntil({
    check: async () => quickOpenReady(await app.js(QUICK_OPEN_FACTS), title),
    label: `quick open to select "${title}"`,
    timeoutMs: 60_000,
  })
}

async function openNote(app, { title, lastLine, measureUiStall = false, timeoutMs }) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await quickOpenTitle(app, title)
      break
    } catch (error) {
      if (attempt >= QUICK_OPEN_ATTEMPTS) throw error
    }
  }
  if (measureUiStall) {
    await app.js(`
      const state = { lastFrame: null, maxGapMs: 0, running: true };
      window.__tolariaOpenStall = state;
      const frame = (time) => {
        if (state.lastFrame !== null) state.maxGapMs = Math.max(state.maxGapMs, time - state.lastFrame);
        state.lastFrame = time;
        if (state.running) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      return true;
    `)
  }
  app.key('Return')
  await waitForText({ app, selector: '.bn-editor', text: lastLine, timeoutMs })
  await delay(1000)
  if (measureUiStall) {
    return await app.js('window.__tolariaOpenStall.running = false; return window.__tolariaOpenStall.maxGapMs')
  }
  return null
}

async function clickElementStartingWith(app, { selector, text, atEnd = false, reveal = false }) {
  const box = await app.js(ELEMENT_CENTER, [selector, text, reveal])
  if (!box) throw new Error(`no ${selector} starting with "${text}"`)
  const cssX = atEnd ? box.right - 2 : box.x
  app.xdotool(['mousemove', ...devicePoint(cssX, box.y, box.dpr), 'click', '1'])
  await delay(400)
}

const TYPING_NOTE = {
  anchor: 'A short note',
  endKey: true,
  lastLine: 'typing latency check',
  title: TYPING_NOTE_TITLE,
}

// TOL-541: keys go at the end of the first paragraph of the 120-section note.
const LONG_NOTE = {
  anchor: 'Section 1 keeps',
  lastLine: 'Section 120',
  title: LONG_NOTE_TITLE,
}

// Keys go in the heading above the block, never inside it (TOL-537).
const codeBlockTypingNote = ({ title }) => ({
  anchor: 'Long code block typing check',
  lastLine: title,
  measureUiStall: true,
  title,
})

const foldTypingNote = (foldNoteCase, folded) => ({
  anchor: foldNoteAnchor(foldNoteCase),
  foldHeadings: folded ? FOLDED_SECTIONS.map(foldSectionHeading) : [],
  lastLine: foldNoteAnchor(foldNoteCase),
  title: foldNoteCase.title,
})

const HEADING_SELECTOR = '.bn-editor [data-content-type="heading"] .bn-inline-content'

// The caret of the side menu next to the hovered heading; a menu still showing for another
// block would add a block instead of folding.
const FOLD_TOGGLE_CENTER = `
const button = document.querySelector('.bn-side-menu [data-test="headingCollapseToggle"]')?.closest('button');
if (!button) return null;
const rect = button.getBoundingClientRect();
const y = rect.top + rect.height / 2;
return rect.width > 0 && Math.abs(y - arguments[0]) < 24 ? { dpr: devicePixelRatio, x: rect.left + rect.width / 2, y } : null;`

// A folded section hides the block right after its heading.
const SECTION_FOLDED = `
const heading = [...document.querySelectorAll(arguments[0])].find((node) => (node.textContent ?? "").trim().startsWith(arguments[1]));
const next = heading?.closest('.bn-block-outer')?.nextElementSibling;
return Boolean(next && getComputedStyle(next).display === 'none');`

const FOLD_ATTEMPTS = 3
const FOLD_HOVER_OFFSET_PX = 60
const FOLD_HOVER_SETTLE_MS = 300

async function revealHeading(app, heading) {
  if (!(await app.js(ELEMENT_CENTER, [HEADING_SELECTOR, heading, true]))) throw new Error(`no heading starting with "${heading}"`)
  await delay(FOLD_HOVER_SETTLE_MS)
  return app.js(ELEMENT_CENTER, [HEADING_SELECTOR, heading, false])
}

function sectionFolded(app, heading) {
  return app.js(SECTION_FOLDED, [HEADING_SELECTOR, heading])
}

// Hovering a heading shows its side menu, and its caret folds the section, as a user does it.
// A build that is slow with folded sections (TOL-689) can miss a hover or a click, so both are
// retried, never clicking a section that folded meanwhile.
async function tryFoldHeading(app, heading) {
  const box = await revealHeading(app, heading)
  // Coming from the block below makes the side menu move to this heading even when it
  // already showed for it before the note scrolled.
  app.xdotool(['mousemove', ...devicePoint(box.x, box.y + FOLD_HOVER_OFFSET_PX, box.dpr)])
  await delay(FOLD_HOVER_SETTLE_MS)
  app.xdotool(['mousemove', ...devicePoint(box.x, box.y, box.dpr)])
  await waitForPage({ app, args: [box.y], label: `the fold caret of "${heading}"`, script: FOLD_TOGGLE_CENTER })
  const toggle = await app.js(FOLD_TOGGLE_CENTER, [box.y])
  if (await sectionFolded(app, heading)) return
  app.xdotool(['mousemove', ...devicePoint(toggle.x, toggle.y, toggle.dpr), 'click', '1'])
  await waitUntil({ check: () => sectionFolded(app, heading), label: `"${heading}" to fold`, timeoutMs: KEY_PAINT_TIMEOUT_MS })
}

function foldHeading(app, heading, attempt = 1) {
  return tryFoldHeading(app, heading).catch((error) => {
    if (attempt >= FOLD_ATTEMPTS) throw error
    return foldHeading(app, heading, attempt + 1)
  })
}

async function prepareTypingNote(app, note) {
  const openStallMs = await openNote(app, {
    lastLine: note.lastLine,
    measureUiStall: Boolean(note.measureUiStall),
    timeoutMs: KEY_PAINT_TIMEOUT_MS,
    title: note.title,
  })
  for (const heading of note.foldHeadings ?? []) await foldHeading(app, heading)
  await clickElementStartingWith(app, {
    atEnd: true,
    reveal: true,
    selector: '.bn-editor .bn-inline-content',
    text: note.anchor,
  })
  if (note.endKey) app.key('ctrl+End')
  return openStallMs
}

// One key at a time, each painted before the next, so every sample is independent instead
// of measuring a growing input queue.
async function typeMeasuredKeys(app) {
  await app.js(TYPING_PROBE)
  for (const [index, character] of [...TYPED_TEXT].entries()) {
    app.xdotool(['type', character])
    await app.js(SAMPLE_PAINTED, [index + 1, KEY_PAINT_TIMEOUT_MS])
    await delay(KEY_GAP_MS)
  }
  const state = await app.js('return window.__tolariaRenderPerf')
  if (state.inputs < TYPED_TEXT.length) throw new Error(`only ${state.inputs} of ${TYPED_TEXT.length} keystrokes reached the editor`)
  await waitForText({
    app,
    selector: '.bn-editor',
    text: TYPED_TEXT,
    timeoutMs: KEY_PAINT_TIMEOUT_MS,
  })
  return state
}

const openStallMetric = openStallMs => ({
  openStallMs: {
    count: 1,
    median: Math.round(openStallMs * 10) / 10,
    p90: openStallMs,
  },
})

async function measureTyping(app, note = TYPING_NOTE) {
  const openStallMs = await prepareTypingNote(app, note)
  const state = await typeMeasuredKeys(app)
  return {
    keyToSecondFrameMs: summarizeSamples(state.samples.slice(TYPING_WARMUPS)),
    ...(note.measureUiStall ? openStallMetric(openStallMs) : {}),
    longTasks: summarizeKeyLongTasks(state.gaps.slice(TYPING_WARMUPS)),
  }
}

async function measureCodeBlockTyping(app, codeBlockIndex) {
  const codeBlockCase = CODE_BLOCK_CASES.at(codeBlockIndex)
  if (!codeBlockCase) throw new Error(`unknown code block performance case ${codeBlockIndex + 1}`)
  return measureTyping(app, codeBlockTypingNote(codeBlockCase))
}

// Under load X wheel events arrive in bursts; scrolling back before the queue drains would
// cancel the downward scroll instead of measuring it.
function waitForScrollToSettle(app) {
  const script = 'const scrolls = window.__tolariaRenderPerf.scrolls; return scrolls.length > 0 && performance.now() - scrolls.at(-1) > 400'
  return waitForPage({
    app,
    label: 'the scroll to settle',
    script,
    timeoutMs: 30_000,
  })
}

async function measureScroll(app, selector) {
  const target = await app.js(SCROLL_PROBE, [selector])
  if (!target) throw new Error(`no scroll container ${selector}`)
  const point = devicePoint(target.x, target.y, target.dpr)
  app.xdotool(['mousemove', ...point, 'click', '--repeat', String(WHEEL_TICKS), '--delay', String(WHEEL_GAP_MS), '5'])
  await waitForScrollToSettle(app)
  app.xdotool(['click', '--repeat', String(WHEEL_TICKS), '--delay', String(WHEEL_GAP_MS), '4'])
  await waitForScrollToSettle(app)
  const state = await app.js('const state = window.__tolariaRenderPerf; state.running = false; return state')
  const scrolled = state.maxTop - state.startTop
  if (state.scrolls.length === 0 || scrolled < MIN_SCROLLED_PX) throw new Error(`${selector} scrolled only ${scrolled}px`)
  return {
    frameMs: summarizeSamples(scrollFrameIntervals({ frames: state.frames, scrolls: state.scrolls })),
  }
}

async function measureNoteScroll(app) {
  await openNote(app, { lastLine: 'Section 120', title: LONG_NOTE_TITLE })
  return measureScroll(app, '.editor-scroll-area')
}

async function measureListScroll(app) {
  await clickElementStartingWith(app, {
    selector: '[data-testid="sidebar-top-nav"] *',
    text: 'All Notes',
  })
  const selector = '[data-testid="virtuoso-scroller"]'
  const script = 'const node = document.querySelector(arguments[0]); return Boolean(node && node.scrollHeight > 20 * node.clientHeight)'
  await waitForPage({
    app,
    args: [selector],
    label: 'a long note list',
    script,
  })
  await delay(1000)
  return measureScroll(app, selector)
}

async function measureFoldTyping(app, foldNoteIndex, folded) {
  const foldNoteCase = FOLD_NOTE_CASES.at(foldNoteIndex)
  if (!foldNoteCase) throw new Error(`unknown fold note performance case ${foldNoteIndex + 1}`)
  return measureTyping(app, foldTypingNote(foldNoteCase, folded))
}

const MEASUREMENTS = {
  codeBlockTyping: (app, codeBlockIndex) => measureCodeBlockTyping(app, codeBlockIndex),
  foldTyping: measureFoldTyping,
  longNoteTyping: app => measureTyping(app, LONG_NOTE),
  scrollList: measureListScroll,
  scrollNote: measureNoteScroll,
  typing: app => measureTyping(app),
}

export async function runLaunchSteps(app, launch) {
  const results = {}
  for (const [step, scenarioName, ...args] of launch.steps) {
    const { longTasks, ...metrics } = await Reflect.get(MEASUREMENTS, step)(app, ...args)
    Reflect.set(results, scenarioName, {
      env: launch.env,
      longTasks,
      metrics,
      requestedWindow: `${launch.windowSize.width}x${launch.windowSize.height}`,
      scale: launch.scale,
      window: app.windowSize,
    })
  }
  return results
}
