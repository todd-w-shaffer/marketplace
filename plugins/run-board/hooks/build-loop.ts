// The build loop: what the loop's folder says, and the rows its card draws.
// The contract is the header of scripts/pageloop.sh in the shootsfilm repo.
// Everything here is pure; register.tsx reads the files and paints the rows.
import type { BuildLoop, BuildNow, BuildRound, BuildSlice, BuildStage, BuildStageKind } from '../types'
import { clipLabel, countUp, dollars, isObject, loopCostOf, medianOf, money, runStartedMs, tileFace } from './board'
import type { Action } from './run-log'
import { sittingOf } from './run-name'
import { hoursMinutes, lineTimes } from './times'

/** How long a live stage's log can go unwritten before its stage reads as quiet. */
export const QUIET_MS = 5 * 60_000
// Past this many rounds the oldest fold into one row, and this many stay.
const ROUNDS_SHOWN = 5
const ROUNDS_KEPT = 3
// Under this many cells the steps have no room, so the card draws one bar.
const WIDE_CELLS = 60
// Up to this many parked questions that block nothing draw nothing; past it, one line counts them.
const IDLE_QUIET = 3
const CHAIN: readonly BuildStageKind[] = ['plan', 'build', 'check', 'review']

/** The build loop's folder: status.json names the architecture loop's, and the build loop's is beside it. */
export const buildLoopDir = (archloopLogDir: string): string => `${archloopLogDir.replace(/\/+$/, '').replace(/[^/]*$/, '')}shootsfilm-pageloop`

// ---------- the files ----------

function jsonList(text: string): Record<string, unknown>[] | null {
  try {
    const data: unknown = JSON.parse(text)
    return Array.isArray(data) ? data.filter(isObject) : null
  } catch {
    return null
  }
}

/** How many findings of a `findings-<slice>.json` are open, or null when it could not be read. */
export const openFindings = (text: string): number | null => jsonList(text)?.filter(f => f.state === 'open').length ?? null

/**
 * The questions of a `parked-<n>.json` that block, and the count of those that
 * block nothing, or null when it could not be read. A question blocks nothing
 * when its `item` is a string that is empty after a trim; a missing `item`, or
 * one that is not a string, blocks.
 */
export function parkedQuestions(text: string): { questions: string[]; idle: number } | null {
  const asked = jsonList(text)?.filter(p => typeof p.question === 'string' && p.question.trim() !== '')
  if (asked === undefined) return null
  const isIdle = (p: Record<string, unknown>): boolean => typeof p.item === 'string' && p.item.trim() === ''
  return { questions: asked.filter(p => !isIdle(p)).map(p => String(p.question).trim()), idle: asked.filter(isIdle).length }
}

/** The `parked-<n>.json` with the highest number, or null. */
export function newestParked(names: readonly string[]): string | null {
  const numbers = names.flatMap(n => /^parked-(\d+)\.json$/.exec(n)?.[1] ?? []).map(Number)
  return numbers.length === 0 ? null : `parked-${Math.max(...numbers)}.json`
}

/** Why a check is hung: its log's last line when that says a wait `stays open`, else null. */
export function hungLine(log: string): string | null {
  const last = log.split('\n').map(l => l.trim()).filter(l => l !== '').at(-1) ?? ''
  return last.includes('stays open') ? last.replace(/^probe: /, '') : null
}

/** The page's slices in build order, as register.tsx's script prints them, or null. A slice with no check of its own has no count. */
export function pageSlices(text: string): BuildSlice[] | null {
  const slices = (jsonList(text) ?? []).flatMap(s => (typeof s.name === 'string' ? [{ name: s.name, count: typeof s.count === 'number' && s.count > 0 ? s.count : null }] : []))
  return slices.length === 0 ? null : slices
}

/** The slices a launch named, from its process's command line, or null when that names none. */
export function launchSlices(command: string, page: readonly BuildSlice[]): string[] | null {
  const words = (/pageloop\.sh\s+(.*)/.exec(command)?.[1] ?? '').split(/\s+/)
  const named = words.filter(w => page.some(s => s.name === w))
  return named.length === 0 ? null : named
}

/** How far a check's tests are, from its log: `Running 8 tests`, then a line per test that ended. */
function testsOf(log: string): { done: number; of: number; failing: number; text: string } | null {
  const of = Number(/^Running (\d+) tests?/m.exec(log)?.[1] ?? 0)
  if (of === 0) return null
  const ended = [...log.matchAll(/^\s*([✓✘])\s+\d+ \[[^\]]+\] › \S+ › (.+?)(?: \([^()]*\))?\s*$/gm)]
  return { done: Math.min(of, ended.length), of, failing: ended.filter(m => m[1] === '✘').length, text: ended.at(-1)?.[2] ?? '' }
}

// ---------- the progress file ----------

type Line = { at: number; text: string }
type Check = { slice: string; notBuilt: number | null }
type RoundLine = { slice: string; n: number; closed: number; left: number; cost: number }

/** Each whole line with its time. The text after the last newline is a line still being written. */
function linesOf(progress: string, startedMs: number): Line[] {
  const whole = progress.slice(0, progress.lastIndexOf('\n') + 1)
  const times = lineTimes(whole)
  return whole.split('\n').flatMap((text, i) => (text === '' || text.startsWith('at: ') ? [] : [{ at: times[i] ?? startedMs, text }]))
}

