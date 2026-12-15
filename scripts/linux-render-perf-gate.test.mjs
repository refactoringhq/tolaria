import assert from 'node:assert/strict'
import test from 'node:test'

import {
  blockingFindings,
  evaluateReport,
  fastestAttempt,
  measureAlternating,
  scenariosToRemeasure,
  scrollFrameIntervals,
  selectBaseline,
  staleCandidates,
  summarizeKeyLongTasks,
  summarizeSamples,
  touchesRenderInputs,
} from './linux-render-perf-gate.mjs'
import { renderMarkdown } from './linux-render-perf-report.mjs'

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

test('summarizes samples as rounded median, p90 and p95', () => {
  assert.deepEqual(summarizeSamples([50, 40, 60, 100, 45]), {
    count: 5,
    median: 50,
    p90: 84,
    p95: 92,
  })
  assert.deepEqual(summarizeSamples([]), {
    count: 0,
    median: null,
    p90: null,
    p95: null,
  })
})

test('counts each gap over 50 ms inside a measured key as one long task', () => {
  // Per key: keydown to its handler, handler to the first frame, first to second frame.
  const keyGaps = [
    [1, 12, 16],
    [0.4, 50, 16],
    [2, 50.6, 16.2],
    [70, 640, 16],
  ]
  assert.deepEqual(summarizeKeyLongTasks(keyGaps), {
    count: 3,
    maxMs: 640,
    totalMs: 761,
  })
  assert.deepEqual(summarizeKeyLongTasks([]), { count: 0, maxMs: 0, totalMs: 0 })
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

test('long-code typing blocks when it exceeds twice the normal-note latency', () => {
  const measured = report({ typing: 35 })
  measured.requestedScenarios.push('typing-code-block-1')
  measured.scenarios['typing-code-block-1'] = scenario({
    keyToSecondFrameMs: { count: 48, median: 70, p90: 80 },
    openStallMs: { count: 1, median: 420, p90: 420 },
  })
  const configured = structuredClone(budgets)
  configured.scenarios['typing-code-block-1'] = {
    metrics: {
      keyToSecondFrameMs: {
        absoluteGate: 'enforced',
        maxMedianMs: 100,
        minSamples: 40,
        relativeToScenario: 'typing-1920x1080',
        maxRatio: 2,
      },
      openStallMs: {
        absoluteGate: 'enforced',
        maxMedianMs: 500,
        minSamples: 1,
      },
    },
  }

  assert.deepEqual(blockingFindings(evaluateReport({ baseline: null, budgets: configured, report: measured })), [])
  const overLimit = structuredClone(measured)
  overLimit.scenarios['typing-code-block-1'].metrics.keyToSecondFrameMs.median = 71
  assert.equal(
    blockingFindings(
      evaluateReport({
        baseline: null,
        budgets: configured,
        report: overLimit,
      }),
    )[0]?.reason,
    'relative-budget-exceeded',
  )
})

test('a code-block typing result fails closed without the normal-note reference', () => {
  const ratioBudgets = {
    regression: budgets.regression,
    scenarios: {
      'typing-code-block-1': {
        metrics: { keyToSecondFrameMs: { absoluteGate: 'enforced', maxRatio: 2, minSamples: 40, relativeToScenario: 'typing-1920x1080' } },
      },
    },
  }
  const measured = {
    ...report(),
    requestedScenarios: ['typing-code-block-1'],
    scenarios: { 'typing-code-block-1': scenario({ keyToSecondFrameMs: { count: 40, median: 30, p90: 40 } }) },
  }
  const findings = blockingFindings(evaluateReport({ baseline: null, budgets: ratioBudgets, report: measured }))
  assert.deepEqual(
    findings.map(finding => finding.reason),
    ['missing-relative-measurement'],
  )
})

test('an enforced scroll budget blocks on median or p90', () => {
  const findings = blockingFindings(evaluateReport({ baseline: null, budgets, report: report({ scroll: 30, scrollP90: 70 }) }))
  assert.deepEqual(
    findings.map(finding => finding.reason),
    ['p90-over-budget'],
  )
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
  assert.deepEqual(
    staleCandidates(candidates, 2).map(candidate => candidate.depth),
    [3, 1],
  )
})

test('the printed report names host facts, window, environment, median and p90', () => {
  const markdown = renderMarkdown({ baseline: report({ sha: 'main' }), findings: [], report: report() })
  assert.match(markdown, /Test CPU, 8 logical CPUs, WebKitGTK 2\.52\.6/)
  assert.match(markdown, /Display: Xvfb; GPU: none; Wayland: no/)
  assert.match(
    markdown,
    /\| typing-1920x1080 \| 1920x1080 @1x \| keyToSecondFrameMs \| 53 ms \| 63 ms \| missing \| 40 \| not counted \| 53 ms \| WEBKIT_DISABLE_COMPOSITING_MODE=1 \|/,
  )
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

test('a re-measured scenario keeps the fastest attempt of each metric on its own', () => {
  const first = {
    'typing-code-block-1': scenario({ keyToSecondFrameMs: { count: 49, median: 40, p90: 50 }, openStallMs: { count: 1, median: 600, p90: 600 } }),
  }
  const second = {
    'typing-code-block-1': scenario({ keyToSecondFrameMs: { count: 49, median: 45, p90: 55 }, openStallMs: { count: 1, median: 200, p90: 200 } }),
  }
  const merged = fastestAttempt(first, second)['typing-code-block-1']
  assert.equal(merged.metrics.keyToSecondFrameMs.median, 40)
  assert.equal(merged.metrics.openStallMs.median, 200)
  assert.equal(merged.attempts, 2)
})

test('a metric with compareToMain false is held to its budget only, never to the main build', () => {
  const stallBudgets = {
    regression: budgets.regression,
    scenarios: { 'typing-code-block-1': { metrics: { openStallMs: { absoluteGate: 'enforced', compareToMain: false, maxMedianMs: 500, minSamples: 1 } } } },
  }
  const measured = median => ({
    ...report(),
    requestedScenarios: ['typing-code-block-1'],
    scenarios: { 'typing-code-block-1': scenario({ openStallMs: { count: 1, median, p90: median } }) },
  })
  const baseline = measured(100)

  assert.equal(blockingFindings(evaluateReport({ baseline, budgets: stallBudgets, report: measured(300) })).length, 0)
  const overBudget = blockingFindings(evaluateReport({ baseline, budgets: stallBudgets, report: measured(501) }))
  assert.deepEqual(
    overBudget.map(finding => finding.reason),
    ['median-over-budget'],
  )
})

test('only scenarios with blocking findings are re-measured', () => {
  const findings = evaluateReport({ baseline: report({ sha: 'main', typing: 40 }), budgets, report: report({ typing: 80 }) })
  assert.deepEqual(scenariosToRemeasure(findings), ['typing-1920x1080'])
})

const fakeLaunches = [{ name: 'large' }, { name: 'small' }]
const fakeResult = (label, launch) => ({ [`typing-${launch.name}`]: { metrics: { keyToSecondFrameMs: { median: label === 'main' ? 20 : 21 } } } })

test('a main build that cannot be launched falls back to the budgets instead of failing the run', async () => {
  const calls = []
  const measured = await measureAlternating({
    binaries: { candidate: '/candidate', main: '/main' },
    launches: fakeLaunches,
    measure: async ({ label, launch }) => {
      calls.push(`${label}-${launch.name}`)
      if (label === 'main' && launch.name === 'small') throw new Error('no element [data-testid="sidebar-top-nav"]')
      return fakeResult(label, launch)
    },
  })
  assert.equal(measured.mainError, 'no element [data-testid="sidebar-top-nav"]')
  assert.deepEqual(measured.main, {}, 'partial main numbers are dropped, never compared')
  assert.deepEqual(Object.keys(measured.scenarios), ['typing-large', 'typing-small'])
  assert.deepEqual(calls, ['main-large', 'candidate-large', 'candidate-small', 'main-small'])
})

test('after the main build fails once, it is not launched again in that run', async () => {
  const calls = []
  const measured = await measureAlternating({
    binaries: { candidate: '/candidate', main: '/main' },
    launches: fakeLaunches,
    measure: async ({ label, launch }) => {
      calls.push(`${label}-${launch.name}`)
      if (label === 'main') throw new Error('the app did not start')
      return fakeResult(label, launch)
    },
  })
  assert.equal(measured.mainError, 'the app did not start')
  assert.deepEqual(calls, ['main-large', 'candidate-large', 'candidate-small'])
})

test('the start order alternates by launch and by attempt, so neither build always starts second', async () => {
  const order = async round => {
    const calls = []
    await measureAlternating({
      binaries: { candidate: '/candidate', main: '/main' },
      launches: fakeLaunches,
      measure: async ({ label, launch }) => {
        calls.push(`${label}-${launch.name}`)
        return fakeResult(label, launch)
      },
      round,
    })
    return calls
  }
  assert.deepEqual(await order(0), ['main-large', 'candidate-large', 'candidate-small', 'main-small'])
  assert.deepEqual(await order(1), ['candidate-large', 'main-large', 'main-small', 'candidate-small'])
})

test('a main build that fails after the candidate started first keeps the candidate numbers', async () => {
  const measured = await measureAlternating({
    binaries: { candidate: '/candidate', main: '/main' },
    launches: fakeLaunches,
    measure: async ({ label, launch }) => {
      if (label === 'main') throw new Error('the app did not start')
      return fakeResult(label, launch)
    },
    round: 1,
  })
  assert.equal(measured.mainError, 'the app did not start')
  assert.deepEqual(measured.main, {})
  assert.deepEqual(Object.keys(measured.scenarios), ['typing-large', 'typing-small'])
})

test('a candidate that cannot be launched still fails the run', async () => {
  await assert.rejects(
    measureAlternating({
      binaries: { candidate: '/candidate', main: '/main' },
      launches: fakeLaunches,
      measure: async ({ label, launch }) => {
        if (label === 'candidate') throw new Error('candidate broke')
        return fakeResult(label, launch)
      },
    }),
    /candidate broke/,
  )
})

test('the report says when the main baseline could not be measured', () => {
  const report = {
    host: { cpuModel: 'cpu', display: 'Xvfb', gpu: 'none', kernel: 'k', loadAverage: '1.0', logicalCpus: 8, wayland: 'no', webkitVersion: '2.52' },
    requestedScenarios: [],
    scenarios: {},
    sha: 'abc',
  }
  const markdown = renderMarkdown({ baseline: null, baselineError: 'the app did not start', findings: [], report })
  assert.match(markdown, /Main baseline: could not be measured \(the app did not start\); only the budgets were checked/)
  assert.match(
    renderMarkdown({ baseline: null, baselineError: 'timeout\nold build panicked\n', findings: [], report }),
    /could not be measured \(timeout \| old build panicked\)/,
  )
  assert.match(renderMarkdown({ baseline: null, findings: [], report }), /no main build recorded on this host yet/)
})

test('the pre-push gate runs only when the push changes what the desktop app renders', () => {
  assert.equal(touchesRenderInputs(['src/components/Editor.tsx']), true)
  assert.equal(touchesRenderInputs(['src-tauri/src/lib.rs']), true)
  assert.equal(touchesRenderInputs(['scripts/linux-render-perf-app.mjs']), true)
  assert.equal(touchesRenderInputs(['pnpm-lock.yaml']), true)
  assert.equal(touchesRenderInputs(['apps/mobile/src/App.tsx', 'docs/PERFORMANCE.md', 'site/landing/src/App.tsx']), false)
  assert.equal(touchesRenderInputs([]), false)
})

// TOL-575 (2026-12-15): unchanged code failed at load 16 because a quiet main launch in one
// attempt was compared with candidate launches from busier attempts.
const pairOf = (mainTyping, candidateTyping) => ({ main: report({ sha: 'main', typing: mainTyping }).scenarios, scenarios: report({ typing: candidateTyping }).scenarios })

test('a rise versus main that is gone in one back-to-back attempt does not block', () => {
  const pairs = [pairOf(21, 42), pairOf(45, 44), pairOf(30, 41)]
  const findings = evaluateReport({ baseline: report({ sha: 'main', typing: 21 }), budgets, pairs, report: report({ typing: 41 }) })
  assert.deepEqual(blockingFindings(findings), [])
})

test('a rise versus main in every back-to-back attempt still blocks, with the mildest attempt reported', () => {
  const pairs = [pairOf(21, 42), pairOf(45, 70), pairOf(30, 48)]
  const blocking = blockingFindings(evaluateReport({ baseline: report({ sha: 'main', typing: 21 }), budgets, pairs, report: report({ typing: 42 }) }))
  assert.equal(blocking.length, 1)
  assert.equal(blocking[0].reason, 'regressed-vs-main')
  assert.equal(blocking[0].attempts, 3)
  assert.equal(blocking[0].previous, 45)
  assert.equal(blocking[0].value, 70)
  assert.match(renderMarkdown({ baseline: report({ sha: 'main' }), findings: blocking, report: report() }), /in all 3 back-to-back attempts/)
})

test('the paired rule never relaxes the absolute budgets', () => {
  const enforced = structuredClone(budgets)
  enforced.scenarios['typing-1920x1080'].metrics.keyToSecondFrameMs.absoluteGate = 'enforced'
  const pairs = [pairOf(60, 61), pairOf(55, 56)]
  const blocking = blockingFindings(evaluateReport({ baseline: report({ sha: 'main', typing: 55 }), budgets: enforced, pairs, report: report({ typing: 56 }) }))
  assert.deepEqual(blocking.map(finding => finding.reason), ['median-over-budget'])
})
