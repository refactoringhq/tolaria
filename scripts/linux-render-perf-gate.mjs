// Pure logic for the Linux render latency gate (TOL-512): sample statistics, budget and
// regression evaluation, baseline selection and the printed report. The process control
// lives in linux-render-perf-app.mjs so this file stays deterministic and unit-tested.
import { aggregateSamples } from './editor-performance-statistics.mjs'

export const CPU_PAINT_ENV = Object.freeze({
  WEBKIT_DISABLE_COMPOSITING_MODE: '1',
  WEBKIT_DISABLE_DMABUF_RENDERER: '1',
})

export const ACCELERATED_ENV = Object.freeze({
  WEBKIT_DISABLE_COMPOSITING_MODE: '0',
  WEBKIT_DISABLE_DMABUF_RENDERER: '0',
})

const roundMs = value => Math.round(value * 10) / 10

export function summarizeSamples(samples) {
  const { median, p90 } = aggregateSamples(samples)
  return {
    count: samples.length,
    median: median === null ? null : roundMs(median),
    p90: p90 === null ? null : roundMs(p90),
  }
}

// Frame intervals while the view is scrolling: an interval counts when a scroll event fired in
// the frame it starts, so idle frames between wheel bursts do not dilute the result.
export function scrollFrameIntervals({ frames, scrolls }) {
  return frames.slice(1).flatMap((time, index) => {
    const previous = frames.at(index)
    const active = scrolls.some(scroll => scroll >= previous && scroll < time)
    return active ? [time - previous] : []
  })
}

function regressionFailure({ current, previous, regression }) {
  if (typeof previous !== 'number') return null
  const limit = Math.max(previous * regression.ratio, previous + regression.minDeltaMs)
  if (current <= limit) return null
  return { limit: roundMs(limit), previous, reason: 'regressed-vs-main' }
}

// Reads a key the report or budgets file defines, never an inherited property.
const own = (record, key) => new Map(Object.entries(record ?? {})).get(key)
const metricOf = ({ scenarios, scenarioName, metricName }) => own(own(scenarios, scenarioName)?.metrics, metricName)

function budgetFailures(summary, budget) {
  const checks = [
    { max: budget.maxMedianMs, stat: 'median', value: summary.median },
    { max: budget.maxP90Ms, stat: 'p90', value: summary.p90 },
  ]
  return checks
    .filter(({ max, value }) => typeof max === 'number' && value > max)
    .map(({ max, stat, value }) => ({ limit: max, reason: `${stat}-over-budget`, stat, value }))
}

function missingResult(scenarioName, metricName, reason) {
  return { blocking: true, metricName, reason, scenarioName }
}

function evaluateMetric({ scenarioName, metricName, summary, budget, baselineSummary, regression }) {
  if (!budget) return [missingResult(scenarioName, metricName, 'missing-budget')]
  if (typeof summary?.median !== 'number' || summary.count < budget.minSamples) {
    return [missingResult(scenarioName, metricName, 'missing-measurement')]
  }
  const absolute = budgetFailures(summary, budget).map(failure => ({
    ...failure,
    blocking: budget.absoluteGate === 'enforced',
    metricName,
    scenarioName,
  }))
  // A single-sample metric (the open stall) is too noisy to compare with main; its budget alone gates it.
  const previous = budget.compareToMain === false ? undefined : baselineSummary?.median
  const regressed = regressionFailure({ current: summary.median, previous, regression })
  const relative = regressed ? [{ ...regressed, blocking: true, metricName, scenarioName, value: summary.median }] : []
  return [...absolute, ...relative]
}

function scenarioMetrics(budgets, scenarioName) {
  return Object.entries(own(budgets.scenarios, scenarioName)?.metrics ?? {})
}