/**
 * The failing rows a finished check counted. A row can hold several
 * differences, so a count that holds any is no count of rows.
 */
function checkOf(text: string): Check | null {
  const m = /^check: (\S+) exited \d+: (?:.*: )?(\d+) differences?, (\d+) not built$/.exec(text)
  return m === null ? null : { slice: m[1] ?? '', notBuilt: m[2] === '0' ? Number(m[3]) : null }
}

function roundOf(text: string): RoundLine | null {
  const m = /^round: (\S+) (\d+): (\d+) rows? closed, (\d+) rows? and \d+ findings? left \(\$(\d+(?:\.\d+)?)\)/.exec(text)
  return m === null ? null : { slice: m[1] ?? '', n: Number(m[2]), closed: Number(m[3]), left: Number(m[4]), cost: Number(m[5]) }
}

/** The slice a run works on: the newest to appear, since it checks an earlier one again but never goes back to it. */
function sliceOf(lines: readonly Line[]): string {
  const seen = new Set<string>()
  for (const { text } of lines) {
    const slice = /^check: (\S+) /.exec(text)?.[1] ?? roundOf(text)?.slice
    if (slice !== undefined && slice !== 'self') seen.add(slice)
  }
  return [...seen].at(-1) ?? ''
}

/** A run's first count of `slice`'s failing rows: its first check's, else what its first round closed and left. */
function firstCount(lines: readonly Line[], slice: string): number | null {
  const check = lines.map(l => checkOf(l.text)).find(c => c?.slice === slice)
  if (check != null && check.notBuilt !== null) return check.notBuilt
  const round = lines.map(l => roundOf(l.text)).find(r => r?.slice === slice)
  return round == null ? null : round.closed + round.left
}

/** A stage as a round ran it; `log` is the pattern its session or check log's name matches. */
type Span = { kind: BuildStageKind; startMs: number; endMs: number | null; log: RegExp | null }
type Segment = { spans: Span[]; brief: string | null }

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The stages among `lines`, one after another of one kind as one, and the brief they built. */
function segmentOf(lines: readonly Line[]): Segment {
  const spans: Span[] = []
  let brief: string | null = null
  const start = (kind: BuildStageKind, at: number, log: RegExp | null): void => {
    const last = spans.at(-1)
    if (last !== undefined && last.endMs === null) last.endMs = at
    if (last?.kind === kind) {
      last.endMs = null
      last.log = log
    } else spans.push({ kind, startMs: at, endMs: null, log })
  }
  for (const { at, text } of lines) {
    const started = /^(check|stage|autopilot): (\S+) started$/.exec(text)
    const held = /^waiting: (\S+\.md) is queued or running$/.exec(text)
    if (started !== null) {
      const [, verb, name = ''] = started
      const kind = /^(plan|review)-\d+$/.exec(name)?.[1] as 'plan' | 'review' | undefined
      if (verb === 'autopilot') {
        brief = name
        start('build', at, null)
      } else if (verb === 'stage' && kind !== undefined) start(kind, at, new RegExp(`^${escaped(name)}\\.log$`))
      else if (verb === 'check' && name !== 'self') start('check', at, new RegExp(`^check-${escaped(name)}-\\d+\\.log$`))
    } else if (held !== null) {
      brief = held[1] ?? null
      start('build', at, null)
    } else if ((/^(check|stage|autopilot): \S+ exited /.test(text) && !text.startsWith('check: self ')) || text.startsWith('waited: ')) {
      const last = spans.at(-1)
      if (last !== undefined) last.endMs = at
    }
  }
  return { spans, brief }
}

/** The lines of each round, its `round:` line last, then those after the last one. */
function roundsOf(lines: readonly Line[]): { done: { lines: Line[]; round: RoundLine }[]; rest: Line[] } {
  const done: { lines: Line[]; round: RoundLine }[] = []
  let rest: Line[] = []
  for (const line of lines) {
    rest.push(line)
    const round = roundOf(line.text)
    if (round === null) continue
    done.push({ lines: rest, round })
    rest = []
  }
  return { done, rest }
}

/** A round's own stages: from its plan, or its build when it took a brief already there. */
const chainOf = (spans: readonly Span[]): Span[] => {
  const from = spans.findIndex(s => s.kind === 'plan' || s.kind === 'build')
  return from === -1 ? [] : spans.slice(from)
}

const nameOf = (brief: string): { name: string; sitting: string } => {
  const { sitting, slug } = sittingOf(brief)
  return { name: slug === '' ? sitting : slug.replaceAll('-', ' '), sitting }
}

/** The step in flight, the check of the design check itself included, or null between steps. `name` starts its log's name. */
export type LiveStep = { kind: BuildStageKind; name: string }

function openStepOf(lines: readonly Line[]): LiveStep | null {
  let open: LiveStep | null = null
  for (const { text } of lines) {
    const m = /^(check|stage|autopilot): (\S+) (started$|exited )/.exec(text)
    const held = /^waiting: (\S+\.md) is queued or running$/.exec(text)
    if (held !== null) open = { kind: 'build', name: held[1] ?? '' }
    else if (m !== null) {
      const name = m[2] ?? ''
      const kind = m[1] === 'check' ? 'check' : m[1] === 'autopilot' ? 'build' : name.startsWith('review-') ? 'review' : 'plan'
      open = m[3] === 'started' ? { kind, name } : null
    } else if (/^(waiting|waited|round|finished): /.test(text)) open = null
  }
  return open
}

