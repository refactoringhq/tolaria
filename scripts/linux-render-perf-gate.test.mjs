import assert from 'node:assert/strict'
import test from 'node:test'

import {
  blockingFindings,
  evaluateReport,
  fastestAttempt,
  renderMarkdown,
  scenariosToRemeasure,
  scrollFrameIntervals,
  selectBaseline,
  staleCandidates,
  summarizeSamples,
} from './linux-render-perf-gate.mjs'

const host = { cpuModel: 'Test CPU', display: 'Xvfb', gpu: 'none', kernel: '6.8', loadAverage: '1.0', logicalCpus: 8, wayland: 'no', webkitVersion: '2.52.6' }

const budgets = {
  regression: { minDeltaMs: 8, ratio: 1.25 },
  scenarios: {
    'scroll-note-1920x1080': { metrics: { frameMs: { absoluteGate: 'enforced', maxMedianMs: 40, maxP90Ms: 60, minSamples: 20 } } },
    'typing-1920x1080': { metrics: { keyToSecondFrameMs: { absoluteGate: 'report-only', maxMedianMs: 50, minSamples: 40 } } },
  },
}

function scenario(metrics) {
  return { env: { WEBKIT_DISABLE_COMPOSITING_MODE: '1' }, metrics, scale: 1, window: '1920x1080' }
}

function report({ sha = 'head', typing = 53, scroll = 30, scrollP90 = 45 } = {}) {
  return {
    host,
    recordedAt: '2026-12-04T20:00:00.000Z',
    requestedScenarios: ['typing-1920x1080', 'scroll-note-1920x1080'],
    scenarios: {
      'scroll-note-1920x1080': scenario({ frameMs: { count: 60, median: scroll, p90: scrollP90 } }),
      'typing-1920x1080': scenario({ keyToSecondFrameMs: { count: 40, median: typing, p90: typing + 10 } }),
    },
    sha,
  }
}

test('summarizes samples as rounded median and p90', () => {
  assert.deepEqual(summarizeSamples([50, 40, 60, 100, 45]), { count: 5, median: 50, p90: 84 })
  assert.deepEqual(summarizeSamples([]), { count: 0, median: null, p90: null })
})

test('counts only frame intervals that overlap scrolling', () => {
  const frames = [0, 16, 40, 100, 116, 600, 616, 650]
  const scrolls = [10, 50, 90, 610, 640]
  assert.deepEqual(scrollFrameIntervals({ frames, scrolls }), [16, 60, 16, 34])
  assert.deepEqual(scrollFrameIntervals({ frames, scrolls: [] }), [])
})

test('an absolute typing budget miss is reported but only blocks once the gate is enforced', () => {
  const findings = evaluateReport({ baseline: null, budgets, report: report({ typing: 53 }) })
  assert.equal(findings.length, 1)
  assert.equal(findings[0].reason, 'median-over-budget')
  assert.equal(blockingFindings(findings).length, 0)

  const enforced = structuredClone(budgets)
  enforced.scenarios['typing-1920x1080'].metrics.keyToSecondFrameMs.absoluteGate = 'enforced'
  assert.equal(blockingFindings(evaluateReport({ baseline: null, budgets: enforced, report: report({ typing: 53 }) })).length, 1)
})

test('a material rise versus main always blocks, even before the absolute budget is green', () => {
  const baseline = report({ sha: 'main', typing: 53 })
  const findings = evaluateReport({ baseline, budgets, report: report({ typing: 70 }) })
  const blocking = blockingFindings(findings)
  assert.equal(blocking.length, 1)
  assert.equal(blocking[0].reason, 'regressed-vs-main')
  assert.equal(blocking[0].limit, 66.3)
})

test('ordinary jitter versus main does not block', () => {
  const baseline = report({ scroll: 20, sha: 'main', typing: 53 })
  const findings = evaluateReport({ baseline, budgets, report: report({ scroll: 27, typing: 60 }) })
  assert.equal(blockingFindings(findings).length, 0)
})