// A budget with relativeToScenario bounds the median by another scenario of the same run,
// e.g. typing next to a long code block against typing in a short note (TOL-537).
function relativeMetricFinding({ budget, metricName, report, scenarioName, summary }) {
  if (!budget?.relativeToScenario || typeof summary?.median !== 'number') return null
  const reference = metricOf({ metricName, scenarioName: budget.relativeToScenario, scenarios: report.scenarios })
  if (typeof reference?.median !== 'number' || reference.count < 1) {
    return missingResult(scenarioName, metricName, 'missing-reference-measurement')
  }
  const limit = reference.median * budget.maxRatio
  if (summary.median <= limit) return null
  return {
    blocking: true,
    limit: roundMs(limit),
    metricName,
    previous: reference.median,
    ratio: budget.maxRatio,
    reason: 'ratio-over-budget',
    referenceScenario: budget.relativeToScenario,
    scenarioName,
    value: summary.median,
  }
}

function evaluateScenarioMetric({ baseline, budgets, budget, metricName, report, scenarioName }) {
  const summary = metricOf({ metricName, scenarioName, scenarios: report.scenarios })
  const findings = evaluateMetric({
    baselineSummary: metricOf({ metricName, scenarioName, scenarios: baseline?.scenarios }),
    budget,
    metricName,
    regression: budgets.regression,
    scenarioName,
    summary,
  })
  const relative = relativeMetricFinding({ budget, metricName, report, scenarioName, summary })
  return relative ? [...findings, relative] : findings
}

export function evaluateReport({ report, budgets, baseline }) {
  return Object.keys(budgets.scenarios)
    .filter(scenarioName => report.requestedScenarios.includes(scenarioName))
    .flatMap(scenarioName => scenarioMetrics(budgets, scenarioName).flatMap(([metricName, budget]) => (
      evaluateScenarioMetric({ baseline, budget, budgets, metricName, report, scenarioName })
    )))
}

export function blockingFindings(findings) {
  return findings.filter(finding => finding.blocking)
}

function fasterMetric(kept, next) {
  return (next.median ?? Infinity) <= (kept?.median ?? Infinity) ? next : kept
}

function fastestMetrics(kept, next) {
  const metrics = new Map(Object.entries(kept))
  for (const [metricName, metric] of Object.entries(next)) metrics.set(metricName, fasterMetric(metrics.get(metricName), metric))
  return Object.fromEntries(metrics)
}

// A shared or busy host adds noise but never makes the app faster, so a re-measured
// scenario keeps the fastest attempt of each metric; a real regression is slow in every attempt.
// Per metric, because one noisy open stall must not pin a scenario to its slow first attempt.
export function fastestAttempt(previous, next) {
  const merged = new Map(Object.entries(previous))
  for (const [scenarioName, scenario] of Object.entries(next)) {
    const kept = merged.get(scenarioName)
    const metrics = fastestMetrics(kept?.metrics ?? {}, scenario.metrics)
    merged.set(scenarioName, { ...scenario, attempts: (kept?.attempts ?? 1) + 1, metrics })
  }
  return Object.fromEntries(merged)
}

// The paths whose changes can move typing or scrolling in the desktop app, matching the
// CircleCI linux-render-perf job's skip_unless_changed paths (plus the hook that runs it).
const RENDER_INPUTS = /^(src\/|src-tauri\/|public\/|index\.html|vite\.config\.ts|tsconfig|package\.json|pnpm-lock\.yaml|demo-vault-v2\/|scripts\/linux-render-perf|\.linux-render-perf-budgets\.json|\.husky\/pre-push)/

export function touchesRenderInputs(changedPaths) {
  return changedPaths.some(changedPath => RENDER_INPUTS.test(changedPath))
}

// Main and the candidate alternate launch by launch so both see the same host load. A main
// build that no longer starts, or no longer fits the candidate's script (a renamed test id, a
// new host image), must not lock the gate: its launches stop, its partial numbers are dropped
// and the run checks the budgets alone, then records the candidate as the next baseline.
export async function measureAlternating({ binaries, launches, measure }) {
  const measured = { main: {}, mainError: null, scenarios: {} }
  for (const launch of launches) {
    if (binaries.main && !measured.mainError) {
      try {
        Object.assign(measured.main, await measure({ binary: binaries.main, label: 'main', launch }))
      } catch (error) {
        measured.mainError = error.message
        measured.main = {}
      }
    }
    Object.assign(measured.scenarios, await measure({ binary: binaries.candidate, label: 'candidate', launch }))
  }
  return measured
}