/** `openStepOf` a progress file, for the reader to pick the step's log. */
export const liveStepOf = (progress: string): LiveStep | null => openStepOf(linesOf(progress, 0))

/** What a live loop does this second, or null while a sitting builds, whose own card shows it. */
function nowOf(lines: readonly Line[], input: BuildLoopInput, logAt: number | null): BuildNow | null {
  const said = (label: string, text: string): BuildNow => ({ label, done: null, of: null, failing: 0, text, sinceMs: null })
  const open = openStepOf(lines)
  const last = lines.at(-1)?.text
  if (open?.kind === 'build') return null
  if (open?.kind === 'check') {
    const label = open.name === 'self' ? 'testing the check itself' : 'testing'
    const tests = testsOf(input.checkLog ?? '')
    return tests === null ? said(label, 'starting up') : { label, ...tests, text: tests.text === '' ? 'starting up' : tests.text, sinceMs: logAt }
  }
  if (open !== null) {
    const label = open.kind === 'plan' ? 'planning' : 'reviewing'
    return input.tool === null || input.tool.text === '' ? said(label, 'no action logged yet') : { ...said(label, input.tool.text), sinceMs: input.tool.sinceMs }
  }
  if (last === undefined) return said('starting', 'getting its worktree ready')
  if (last.startsWith('waiting: ')) return said('waiting', last.slice('waiting: '.length))
  const ended = /^(check|stage|autopilot): (\S+) exited /.exec(last)
  const step = last.startsWith('waited: ') ? 'build' : ended === null ? 'round' : ended[1] === 'autopilot' ? 'build' : ended[1] === 'check' ? 'check' : (ended[2] ?? '').replace(/-\d+$/, '')
  return said('between steps', `${step} done, getting the next step ready`)
}

/** What register.tsx read for one run folder. A part it could not read is null. */
export type BuildLoopInput = {
  /** The run folder's name. */
  name: string
  progress: string
  /** The progress of each run folder before this one, oldest first. */
  earlier: readonly string[]
  /** Whether the lock names a live process and this is the newest run. */
  isLive: boolean
  now: number
  /** Every slice of the page, in build order. */
  page: readonly BuildSlice[] | null
  /** The slices this launch was given. */
  launch: readonly string[] | null
  /** The lines of the live check's log that `testsOf` reads. */
  checkLog: string | null
  /** The live plan's or review's newest tool call. */
  tool: Action | null
  findings: number | null
  /** The parked questions that block. */
  questions: readonly string[] | null
  /** How many parked questions block nothing. */
  idle: number | null
  /** The run folder's files' mtimes by name. */
  logs: Readonly<Record<string, number>>
  /** `hungLine` of the newest check log. */
  hung: string | null
}

/** The slice a run folder's progress works on, which names its findings file. */
export const buildSliceOf = (progress: string): string => sliceOf(linesOf(progress, 0))

