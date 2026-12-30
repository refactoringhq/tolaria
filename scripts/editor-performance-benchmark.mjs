#!/usr/bin/env node
/* global fetch, performance, setTimeout */

import { spawn } from 'node:child_process'
import console from 'node:console'
import { mkdir, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'
import {
  aggregateSamples,
  buildSamplePlan,
} from './editor-performance-statistics.mjs'
import {
  printSummary,
  printThresholdFailures,
  readThresholds,
  thresholdFailures,
  updateThresholds,
  writeThresholds,
} from './editor-performance-thresholds.mjs'
import {
  chapteredMarkdown,
  foldSection,
  largeMarkdown,
  measureEditFrame,
  measureListScroll,
  measurePaintedEdit,
  openFixturePage,
  parsePerfMetrics,
  placeCaretInParagraph,
  startupMarkMs,
  syntheticEntry,
  syntheticVaultEntries,
  waitForEditableParagraph,
  waitForEditorSection,
} from './editor-performance-benchmark-page.mjs'

const rootDir = process.cwd()
const defaultThresholdsPath = resolve(rootDir, '.editor-performance-thresholds.json')
const defaultPort = '41742'
const scenarios = {
  startup: {
    entryCount: 500,
    fixtureLabel: '500 deterministic vault entries',
    kind: 'startup',
    metricNames: ['reactShellMs', 'activeVaultUsableMs', 'appInteractiveMs'],
  },
  list: {
    entryCount: 2_000,
    fixtureLabel: '2,000 deterministic virtualized rows',
    kind: 'list',
    metricNames: ['listScrollReadyMs'],
  },
  small: {
    entryCount: 500,
    fixtureLabel: '5-section note in a 500-entry vault',
    kind: 'note',
    metricNames: [
      'editorVisibleMs',
      'firstContentMs',
      'fullAppliedMs',
      'editFrameMs',
      'blockResolveMs',
      'blockApplyMs',
      'noteOpenEditorSwapMs',
      'noteOpenTotalMs',
    ],
    sectionCount: 5,
    title: 'Perf Small Note',
  },
  large: {
    entryCount: 500,
    fixtureLabel: '460-section note in a 500-entry vault',
    kind: 'note',
    metricNames: [
      'editorVisibleMs',
      'firstContentMs',
      'fullAppliedMs',
      'editFrameMs',
      'blockResolveMs',
      'blockApplyMs',
      'noteOpenEditorSwapMs',
      'noteOpenTotalMs',
    ],
    sectionCount: 460,
    title: 'Perf Large Note',
  },
  folded: {
    chapterCount: 3,
    entryCount: 500,
    fixtureLabel: '3-section, 1,500-paragraph note with 2 folded sections',
    foldedSections: [2, 3],
    kind: 'folded',
    metricNames: ['foldedEditPaintMs'],
    paragraphsPerChapter: 500,
    title: 'Perf Folded Note',
  },
}
const defaultScenarioNames = Object.keys(scenarios)
const metricLabels = {
  blockApplyMs: 'block apply',
  blockResolveMs: 'block resolve',
  editFrameMs: 'edit frame',
  editorVisibleMs: 'editor visible',
  firstContentMs: 'first content rendered',
  foldedEditPaintMs: 'edit painted, folded',
  fullAppliedMs: 'full note applied',
  noteOpenEditorSwapMs: 'note open editor swap',
  noteOpenTotalMs: 'note open total',
  activeVaultUsableMs: 'active vault usable',
  appInteractiveMs: 'app interactive',
  listScrollReadyMs: 'list scroll rendered',
  reactShellMs: 'React shell',
}

function defaultOptions() {
  return {
    baseUrl: process.env.BASE_URL ?? '',
    headful: false,
    iterations: positiveInteger(process.env.EDITOR_PERF_ITERATIONS ?? '5', 'EDITOR_PERF_ITERATIONS'),
    port: process.env.EDITOR_PERF_PORT ?? defaultPort,
    scenarioNames: defaultScenarioNames,
    thresholdsPath: defaultThresholdsPath,
    update: false,
    warmups: nonNegativeInteger(process.env.EDITOR_PERF_WARMUPS ?? '1', 'EDITOR_PERF_WARMUPS'),
  }
}

function parseArgs(args) {
  const parsed = defaultOptions()
  for (let index = 0; index < args.length; index += 1) {
    index = parseArg(parsed, args, index)
  }

  validateScenarioNames(parsed.scenarioNames)
  return parsed
}

function parseArg(parsed, args, index) {
  const arg = args.at(index)
  if (arg === '--') return index
  if (arg === '--help' || arg === '-h') exitWithHelp(0)
  if (applyFlagOption(parsed, arg)) return index
  if (applyValueOption(parsed, args, index, arg)) return index + 1
  console.error(`Unknown argument: ${arg}`)
  exitWithHelp(2)
  return index
}

function applyFlagOption(parsed, arg) {
  if (arg === '--headful') parsed.headful = true
  else if (arg === '--update') parsed.update = true
  else return false
  return true
}

function applyValueOption(parsed, args, index, arg) {
  const valueOptionNames = [
    '--base-url',
    '--iterations',
    '--port',
    '--scenario',
    '--thresholds',
    '--warmups',
  ]
  if (!valueOptionNames.includes(arg)) return false
  const value = requiredValue(args, index, arg)
  if (arg === '--base-url') parsed.baseUrl = value
  else if (arg === '--iterations') parsed.iterations = positiveInteger(value, arg)
  else if (arg === '--port') parsed.port = value
  else if (arg === '--scenario') parsed.scenarioNames = value.split(',').filter(Boolean)
  else if (arg === '--thresholds') parsed.thresholdsPath = value
  else parsed.warmups = nonNegativeInteger(value, arg)
  return true
}

function validateScenarioNames(scenarioNames) {
  for (const scenarioName of scenarioNames) {
    if (!(scenarioName in scenarios)) {
      console.error(`Unknown scenario: ${scenarioName}`)
      process.exit(2)
    }
  }
}

function exitWithHelp(code) {
  printHelp()
  process.exit(code)
}

const options = parseArgs(process.argv.slice(2))
const thresholdsPath = resolve(rootDir, options.thresholdsPath)
let devServer = null
let stoppingDevServer = false

function requiredValue(args, index, name) {
  const value = args.at(index + 1)
  if (!value || value.startsWith('--')) {
    console.error(`${name} requires a value`)
    process.exit(2)
  }
  return value
}

function positiveInteger(value, name) {
  if (/^[1-9][0-9]*$/.test(String(value))) return Number(value)
  console.error(`${name} must be a positive integer`)
  process.exit(2)
}

function nonNegativeInteger(value, name) {
  if (/^(0|[1-9][0-9]*)$/.test(String(value))) return Number(value)
  console.error(`${name} must be a non-negative integer`)
  process.exit(2)
}

function printHelp() {
  process.stdout.write(`Usage: pnpm perf:editor [options]

Options:
  --base-url <url>       Reuse an existing dev server instead of starting Vite.
  --iterations <count>   Runs per scenario. Default: 5.
  --warmups <count>      Discarded warmup runs per scenario. Default: 1.
  --scenario <names>     Comma-separated scenarios: startup,list,small,large,folded.
  --thresholds <path>    Threshold JSON path. Default: .editor-performance-thresholds.json.
  --update               Ratchet stored baselines and thresholds from the current run.
  --headful              Run Chromium headed for debugging.
`)
}

function round(value) {
  return value === null ? null : Math.round(value * 10) / 10
}

const waitForServer = async (url) => {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch (error) {
      void error
    }
    await new Promise(resolveWait => setTimeout(resolveWait, 250))
  }
  throw new Error(`Timed out waiting for dev server: ${url}`)
}