test('an enforced scroll budget blocks on median or p90', () => {
  const findings = blockingFindings(evaluateReport({ baseline: null, budgets, report: report({ scroll: 30, scrollP90: 70 }) }))
  assert.deepEqual(findings.map(finding => finding.reason), ['p90-over-budget'])
})

test('fails closed when a measurement or budget is missing', () => {
  const partial = report()
  delete partial.scenarios['scroll-note-1920x1080']
  assert.deepEqual(
    blockingFindings(evaluateReport({ baseline: null, budgets, report: partial })).map(finding => finding.reason),
    ['missing-measurement'],
  )

  const thin = report()
  thin.scenarios['typing-1920x1080'].metrics.keyToSecondFrameMs.count = 12
  assert.equal(blockingFindings(evaluateReport({ baseline: null, budgets, report: thin }))[0].reason, 'missing-measurement')

  const noBudget = structuredClone(budgets)
  noBudget.scenarios['typing-1920x1080'].metrics.keyToSecondFrameMs = undefined
  assert.equal(blockingFindings(evaluateReport({ baseline: null, budgets: noBudget, report: report({ typing: 10 }) }))[0].reason, 'missing-budget')
})

test('the baseline is the newest recorded main build, never HEAD or an unpushed build', () => {
  const candidates = [
    { depth: 10, sha: 'old' },
    { depth: 12, sha: 'newest' },
    { depth: 13, sha: 'head' },
    { depth: 14, sha: 'unpushed' },
  ]
  const onMain = new Set(['old', 'newest', 'head'])
  assert.equal(selectBaseline({ candidates, headSha: 'head', isOnMain: sha => onMain.has(sha) }).sha, 'newest')
  assert.equal(selectBaseline({ candidates: [], headSha: 'head', isOnMain: () => true }), null)
})

test('keeps only the newest recorded builds', () => {
  const candidates = [1, 5, 3, 4].map(depth => ({ depth, sha: `s${depth}` }))
  assert.deepEqual(staleCandidates(candidates, 2).map(candidate => candidate.depth), [3, 1])
})

test('the printed report names host facts, window, environment, median and p90', () => {
  const markdown = renderMarkdown({ baseline: report({ sha: 'main' }), findings: [], report: report() })
  assert.match(markdown, /Test CPU, 8 logical CPUs, WebKitGTK 2\.52\.6/)
  assert.match(markdown, /Display: Xvfb; GPU: none; Wayland: no/)
  assert.match(markdown, /\| typing-1920x1080 \| 1920x1080 @1x \| keyToSecondFrameMs \| 53 ms \| 63 ms \| 40 \| 53 ms \| WEBKIT_DISABLE_COMPOSITING_MODE=1 \|/)
  assert.match(markdown, /All budgets and main comparisons passed\./)
})

test('a re-measured scenario keeps its fastest attempt and counts attempts', () => {
  const slow = { 'typing-1920x1080': scenario({ keyToSecondFrameMs: { count: 40, median: 90, p90: 120 } }) }
  const fast = { 'typing-1920x1080': scenario({ keyToSecondFrameMs: { count: 40, median: 60, p90: 80 } }) }
  const merged = fastestAttempt(slow, fast)
  assert.equal(merged['typing-1920x1080'].metrics.keyToSecondFrameMs.median, 60)
  assert.equal(merged['typing-1920x1080'].attempts, 2)
  const kept = fastestAttempt(merged, slow)
  assert.equal(kept['typing-1920x1080'].metrics.keyToSecondFrameMs.median, 60)
  assert.equal(kept['typing-1920x1080'].attempts, 3)
})

test('only scenarios with blocking findings are re-measured', () => {
  const findings = evaluateReport({ baseline: report({ sha: 'main', typing: 40 }), budgets, report: report({ typing: 80 }) })
  assert.deepEqual(scenariosToRemeasure(findings), ['typing-1920x1080'])
})