/** The loop as its card draws it, or null for a run that closed no round and is not live, such as a dry run. */
export function buildLoopOf(input: BuildLoopInput): BuildLoop | null {
  const { now, isLive } = input
  const startedMs = runStartedMs(input.name) ?? now
  const lines = linesOf(input.progress, startedMs)
  const { done, rest } = roundsOf(lines)
  if (done.length === 0 && !isLive) return null

  const slice = sliceOf(lines)
  const before = input.earlier.map(p => linesOf(p, 0))
  const finish = lines.findLast(l => l.text.startsWith('finished: '))
  const isStop = finish?.text.startsWith('finished: stopped: ') ?? false
  const state = finish !== undefined ? (isStop ? 'stopped' : 'finished') : isLive ? 'running' : 'gone'

  const rounds: BuildRound[] = []
  let left: number | null = lines.map(l => checkOf(l.text)).find(c => c?.slice === slice)?.notBuilt ?? null
  let sinceMs = startedMs
  for (const { lines: own, round } of done) {
    const endMs = own.at(-1)?.at ?? sinceMs
    if (round.slice === slice) {
      const { brief } = segmentOf(own)
      rounds.push({ n: round.n, name: brief === null ? 'no build' : nameOf(brief).name, closed: round.closed, left: round.left, ms: endMs - sinceMs, cost: round.cost })
      // The round's line leaves out the parked rows, which fail still, so the last check after its plan counts first.
      const from = own.findIndex(l => /^(stage: plan-|autopilot: |waiting: )/.test(l.text))
      left = own.slice(from === -1 ? own.length : from).map(l => checkOf(l.text)).findLast(c => c?.slice === slice)?.notBuilt ?? round.left
    }
    sinceMs = endMs
  }
  const first = [...before, lines].map(ls => firstCount(ls, slice)).find(n => n !== null && n > 0) ?? null
  const total = first === null ? null : Math.max(first, left ?? 0)

  // The earlier rounds' times of each stage, and the stages of the round in flight.
  const earlier = [...before, lines].flatMap(ls => roundsOf(ls).done.flatMap(r => chainOf(segmentOf(r.lines).spans)))
  const guess = (kind: BuildStageKind): number | null => {
    const times = earlier.flatMap(s => (s.kind === kind && s.endMs !== null ? [s.endMs - s.startMs] : []))
    // A row not built fails at once, so a check slows as rows pass, and the newest one says most.
    return kind === 'check' ? (times.at(-1) ?? null) : medianOf(times)
  }
  const { spans, brief } = segmentOf(rest)
  const chain = chainOf(spans)
  const reached = Math.max(-1, ...chain.map(s => CHAIN.indexOf(s.kind)))
  // A check after a round looks at earlier slices again, and the loop can end on it, so nothing is to come.
  const isRecheck = chain.length === 0 && rounds.length > 0
  const isOver = state === 'finished'
  const open = spans.at(-1)
  const live = open !== undefined && open.endMs === null && state === 'running' ? open : null
  const n = (done.at(-1)?.round.n ?? 0) + 1
  const logAt = live?.log == null ? null : Object.entries(input.logs).reduce<number | null>((m, [name, ms]) => (live.log?.test(name) === true ? Math.max(m ?? 0, ms) : m), null)
  const doing = state === 'running' ? nowOf(lines, input, logAt) : null
  // A live check is measured by its own pace.
  const liveGuess = (s: Span): number | null =>
    s.kind !== 'check' ? guess(s.kind) : doing?.of == null || !doing.done ? null : ((now - s.startMs) / doing.done) * doing.of
  const stages: BuildStage[] =
    isOver || spans.length === 0
      ? []
      : [
          ...spans.map((s): BuildStage => ({ kind: s.kind, state: s === live ? 'live' : 'done', ms: s.endMs === null ? null : s.endMs - s.startMs, guessMs: s === live ? liveGuess(s) : guess(s.kind) })),
          ...(isRecheck ? [] : CHAIN.slice(reached + 1)).map((kind): BuildStage => ({ kind, state: 'todo', ms: null, guessMs: guess(kind) })),
        ]
  const built = brief === null ? null : nameOf(brief)
  const doneCost = loopCostOf(done.flatMap(r => r.lines).map(l => l.text).join('\n'))
  const cost = loopCostOf(lines.map(l => l.text).join('\n'))

  const last = lines.at(-1)
  return {
    slice,
    state,
    reason: finish === undefined ? '' : finish.text.replace(/^finished: (?:stopped: |ended: )?/, '').replace(/ \(\$[\d.]+, \d+ min\)$/, ''),
    startedMs,
    endedMs: finish?.at ?? (isLive ? null : (last?.at ?? startedMs)),
    total,
    left,
    rounds,
    live:
      isOver || spans.length === 0
        ? null
        : {
            n,
            name: built?.name ?? (chain.length > 0 ? 'planning' : open?.kind === 'review' ? 'reviewing' : 'checking'),
            sitting: built?.sitting ?? null,
            startedMs: sinceMs,
            cost: Math.max(0, cost - doneCost),
          },
    stages,
    stageSinceMs: live?.startMs ?? null,
    cost,
    now: doing,
    page: input.page === null || !input.page.some(s => s.name === slice) ? null : [...input.page],
    launch: input.launch === null ? null : [...input.launch],
    findings: input.findings,
    questions: input.questions === null ? null : [...input.questions],
    idle: input.idle,
    quietSinceMs: logAt !== null && now - logAt >= QUIET_MS ? logAt : null,
    hung: live?.kind === 'check' ? input.hung : null,
    lastLogged: last === undefined ? null : { ms: last.at, text: last.text },
  }
}

// ---------- the card ----------

/** What a span of a row means; register.tsx gives each its colour. `inside` is a name on its own step. */
export type LoopTone = 'text' | 'sub' | 'dim' | 'faint' | 'line' | 'mark' | 'closed' | 'inside' | 'live' | 'late' | 'warn' | 'stop' | 'yours' | 'between' | 'bandHung'
export type LoopSpan = { text: string; tone: LoopTone; bold?: boolean }
/** One line of the card: `right` ends at the card's edge. */
export type LoopRow = { left: LoopSpan[]; right?: LoopSpan[] }

const span = (text: string, tone: LoopTone, bold = false): LoopSpan => (bold ? { text, tone, bold } : { text, tone })
const gap = (cells: number): LoopSpan => span(' '.repeat(Math.max(0, cells)), 'dim')
const lengthOf = (spans: readonly LoopSpan[]): number => spans.reduce((n, s) => n + s.text.length, 0)
const BLANK: LoopRow = { left: [] }
const minutesOf = (ms: number): string => hoursMinutes(Math.max(0, Math.floor(ms / 60_000)))
const guessOf = (ms: number): string => `~${hoursMinutes(Math.max(1, Math.round(ms / 60_000)))}`

/** `text` in lines of at most `width` cells, a word longer than a line cut across lines. */
export function wrapWords(text: string, width: number): string[] {
  const room = Math.max(1, width)
  const out: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(w => w !== '')) {
    let rest = word
    if (line !== '' && line.length + 1 + rest.length <= room) {
      line += ` ${rest}`
      continue
    }
    if (line !== '') out.push(line)
    while (rest.length > room) {
      out.push(rest.slice(0, room))
      rest = rest.slice(room)
    }
    line = rest
  }
  if (line !== '') out.push(line)
  return out
}

/**
 * Where a step's name goes on a track `width` cells wide whose step fills
 * cells `lo` to `hi`: after it, else before it, else on it, else cut to the
 * wider side.
 */