export function scenariosToRemeasure(findings) {
  return [...new Set(blockingFindings(findings).map(finding => finding.scenarioName))]
}

// Candidates are builds recorded by earlier passing runs. The baseline is the newest one
// already on main (an ancestor of the baseline ref), never HEAD itself.
export function selectBaseline({ candidates, headSha, isOnMain }) {
  return candidates
    .filter(candidate => candidate.sha !== headSha && isOnMain(candidate.sha))
    .sort((left, right) => right.depth - left.depth)
    .at(0) ?? null
}

export function staleCandidates(candidates, keep) {
  return [...candidates].sort((left, right) => right.depth - left.depth).slice(keep)
}

const formatMs = value => (typeof value === 'number' ? `${value} ms` : 'missing')

function findingLine(finding) {
  const mode = finding.blocking ? 'FAIL' : 'report-only'
  if (finding.reason === 'ratio-over-budget') {
    return `${mode}: ${finding.scenarioName} ${finding.metricName} median ${formatMs(finding.value)} exceeds ${formatMs(finding.limit)} (${formatMs(finding.previous)} in ${finding.referenceScenario} × ${finding.ratio})`
  }
  if (finding.reason === 'regressed-vs-main') {
    return `${mode}: ${finding.scenarioName} ${finding.metricName} median ${formatMs(finding.value)} rose versus main ${formatMs(finding.previous)} (limit ${formatMs(finding.limit)})`
  }
  if (finding.reason.endsWith('over-budget')) {
    return `${mode}: ${finding.scenarioName} ${finding.metricName} ${finding.stat} ${formatMs(finding.value)} is over the ${formatMs(finding.limit)} budget`
  }
  return `${mode}: ${finding.scenarioName} ${finding.metricName} ${finding.reason}`
}

function metricRow({ scenarioName, scenario, metricName, metric, baseline }) {
  const previous = metricOf({ metricName, scenarioName, scenarios: baseline?.scenarios })?.median
  const env = Object.entries(scenario.env).map(([key, value]) => `${key}=${value}`).join(' ')
  return `| ${scenarioName} | ${scenario.window} @${scenario.scale}x | ${metricName} | ${formatMs(metric.median)} | ${formatMs(metric.p90)} | ${metric.count} | ${formatMs(previous)} | ${env} |`
}

function scenarioRows(report, baseline) {
  return Object.entries(report.scenarios).flatMap(([scenarioName, scenario]) => (
    Object.entries(scenario.metrics).map(([metricName, metric]) => metricRow({ baseline, metric, metricName, scenario, scenarioName }))
  ))
}

function baselineLine({ baseline, baselineError }) {
  if (baseline) return `build of ${baseline.sha}, measured in this run on this host`
  if (baselineError) return `could not be measured (${baselineError.trim().split(/\s*\n\s*/).join(' | ')}); only the budgets were checked`
  return 'no main build recorded on this host yet'
}

function hostLines({ report, baseline, baselineError }) {
  const { host } = report
  return [
    `- Commit: ${report.sha}`,
    `- Host: ${host.cpuModel}, ${host.logicalCpus} logical CPUs, WebKitGTK ${host.webkitVersion}, kernel ${host.kernel}`,
    `- Display: ${host.display}; GPU: ${host.gpu}; Wayland: ${host.wayland}`,
    `- Load average at start: ${host.loadAverage}`,
    `- Main baseline: ${baselineLine({ baseline, baselineError })}`,
  ]
}

export function renderMarkdown({ report, baseline, baselineError = null, findings }) {
  const lines = [
    '# Linux render latency gate',
    '',
    ...hostLines({ baseline, baselineError, report }),
    '',
    '| Scenario | Window | Metric | Median | p90 | Samples | Main median | Environment |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...scenarioRows(report, baseline),
    '',
    ...(findings.length ? findings.map(findingLine) : ['All budgets and main comparisons passed.']),
  ]
  return `${lines.join('\n')}\n`
}