async function startDevServer() {
  if (options.baseUrl) return options.baseUrl

  const baseUrl = `http://127.0.0.1:${options.port}`
  devServer = spawn(
    'pnpm',
    ['preview', '--host', '127.0.0.1', '--port', options.port, '--strictPort'],
    {
      cwd: rootDir,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  devServer.stdout?.on('data', chunk => process.stdout.write(`[perf-server] ${chunk}`))
  devServer.stderr?.on('data', chunk => process.stderr.write(`[perf-server] ${chunk}`))
  devServer.on('exit', (code, signal) => {
    if (stoppingDevServer) return
    if (signal || code === 0) return
    console.error(`[perf-server] exited with status ${code}`)
  })

  await waitForServer(baseUrl)
  return baseUrl
}

function stopDevServer() {
  if (!devServer || devServer.killed) return
  stoppingDevServer = true
  devServer.stdout?.removeAllListeners('data')
  devServer.stderr?.removeAllListeners('data')
  devServer.kill('SIGTERM')
}

const runStartupIteration = async ({ baseUrl, browser, scenario }) => {
  const entries = syntheticVaultEntries(scenario.entryCount)
  const fixture = await openFixturePage({
    baseUrl,
    browser,
    contentByPath: {},
    entries,
  })
  try {
    return {
      activeVaultUsableMs: await startupMarkMs(fixture.page, 'active_usable'),
      appInteractiveMs: await startupMarkMs(fixture.page, 'app_interactive'),
      perfLogs: fixture.perfLogs,
      reactShellMs: await startupMarkMs(fixture.page, 'react_shell'),
    }
  } finally {
    await fixture.context.close()
  }
}

const runListIteration = async ({ baseUrl, browser, scenario }) => {
  const entries = syntheticVaultEntries(scenario.entryCount)
  const fixture = await openFixturePage({
    baseUrl,
    browser,
    contentByPath: {},
    entries,
  })
  try {
    await startupMarkMs(fixture.page, 'app_interactive')
    return {
      listScrollReadyMs: await measureListScroll(fixture.page, scenario.entryCount),
      perfLogs: fixture.perfLogs,
    }
  } finally {
    await fixture.context.close()
  }
}

function openNoteFixture({ baseUrl, browser, markdown, scenario }) {
  const entry = syntheticEntry({
    index: scenario.entryCount + 1,
    markdown,
    title: scenario.title,
  })
  const entries = syntheticVaultEntries(scenario.entryCount, entry)
  const contentByPath = {}
  Reflect.set(contentByPath, entry.path, markdown)
  return openFixturePage({
    baseUrl,
    browser,
    contentByPath,
    entries,
  })
}

const runNoteIteration = async ({ baseUrl, browser, scenario }) => {
  const markdown = largeMarkdown(scenario.sectionCount, scenario.title)
  const fixture = await openNoteFixture({ baseUrl, browser, markdown, scenario })
  try {
    const title = fixture.page.getByText(scenario.title, { exact: true }).first()
    await title.waitFor({ state: 'visible', timeout: 30_000 })
    const startedAt = await fixture.page.evaluate(() => performance.now())
    await title.click()

    await fixture.page.locator('.editor__blocknote-container').waitFor({ state: 'visible', timeout: 30_000 })
    await fixture.page.locator('.bn-editor').waitFor({ state: 'visible', timeout: 30_000 })
    const editorVisibleAt = await fixture.page.evaluate(() => performance.now())
    await waitForEditorSection(fixture.page, 1)
    const firstContentAt = await fixture.page.evaluate(() => performance.now())
    await waitForEditorSection(fixture.page, scenario.sectionCount)
    const fullAppliedAt = await fixture.page.evaluate(() => performance.now())

    await fixture.page.locator('.bn-editor').click({ timeout: 10_000 })
    const editFrameMs = []
    for (let sample = 0; sample < 8; sample += 1) {
      const value = await measureEditFrame(fixture.page)
      if (typeof value === 'number') editFrameMs.push(value)
      await fixture.page.waitForTimeout(80)
    }

    return {
      ...parsePerfMetrics(fixture.perfLogs),
      editFrameMs,
      editorVisibleMs: editorVisibleAt - startedAt,
      firstContentMs: firstContentAt - startedAt,
      fullAppliedMs: fullAppliedAt - startedAt,
      perfLogs: fixture.perfLogs,
    }
  } finally {
    await fixture.context.close()
  }
}

const runFoldedIteration = async ({ baseUrl, browser, scenario }) => {
  const markdown = chapteredMarkdown(scenario)
  const fixture = await openNoteFixture({ baseUrl, browser, markdown, scenario })
  try {
    await fixture.page.getByText(scenario.title, { exact: true }).first().click({ timeout: 30_000 })
    await waitForEditableParagraph(fixture.page, `${scenario.chapterCount}.${scenario.paragraphsPerChapter}`)
    for (const section of scenario.foldedSections) await foldSection(fixture.page, section)
    await placeCaretInParagraph(fixture.page, '1.1')

    const foldedEditPaintMs = []
    for (let sample = 0; sample < 8; sample += 1) {
      foldedEditPaintMs.push(await measurePaintedEdit(fixture.page))
      await fixture.page.waitForTimeout(80)
    }
    return { foldedEditPaintMs, perfLogs: fixture.perfLogs }
  } finally {
    await fixture.context.close()
  }
}

function runScenarioIteration(args) {
  if (args.scenario.kind === 'startup') return runStartupIteration(args)
  if (args.scenario.kind === 'list') return runListIteration(args)
  if (args.scenario.kind === 'folded') return runFoldedIteration(args)
  return runNoteIteration(args)
}

function metricSamples(runs, metricName) {
  return runs.flatMap(run => Reflect.get(run, metricName))
}

function summarizeScenario(scenarioName, scenario, runs) {
  const aggregates = Object.fromEntries(scenario.metricNames.map((metricName) => [
    metricName,
    aggregateSamples(metricSamples(runs, metricName)),
  ]))
  const medians = Object.fromEntries(Object.entries(aggregates).map(([name, values]) => [
    name,
    round(values.median),
  ]))
  const p90s = Object.fromEntries(Object.entries(aggregates).map(([name, values]) => [
    name,
    round(values.p90),
  ]))

  return {
    fixtureLabel: scenario.fixtureLabel,
    medians,
    p90s,
    runs: runs.map(roundRun),
    scenario: scenarioName,
  }
}

function roundRun(run) {
  return Object.fromEntries(Object.entries(run).map(([name, value]) => {
    if (Array.isArray(value) && name.endsWith('Ms')) return [name, value.map(round)]
    if (typeof value === 'number') return [name, round(value)]
    return [name, value]
  }))
}

function runMetricSummary(scenario, run) {
  return scenario.metricNames
    .map((metricName) => {
      const value = aggregateSamples([Reflect.get(run, metricName)].flat()).median
      return `${metricName}=${round(value)}ms`
    })
    .join(' ')
}

const runBenchmarks = async (baseUrl) => {
  const browser = await chromium.launch({ headless: !options.headful })
  const summaries = {}
  try {
    for (const scenarioName of options.scenarioNames) {
      const scenario = Reflect.get(scenarios, scenarioName)
      process.stdout.write(`[perf] scenario=${scenarioName} fixture="${scenario.fixtureLabel}"\n`)
      const runs = []
      const samplePlan = buildSamplePlan({
        iterations: options.iterations,
        warmups: options.warmups,
      })
      for (const sample of samplePlan) {
        const run = await runScenarioIteration({ baseUrl, browser, scenario })
        const sampleLabel = `${sample.phase}=${sample.ordinal}`
        process.stdout.write(`[perf] ${scenarioName} ${sampleLabel} ${runMetricSummary(scenario, run)}\n`)
        if (sample.phase === 'measured') runs.push(run)
      }
      Reflect.set(summaries, scenarioName, summarizeScenario(scenarioName, scenario, runs))
    }
  } finally {
    await browser.close()
  }
  return summaries
}

async function writeResultFile({ failures, summaries }) {
  await mkdir('test-results', { recursive: true })
  const result = {
    failures,
    generatedAt: new Date().toISOString(),
    iterations: options.iterations,
    scenarios: summaries,
    status: failures.length === 0 ? 'passed' : 'failed',
    thresholdsPath,
    warmups: options.warmups,
  }
  await writeFile('test-results/performance-summary.json', `${JSON.stringify(result, null, 2)}\n`)
  process.stdout.write('\nWrote test-results/performance-summary.json\n')
}

const startedBaseUrl = await startDevServer()
try {
  const summaries = await runBenchmarks(startedBaseUrl)
  const thresholds = await readThresholds(thresholdsPath)
  const activeThresholds = options.update ? updateThresholds(thresholds, summaries) : thresholds

  printSummary({ metricLabels, summaries, thresholds: activeThresholds })

  if (options.update) {
    await writeThresholds(thresholdsPath, activeThresholds)
    process.stdout.write(`\nUpdated ${thresholdsPath}\n`)
  }

  const failures = thresholdFailures(activeThresholds, summaries)
  let exitCode = 0
  if (failures.length > 0) {
    printThresholdFailures({ failures, metricLabels })
    exitCode = 1
  }

  await writeResultFile({ failures, summaries })
  if (exitCode !== 0) process.exitCode = exitCode
} finally {
  stopDevServer()
}