export function placeName(name: string, lo: number, hi: number, width: number): { side: 'after' | 'before' | 'inside'; name: string } {
  const [after, before] = [width - hi - 1, lo - 1]
  if (after >= name.length) return { side: 'after', name }
  if (before >= name.length) return { side: 'before', name }
  if (hi - lo >= name.length + 2) return { side: 'inside', name }
  const room = Math.max(0, after, before)
  return { side: after >= before ? 'after' : 'before', name: room === 0 ? '' : clipLabel(name, room).trimEnd() }
}

/** A step on a track of `width` cells, two dots to a cell, from dot `from` up to dot `to`, with its name. */
function stepCells(name: string, from: number, to: number, width: number): LoopSpan[] {
  const [lo, hi] = [Math.floor(from / 2), Math.ceil(to / 2)]
  const dots = Array.from({ length: Math.max(0, hi - lo) }, (_, i) => {
    const [isLeft, isRight] = [(lo + i) * 2 >= from, (lo + i) * 2 + 1 < to]
    return isLeft && isRight ? '⣿' : isLeft ? '⡇' : '⢸'
  }).join('')
  const placed = placeName(name, lo, Math.max(lo, hi), width)
  const label = placed.name
  if (placed.side === 'inside') {
    return [gap(lo), span(` ${label} `, 'inside'), span(dots.slice(label.length + 2), 'closed'), gap(width - hi)]
  }
  if (placed.side === 'before') {
    return [gap(lo - 1 - label.length), span(label, 'sub'), gap(1), span(dots, 'closed'), gap(width - Math.max(lo, hi))]
  }
  return [gap(lo), span(dots, 'closed'), gap(1), span(label, 'sub'), gap(width - Math.max(lo, hi) - 1 - label.length)]
}

type Figures = { closed: string; left: string; time: string; cost: string }
const closedText = (n: number): string => (n === 0 ? '·' : String(n))

/** Cells for each slice on a bar of `width` cells: by its count, one at least. */
export function barCells(counts: readonly (number | null)[], width: number): number[] {
  const sum = counts.reduce<number>((n, c) => n + (c ?? 0), 0)
  const spare = Math.max(0, width - counts.length)
  const exact = counts.map(c => (sum === 0 ? spare / counts.length : (spare * (c ?? 0)) / sum))
  const cells = exact.map(x => 1 + Math.floor(x))
  const short = Math.max(0, spare - exact.reduce((n, x) => n + Math.floor(x), 0))
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((p, q) => q[0] - p[0])
  for (const [, i] of order.slice(0, short)) cells[i] = (cells[i] ?? 0) + 1
  return cells
}

/** `items` after a label, wrapped between items, each later line under the first item. */
function listRows(label: string, items: readonly string[], width: number): LoopRow[] {
  const lines: string[] = []
  for (const item of items) {
    const last = lines.at(-1)
    if (last !== undefined && label.length + 2 + last.length + 3 + item.length <= width) lines[lines.length - 1] = `${last} · ${item}`
    else lines.push(item)
  }
  return lines.map((line, i) => ({ left: [span((i === 0 ? label : '').padEnd(label.length + 2), 'dim'), span(line, 'faint')] }))
}

/** The whole page: which slice of how many, every slice on one bar, and the slices to come. */
function pageRows(loop: BuildLoop, width: number): LoopRow[] {
  const page = loop.page ?? []
  const at = page.findIndex(s => s.name === loop.slice)
  if (at === -1) return []
  // A slice's own check counts it once it has run.
  const counts = page.map((s, i) => (i === at && s.count !== null ? (loop.total ?? s.count) : s.count))
  const add = (xs: readonly (number | null)[]): number => xs.reduce<number>((n, c) => n + (c ?? 0), 0)
  const own = counts[at] ?? null
  const passed = loop.total === null || loop.left === null ? 0 : loop.total - loop.left
  const [sum, done] = [add(counts), add(counts.slice(0, at)) + (own === null ? 0 : passed)]
  const cells = barCells(counts, width - (page.length - 1))
  const bar = cells.flatMap((size, i): LoopSpan[] => {
    const space = i === 0 ? [] : [gap(1)]
    if (i !== at) return [...space, i < at ? span('⣿'.repeat(size), 'closed') : span('⣀'.repeat(size), 'line')]
    const part = loop.total === null || loop.total === 0 ? 0 : passed / loop.total
    const dots = part === 0 ? 0 : part === 1 ? size * 2 : Math.max(1, Math.min(size * 2 - 1, Math.round(part * size * 2)))
    const full = `${'⣿'.repeat(Math.floor(dots / 2))}${dots % 2 === 1 ? '⡇' : ''}`
    return [...space, span(full, 'closed'), span('⣀'.repeat(size - full.length), loop.state === 'running' ? 'live' : 'line')]
  })
  const ahead = page.slice(at + 1)
  const words = (xs: readonly BuildSlice[]): string[] => xs.map(s => (s.count === null ? s.name : `${s.name} ${s.count}`))
  const isNow = (s: BuildSlice): boolean => loop.launch === null || loop.launch.includes(s.name)
  const left = [span(`slice ${at + 1}`, 'text', true), span(` of ${page.length}`, 'sub')]
  return [
    sum === 0 ? { left } : { left, right: [span(String(done), 'closed', true), span(` of ${sum} checks`, 'sub'), span(' · ', 'dim'), span(`${done === sum ? 100 : Math.min(99, Math.round((done / sum) * 100))}%`, 'text')] },
    { left: bar },
    ...listRows('ahead', words(ahead.filter(isNow)), width),
    ...listRows('after this launch', words(ahead.filter(s => !isNow(s))), width),
  ]
}

