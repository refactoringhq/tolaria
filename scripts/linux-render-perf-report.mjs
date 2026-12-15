// The printed report of the Linux render latency gate (TOL-512, TOL-541): host facts, one row
// per scenario and metric, then one line per finding. The evaluation lives in
// linux-render-perf-gate.mjs.
import { LONG_TASK_MS, metricOf } from './linux-render-perf-gate.mjs'

const formatMs = value => (typeof value === 'number' ? `${value} ms` : 'missing')

function findingLine(finding) {
  const mode = finding.blocking ? 'FAIL' : 'report-only'
  if (finding.reason === 'regressed-vs-main') {
    return `${mode}: ${finding.scenarioName} ${finding.metricName} median ${formatMs(finding.value)} rose versus main ${formatMs(finding.previous)} (limit ${formatMs(finding.limit)})${finding.attempts > 1 ? `, in all ${finding.attempts} back-to-back attempts (the mildest is shown)` : ''}`
  }
  if (finding.reason === 'relative-budget-exceeded') {
    return `${mode}: ${finding.scenarioName} ${finding.metricName} median ${formatMs(finding.value)} is over ${finding.maxRatio}x the ${finding.reference} median ${formatMs(finding.previous)} (limit ${formatMs(finding.limit)})`
  }
  if (finding.reason === 'long-tasks-over-budget') {
    return `${mode}: ${finding.scenarioName} ${finding.metricName} has ${finding.value} long tasks over ${LONG_TASK_MS} ms, over the budget of ${finding.limit}`
  }
  if (finding.reason.endsWith('over-budget')) {
    return `${mode}: ${finding.scenarioName} ${finding.metricName} ${finding.stat} ${formatMs(finding.value)} is over the ${formatMs(finding.limit)} budget`
  }
  return `${mode}: ${finding.scenarioName} ${finding.metricName} ${finding.reason}`
}

const longTaskCell = longTasks => (longTasks ? `${longTasks.count} (max ${longTasks.maxMs} ms)` : 'not counted')

function metricRow({ scenarioName, scenario, metricName, metric, baseline }) {
  const previous = metricOf({
    metricName,
    scenarioName,
    scenarios: baseline?.scenarios,
  })?.median
  const env = Object.entries(scenario.env)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ')
  return `| ${scenarioName} | ${scenario.window} @${scenario.scale}x | ${metricName} | ${formatMs(metric.median)} | ${formatMs(metric.p90)} | ${formatMs(metric.p95)} | ${metric.count} | ${longTaskCell(scenario.longTasks)} | ${formatMs(previous)} | ${env} |`
}

function scenarioRows(report, baseline) {
  return Object.entries(report.scenarios).flatMap(([scenarioName, scenario]) =>
    Object.entries(scenario.metrics).map(([metricName, metric]) => metricRow({ baseline, metric, metricName, scenario, scenarioName })),
  )
}

function baselineLine({ baseline, baselineError }) {
  if (baseline) return `build of ${baseline.sha}, measured in this run on this host`
  if (baselineError)
    return `could not be measured (${baselineError
      .trim()
      .split(/\s*\n\s*/)
      .join(' | ')}); only the budgets were checked`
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
    '| Scenario | Window | Metric | Median | p90 | p95 | Samples | Long tasks > 50 ms | Main median | Environment |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...scenarioRows(report, baseline),
    '',
    ...(findings.length ? findings.map(findingLine) : ['All budgets and main comparisons passed.']),
  ]
  return `${lines.join('\n')}\n`
}