/** A hung check's band, three rows on yellow, the one state of a live loop that needs Todd; every other draws none. */
function bandRows(loop: BuildLoop, width: number): LoopRow[] {
  if (loop.hung === null) return []
  const round = loop.live === null ? '' : `round ${loop.live.n}`
  const row = (text: string, isBold = false): LoopRow => ({ left: [span(clipLabel(text, width), 'bandHung', isBold)] })
  return [BLANK, row(''), row(`  ${['CHECK HUNG', round].filter(w => w !== '').join('  ')}`, true), row('')]
}

/** What waits on Todd: each question that blocks, whole, then, past IDLE_QUIET, one line for those that block nothing. */
function questionRows(loop: BuildLoop, width: number): LoopRow[] {
  const rows = (loop.questions ?? []).flatMap(q => wrapWords(q, width - 2).map((line, i): LoopRow => ({ left: [span(`${i === 0 ? '◇' : ' '} ${line}`, 'yours')] })))
  const idle = loop.idle ?? 0
  if (idle > IDLE_QUIET) rows.push({ left: [span(`◇ ${idle} more block nothing  `, 'warn'), span('dispatch.sh mine lists them', 'dim')] })
  return rows
}

/** What the loop does this second, under its band: big numerals, a check's tests on a tall bar, and the newest action. */
function nowRows(loop: BuildLoop, now: number, width: number): LoopRow[] {
  const doing = loop.now
  if (doing === null || loop.hung !== null) return []
  const sinceMs = loop.stageSinceMs ?? loop.lastLogged?.ms ?? loop.startedMs
  const elapsedMs = Math.max(0, now - sinceMs)
  const timer = countUp(doing.sinceMs, now)
  const minutes = (ms: number): string => String(Math.round(ms / 60_000))
  const tiles: { value: string; label: string; tone: LoopTone }[] = []
  const bar: LoopRow[] = []
  if (doing.of !== null && doing.done !== null) {
    const { done, of } = doing
    tiles.push({ value: String(done), label: `of ${of} tests`, tone: 'between' }, { value: String(doing.failing), label: 'failing', tone: doing.failing === 0 ? 'line' : 'warn' })
    if (done > 0 && done < of) tiles.push({ value: minutes(Math.max(60_000, (elapsedMs / done) * (of - done))), label: '~min left', tone: 'sub' })
    const full = Math.round((done / of) * width)
    const row: LoopRow = { left: [span('⣿'.repeat(full), 'between'), span('⣀'.repeat(width - full), 'line')] }
    bar.push({ left: [span('⣿'.repeat(full), 'between'), gap(width - full)] }, row)
  } else tiles.push({ value: String(Math.floor(elapsedMs / 60_000)), label: 'minutes', tone: 'between' })
  const faces = tiles.map(t => ({ ...tileFace(t.value, t.label), tone: t.tone }))
  const across = (of: (f: (typeof faces)[number]) => LoopSpan): LoopRow => ({ left: faces.flatMap((f, i) => [...(i === 0 ? [] : [gap(4)]), of(f)]) })
  return [
    BLANK,
    across(f => span(f.top, f.tone)),
    across(f => span(f.bottom, f.tone)),
    across(f => span(f.label, 'faint')),
    ...(bar.length === 0 ? [] : [BLANK, ...bar]),
    { left: [span(clipLabel(doing.text, width - (timer === '' ? 0 : timer.length + 2)).trimEnd(), 'sub'), ...(timer === '' ? [] : [gap(2), span(timer, 'between')])] },
  ]
}

/**
 * The card's header: its mark, the slice, then `summary` while the card is
 * folded, at the left; at the right the loop's own clock and its cost, after
 * how it ended. The left gives way from its tail, so the clock and the cost
 * always show.
 */
function headRow(loop: BuildLoop, now: number, width: number, isWide: boolean, summary: string | null): LoopRow {
  const isDown = loop.state === 'stopped' || loop.state === 'gone'
  const mark = loop.hung !== null ? span('⚠', 'warn') : isDown ? span('✗', 'stop') : loop.state === 'finished' ? span('●', 'closed') : span('◐', 'mark')
  const dot = span(' · ', 'dim')
  const total = span(minutesOf((loop.endedMs ?? now) - loop.startedMs), 'text')
  const cost = span(money(loop.cost), 'text')
  const right: LoopSpan[] = []
  if (loop.state !== 'running') {
    const ago = `${minutesOf(now - (loop.endedMs ?? now))} ago`
    right.push(loop.state === 'finished' ? span(isWide ? `finished ${ago}` : 'finished', 'closed') : span(loop.state === 'gone' ? 'gone' : isWide ? `stopped ${ago}` : 'stopped', 'stop'), dot)
  }
  right.push(total, dot, cost)
  const title = [mark, span(' ', 'dim'), span('build loop', 'text', true)]
  // The whole page's rows name the slice themselves.
  const name = [loop.page === null ? loop.slice : '', summary ?? ''].filter(p => p !== '').join(' · ')
  const room = width - lengthOf(title) - lengthOf(right) - 2
  const sub = name === '' || room < 3 ? '' : ` ${clipLabel(name, Math.min(name.length, room - 1)).trimEnd()}`
  return { left: [...title, span(sub, 'sub')].filter(s => s.text !== ''), right }
}

/** `30 of 40 checks`, or `40 checks` while the count passed is unknown. */
const countSpans = (loop: BuildLoop): LoopSpan[] =>
  loop.total === null
    ? []
    : loop.left === null
      ? [span(`${loop.total} checks`, 'sub')]
      : [span(String(loop.total - loop.left), 'closed', true), span(` of ${loop.total} checks`, 'sub')]

function openSpans(loop: BuildLoop): LoopSpan[] {
  const parts: LoopSpan[] = []
  if (loop.findings !== null) parts.push(span(`${loop.findings} ${loop.findings === 1 ? 'finding' : 'findings'} open`, 'sub'))
  if (loop.questions !== null) {
    if (parts.length > 0) parts.push(span(' · ', 'dim'))
    const n = loop.questions.length
    parts.push(n === 0 ? span('nothing waits on you', 'dim') : span(`${n} ${n === 1 ? 'waits' : 'wait'} on you`, 'yours', true))
  }
  return parts
}

/** A stage on the joint row: done with its time, live, or to come with a guess. */
function stageSpans(loop: BuildLoop, s: BuildStage, now: number, hasTimes: boolean, hasGuess: boolean): LoopSpan[] {
  if (s.state === 'done') return [span('●', 'closed'), span(` ${s.kind}${hasTimes && s.ms !== null ? ` ${minutesOf(s.ms)}` : ''}`, 'faint')]
  if (s.state === 'todo') return [span('○', 'dim'), span(` ${s.kind}`, 'faint'), ...(hasGuess && s.guessMs !== null ? [span(` ${guessOf(s.guessMs)}`, 'dim')] : [])]
  // The live step carries the stage's clock, red past its guess.
  const sinceMs = loop.stageSinceMs
  const clock = sinceMs === null ? [] : [span(` ${minutesOf(now - sinceMs)}`, loop.hung !== null ? 'warn' : s.guessMs !== null && now - sinceMs > s.guessMs ? 'late' : 'live')]
  if (loop.hung !== null) return [span('⚠', 'warn'), span(' check hung', 'warn', true), ...clock]
  return [
    span('●', 'live'),
    span(` ${s.kind}`, 'live', true),
    ...(s.kind === 'build' && loop.live?.sitting != null ? [span(` ${loop.live.sitting}`, 'live')] : []),
    ...clock,
    ...(loop.quietSinceMs === null ? [] : [span(` quiet ${minutesOf(now - loop.quietSinceMs)}`, 'warn')]),
  ]
}

/** The stages under the round in flight, at the loosest spacing that fits. A narrower try drops the guesses but the next one, then the done steps' times, then the last guess, never the live step's clock. */
function stageRow(loop: BuildLoop, now: number, width: number, isWide: boolean): LoopRow {
  const joint = span(`${isWide ? '   ' : '  '}${loop.hung === null ? '└─' : '├─'}`, 'line')
  const nextTodo = loop.stages.findIndex(s => s.state === 'todo')
  const row = (cells: number, hasTimes: boolean, guesses: 'every' | 'next' | 'none'): LoopSpan[] => [
    joint,
    ...loop.stages.flatMap((s, i) => [...(i === 0 ? [] : [gap(cells)]), ...stageSpans(loop, s, now, hasTimes, guesses === 'every' || (guesses === 'next' && i === nextTodo))]),
  ]
  const tries = [...(isWide ? [row(3, true, 'every'), row(2, true, 'every')] : []), row(1, true, 'every'), row(1, true, 'next'), row(1, false, 'next'), row(1, false, 'none')]
  return { left: tries.find(t => lengthOf(t) <= width) ?? row(1, false, 'none') }
}

/** Why the loop stands where it does, under the rounds, wrapped in the card. */
function reasonRows(text: string, tone: LoopTone, width: number): LoopRow[] {
  return wrapWords(text, width - 6).map((line, i) => ({ left: [i === 0 ? span('   └─ ', 'line') : gap(6), span(line, tone)] }))
}

/**
 * The card's lines in `width` cells, its header first: the count, what is
 * open, a step per round, and the stages of the round in flight. With a
 * `summary` the card is folded: the header carries the summary, and only a
 * hung check's band and what waits on Todd follow it.
 */
export function buildLoopRows(loop: BuildLoop, now: number, width: number, summary: string | null = null): LoopRow[] {
  const isWide = width >= WIDE_CELLS
  if (summary !== null) {
    const asked = questionRows(loop, width)
    return [headRow(loop, now, width, isWide, summary), ...bandRows(loop, width), ...(asked.length === 0 ? [] : [BLANK, ...asked])]
  }
  const rows: LoopRow[] = [headRow(loop, now, width, isWide, null), ...bandRows(loop, width), ...nowRows(loop, now, width)]
  const count = [...(loop.page === null ? [] : [span(`${loop.slice}  `, 'text')]), ...countSpans(loop)]
  const whole = pageRows(loop, width)
  if (whole.length > 0) rows.push(BLANK, ...whole)
  const open = openSpans(loop)
  const { total, left } = loop

  if (count.length > 0 || open.length > 0) rows.push(BLANK)
  if (isWide) {
    if (count.length > 0 || open.length > 0) rows.push(open.length === 0 ? { left: count } : { left: count, right: open })
  } else {
    if (count.length > 0) rows.push({ left: count })
    if (total !== null && left !== null && total > 0) {
      const full = Math.round(((total - left) / total) * width)
      rows.push({ left: [span('⣿'.repeat(full), 'closed'), span('⣀'.repeat(width - full), 'line')] })
    }
    if (open.length > 0) rows.push({ left: open })
  }
  rows.push(...questionRows(loop, width))

  const sizes = isWide ? { closed: 7, left: 6, time: 7, cost: 6 } : { closed: 7, left: 5, time: 7, cost: 6 }
  const track = Math.max(4, width - 4 - sizes.closed - sizes.left - sizes.time - sizes.cost)
  const figures = (f: Figures): LoopSpan[] => [
    span(f.closed.padStart(sizes.closed), /^\d/.test(f.closed) ? 'closed' : 'dim'),
    span(f.left.padStart(sizes.left), 'text'),
    span(f.time.padStart(sizes.time), 'faint'),
    span(f.cost.padStart(sizes.cost), 'text'),
  ]
  // Where a round that left `n` rows ends, in dots; a step with a closed row draws one dot at least.
  const dotAt = (n: number): number => (total === null || total === 0 ? 0 : Math.max(0, Math.min(track * 2, Math.round(((total - n) / total) * track * 2))))
  let reached = 0
  const step = (label: string, name: string, closed: number, leaves: number, time: string, cost: string): void => {
    const from = Math.min(reached, track * 2 - 1)
    const to = total === null || closed === 0 ? from : Math.max(from + 1, dotAt(leaves))
    reached = to
    const cells = isWide ? stepCells(name, from, to, track) : [span(clipLabel(name, track), 'sub')]
    rows.push({ left: [span(` ${label.padStart(2)} `, 'faint'), ...cells, ...figures({ closed: closedText(closed), left: String(leaves), time, cost })] })
  }

  const firstRound = loop.rounds[0]
  const opened = firstRound === undefined ? left : firstRound.closed + firstRound.left
  const before = total === null || opened === null ? 0 : Math.max(0, total - opened)
  if (loop.rounds.length > 0 || loop.live !== null || before > 0) {
    rows.push(BLANK, { left: [span(`${(isWide ? '   round' : '   round').padEnd(4 + track)}${'closed'.padStart(sizes.closed)}${'left'.padStart(sizes.left)}${'time'.padStart(sizes.time)}${'cost'.padStart(sizes.cost)}`, 'dim')] })
  }
  if (before > 0 && opened !== null) step('', 'earlier launches', before, opened, '', '')
  const folded = loop.rounds.length > ROUNDS_SHOWN ? loop.rounds.slice(0, -ROUNDS_KEPT) : []
  const sum = (of: (r: BuildRound) => number): number => folded.reduce((n, r) => n + of(r), 0)
  const lastFolded = folded.at(-1)
  if (lastFolded !== undefined) {
    step('', `rounds ${folded[0]?.n ?? 1}–${lastFolded.n}`, sum(r => r.closed), lastFolded.left, minutesOf(sum(r => r.ms)), dollars(sum(r => r.cost)))
  }
  for (const r of loop.rounds.slice(folded.length)) step(String(r.n), r.name, r.closed, r.left, minutesOf(r.ms), dollars(r.cost))

  if (loop.live !== null) {
    const { n, name, startedMs, cost } = loop.live
    const tone: LoopTone = loop.hung !== null ? 'warn' : loop.state === 'running' ? 'live' : 'stop'
    const marker = loop.hung !== null ? '⚠' : loop.state === 'running' ? '▸' : '✗'
    const lo = Math.min(track, Math.ceil(reached / 2))
    const placed = placeName(name, lo, track, track)
    const cells = !isWide
      ? [span(clipLabel(name, track), tone)]
      : placed.side === 'before' && placed.name === name
        ? [gap(lo - 1 - name.length), span(name, tone), gap(1), span('⣀'.repeat(track - lo), 'line')]
        : [gap(lo), span(clipLabel(name, Math.max(0, track - lo - 1)).trimEnd(), tone)]
    const used = lengthOf(cells)
    rows.push({
      left: [
        span(`${marker}${String(n).padStart(2)} `, tone),
        ...cells,
        ...(used < track ? [gap(1), span('⣀'.repeat(track - used - 1), 'line')] : []),
        ...figures({ closed: '·', left: left === null ? '' : String(left), time: minutesOf((loop.endedMs ?? now) - startedMs), cost: dollars(cost) }),
      ],
    })
  }

  if (loop.state === 'running') {
    if (loop.stages.length > 0) rows.push(stageRow(loop, now, width, isWide))
    if (loop.hung !== null) rows.push(...reasonRows(loop.hung, 'warn', width))
  } else if (loop.state === 'gone') {
    rows.push(...reasonRows('loop gone, no finished line', 'text', width))
    if (loop.lastLogged !== null) {
      rows.push(...wrapWords(`last logged ${minutesOf(now - loop.lastLogged.ms)} ago: ${loop.lastLogged.text}`, width - 6).map(line => ({ left: [gap(6), span(line, 'faint')] })))
    }
  } else rows.push(...reasonRows(loop.reason, 'text', width))
  return rows
}
