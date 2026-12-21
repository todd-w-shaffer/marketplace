// The build loop: what the loop's folder says, and the rows its card draws.
// The contract is the header of scripts/pageloop.sh in the shootsfilm repo.
// Everything here is pure; register.tsx reads the files and paints the rows.
import type { BuildExplained, BuildLoop, BuildNow, BuildRound, BuildSlice, BuildStage, BuildStageKind, FindingCounts, ReviewCount } from '../types'
import { clipLabel, countUp, dollars, isObject, jsonObject, loopCostOf, medianOf, money, runStartedMs, tileFace } from './board'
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

/** How many findings of a `findings-<slice>.json` are open and how many fixed, or null when it could not be read. */
export function findingCounts(text: string): FindingCounts | null {
  const list = jsonList(text)
  return list === null ? null : { open: list.filter(f => f.state === 'open').length, fixed: list.filter(f => f.state === 'fixed').length }
}

/**
 * What a `review-<n>.json` did, given the `findings-<n>.json` the loop handed
 * it: the findings it found with a frame, row or sentence behind them, as the
 * loop keeps them, and the earlier ones it fixed that were open when given.
 * Null when either could not be read or the review breaks its shape.
 */
export function reviewCount(reviewText: string, givenText: string): ReviewCount | null {
  let said: unknown
  try {
    said = JSON.parse(reviewText)
  } catch {
    return null
  }
  const given = jsonList(givenText)
  if (!isObject(said) || !Array.isArray(said.found) || !Array.isArray(said.earlier) || given === null) return null
  const wasOpen = new Set(given.filter(f => f.state === 'open').map(f => f.id))
  return {
    found: said.found.filter(f => isObject(f) && typeof f.where === 'string' && f.where.trim() !== '').length,
    fixed: said.earlier.filter(f => isObject(f) && f.state === 'fixed' && wasOpen.has(f.id)).length,
  }
}

/** What a `parked-<n>.json` asks: the questions that block, how many block nothing, and those already answered, which are in neither. */
export type Parked = { questions: string[]; idle: number; answered: string[] }

/**
 * The questions of a `parked-<n>.json`, or null when it could not be read. A
 * question blocks nothing when its `item` is a string that is empty after a
 * trim; a missing `item`, or one that is not a string, blocks. A question is
 * answered when its entry says so, or when `answersText`, the log folder's
 * `answered.json`, holds the same `slice` and `question`. That list can be
 * newer than the parked file. One that does not parse answers nothing.
 */
export function parkedQuestions(text: string, answersText = ''): Parked | null {
  const asked = jsonList(text)?.filter(p => typeof p.question === 'string' && p.question.trim() !== '')
  if (asked === undefined) return null
  const answers = jsonList(answersText) ?? []
  const isAnswered = (p: Record<string, unknown>): boolean =>
    p.answered === true || (typeof p.slice === 'string' && answers.some(a => a.slice === p.slice && a.question === p.question))
  const isIdle = (p: Record<string, unknown>): boolean => typeof p.item === 'string' && p.item.trim() === ''
  const words = (of: readonly Record<string, unknown>[]): string[] => of.map(p => String(p.question).trim())
  const open = asked.filter(p => !isAnswered(p))
  return { questions: words(open.filter(p => !isIdle(p))), idle: open.filter(isIdle).length, answered: words(asked.filter(isAnswered)) }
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

/** A name in camel case as words: `toBeVisible` reads `to be visible`, `waitForURL` reads `wait for URL`. */
const camelWords = (name: string): string =>
  name
    .split(/(?=[A-Z][a-z])|(?<=[a-z])(?=[A-Z])/)
    .map(w => (/^[A-Z][a-z]/.test(w) ? w.toLowerCase() : w))
    .join(' ')

/** What a wait looks at: a locator's own selector, the page, or a callback. */
const subjectOf = (said: string): string => /^locator\('(.*)'\)$/.exec(said)?.[1] ?? (said === 'page' ? 'the page' : said === 'callback' ? 'a check' : said)

/** What the probe's name for a wait is waiting on, after `waiting`, or null for a name of another form. */
function waitWords(name: string): string | null {
  const matcher = /^expect(\.poll)?\((.+)\)(\.not)?\.(to\w+)$/.exec(name)
  if (matcher !== null) {
    const [, poll, said = '', not, called = ''] = matcher
    return `for ${poll === undefined ? subjectOf(said) : 'a poll'} ${camelWords(called).replace(/^to /, not === undefined ? 'to ' : 'not to ')}`
  }
  const page = /^(?:page|frame)\.wait(For\w+)\((.*)\)$/.exec(name)
  if (page !== null) return [camelWords(page[1] ?? ''), page[2] ?? ''].filter(w => w !== '').join(' ')
  const element = /^(.+)\.(\w+)$/.exec(name)
  if (element === null || !/^(locator|getBy)/.test(element[1] ?? '')) return null
  const [, said = '', called = ''] = element
  return called === 'waitFor' ? `for ${subjectOf(said)} to show` : `to ${camelWords(called)} ${subjectOf(said)}`
}

/** Why the probe says a wait stays open, shorter: the timers that hold a quiet page count as one, and any other reason reads as it is. */
function whyWords(why: string): string {
  const held = /^the page is quiet but for (.+)$/.exec(why)?.[1]
  if (held === undefined) return why
  const isTimer = (item: string): boolean => /^an? (setTimeout|setInterval|requestAnimationFrame)\b/.test(item)
  const items = held.split(/ and (?=an? )/)
  const timers = items.filter(isTimer).length
  const parts = [...(timers === 0 ? [] : [timers === 1 ? 'a timer' : `${timers} timers`]), ...items.filter(i => !isTimer(i))]
  return `${parts.join(' and ')} ${parts.length === 1 && timers <= 1 ? 'holds' : 'hold'} the page`
}

/**
 * A hung line in plain words: what the check waits on, then why it stays
 * open, `waiting for #lamp to be visible · 4 timers hold the page`. A line in
 * another form reads as it is.
 */
export function hungWords(line: string): string {
  const m = /^(.+?) stays open: (.+)$/.exec(line)
  const wait = m === null ? null : waitWords(m[1] ?? '')
  return m === null || wait === null ? line : `waiting ${wait} · ${whyWords(m[2] ?? '')}`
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
function nowOf(lines: readonly Line[], input: BuildLoopInput, logAt: number | null, hung: string | null): BuildNow | null {
  const said = (label: string, text: string): BuildNow => ({ label, done: null, of: null, failing: 0, text, sinceMs: null })
  const open = openStepOf(lines)
  const last = lines.at(-1)?.text
  if (open?.kind === 'build') return null
  if (open?.kind === 'check') {
    const label = open.name === 'self' ? 'testing the check itself' : 'testing'
    const tests = testsOf(input.checkLog ?? '')
    // A hung check says what it waits on, in plain words, from when its log went silent.
    if (hung !== null) return { ...(tests ?? said('', '')), label: 'check hung', text: hungWords(hung), sinceMs: logAt }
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
  findings: FindingCounts | null
  /** What each `review-<n>.json` of the run folder did, by its stage's name, `review-<n>`. A review missing here could not be read. */
  reviews: Readonly<Record<string, ReviewCount>>
  /** The parked questions that block and wait. */
  questions: readonly string[] | null
  /** How many parked questions that wait block nothing. */
  idle: number | null
  /** The parked questions that are answered. */
  answered: readonly string[]
  /** The run folder's files' mtimes by name. */
  logs: Readonly<Record<string, number>>
  /** `hungLine` of the newest check log. */
  hung: string | null
}

/**
 * The `explain:` line's JSON, `{"tldr": …, "next": …, "notes": […]}`, or null
 * when it does not read or has no `tldr`. A `next` that is not a non-empty
 * string is null, and `notes` keeps its non-empty strings.
 */
export function explainedOf(text: string): BuildExplained | null {
  const said = jsonObject(text.replace(/^explain: /, ''))
  if (said === null) return null
  const words = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
  const tldr = words(said.tldr)
  if (tldr === null) return null
  return { tldr, next: words(said.next), notes: Array.isArray(said.notes) ? said.notes.flatMap(n => words(n) ?? []) : [] }
}

/**
 * The cost parts of a stop: the first `($x, n min` the reason holds, which is
 * the launch's own, and the log its last `Read <path>` names, home as `~` and
 * a path past five parts kept to its first three and last two. Empty when the
 * reason holds neither.
 */
export function spentParts(reason: string): string[] {
  const spent = /\(\$(\d+(?:\.\d+)?), (\d+) min/.exec(reason)
  const read = [...reason.matchAll(/Read (\/\S+)/g)].at(-1)?.[1]?.replace(/\.$/, '')
  const parts = read?.replace(/^\/Users\/[^/]+\//, '~/').split('/')
  const out: string[] = []
  if (spent !== null) out.push(`$${spent[1]} · ${spent[2]} min`)
  if (parts !== undefined) out.push(`log ${(parts.length > 5 ? [...parts.slice(0, 3), '…', ...parts.slice(-2)] : parts).join('/')}`)
  return out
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
  // The explain line is the stop's own only when it sits directly above it, past the end record written with it.
  const aboveFinish = finish === undefined ? [] : lines.slice(0, lines.lastIndexOf(finish)).filter(l => !l.text.startsWith('end: '))
  const explain = aboveFinish.at(-1)?.text.startsWith('explain: ') === true ? aboveFinish.at(-1) : undefined
  const isStop = finish?.text.startsWith('finished: stopped: ') ?? false
  const state = finish !== undefined ? (isStop ? 'stopped' : 'finished') : isLive ? 'running' : 'gone'

  // The reviews a stretch of lines ran, and what they did together: 0 for none, null when one could not be read.
  const reviewed = (ls: readonly Line[]): ReviewCount | null =>
    ls
      .flatMap(l => /^stage: (review-\d+) started$/.exec(l.text)?.[1] ?? [])
      .reduce<ReviewCount | null>((sum, name) => {
        const one = input.reviews[name]
        return sum === null || one === undefined ? null : { found: sum.found + one.found, fixed: sum.fixed + one.fixed }
      }, { found: 0, fixed: 0 })
  // A relaunch reviews what is built before its first plan; that review is of the slice its first round builds.
  const startsRound = (l: Line): boolean => /^(stage: plan-|autopilot: |waiting: )/.test(l.text)
  const firstPlan = lines.findIndex(startsRound)
  const ahead = lines.slice(0, firstPlan === -1 ? lines.length : firstPlan)
  const isOpening = ahead.some(l => /^stage: review-\d+ started$/.test(l.text)) && (done[0]?.round.slice ?? slice) === slice
  const opening = isOpening ? reviewed(ahead) : null

  const rounds: BuildRound[] = []
  let left: number | null = lines.map(l => checkOf(l.text)).find(c => c?.slice === slice)?.notBuilt ?? null
  let sinceMs = startedMs
  for (const { lines: own, round } of done) {
    const endMs = own.at(-1)?.at ?? sinceMs
    if (round.slice === slice) {
      const { brief } = segmentOf(own)
      const from = own.findIndex(startsRound)
      const review = reviewed(own.slice(from === -1 ? 0 : from))
      rounds.push({ n: round.n, name: brief === null ? 'no build' : nameOf(brief).name, closed: round.closed, left: round.left, ms: endMs - sinceMs, cost: round.cost, found: review?.found ?? null, fixed: review?.fixed ?? null })
      // The round's line leaves out the parked rows, which fail still, so the last check after its plan counts first.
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
  // Only a live check can hang.
  const hung = live?.kind === 'check' ? input.hung : null
  const doing = state === 'running' ? nowOf(lines, input, logAt, hung) : null
  // A live check is measured by its own pace, but a hung one has none, so it is measured as any check.
  const liveGuess = (s: Span): number | null =>
    s.kind !== 'check' || hung !== null ? guess(s.kind) : doing?.of == null || !doing.done ? null : ((now - s.startMs) / doing.done) * doing.of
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

  // An explain or end line is the stop's own, and says nothing of what the loop last did.
  const last = lines.findLast(l => !/^(explain|end): /.test(l.text))
  return {
    slice,
    state,
    reason: finish === undefined ? '' : finish.text.replace(/^finished: (?:stopped: |ended: )?/, '').replace(/ \(\$[\d.]+, \d+ min\)$/, ''),
    explained: explain === undefined ? null : explainedOf(explain.text),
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
    opening,
    questions: input.questions === null ? null : [...input.questions],
    idle: input.idle,
    answered: [...input.answered],
    // A hung check says so itself, so it is never also quiet.
    quietSinceMs: logAt !== null && now - logAt >= QUIET_MS && hung === null ? logAt : null,
    hung,
    lastLogged: last === undefined ? null : { ms: last.at, text: last.text },
  }
}

// ---------- the card ----------

/** What a span of a row means; register.tsx gives each its colour. `inside` is a name on its own step, `head` a card's own name. */
export type LoopTone = 'head' | 'text' | 'sub' | 'dim' | 'faint' | 'line' | 'mark' | 'closed' | 'find' | 'inside' | 'live' | 'late' | 'warn' | 'stop' | 'yours' | 'between'
export type LoopSpan = { text: string; tone: LoopTone; bold?: boolean }
/** One line of the card: `right` ends at the card's edge. */
export type LoopRow = { left: LoopSpan[]; right?: LoopSpan[] }

export const span = (text: string, tone: LoopTone, bold = false): LoopSpan => (bold ? { text, tone, bold } : { text, tone })
export const gap = (cells: number): LoopSpan => span(' '.repeat(Math.max(0, cells)), 'dim')
export const lengthOf = (spans: readonly LoopSpan[]): number => spans.reduce((n, s) => n + s.text.length, 0)
export const BLANK: LoopRow = { left: [] }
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

/**
 * `items` after a label, wrapped between items, each later line under the
 * first item. Lines that wrap are kept even: as few as at the full width, at
 * the narrowest width that still holds them, so no line is a stub.
 */
function listRows(label: string, items: readonly string[], width: number): LoopRow[] {
  const pack = (room: number): string[] => {
    const lines: string[] = []
    for (const item of items) {
      const last = lines.at(-1)
      if (last !== undefined && last.length + 3 + item.length <= room) lines[lines.length - 1] = `${last} · ${item}`
      else lines.push(item)
    }
    return lines
  }
  const room = width - label.length - 2
  const full = pack(room)
  // The narrowest room that holds as few lines; `room` itself always does.
  let r = full.length < 2 ? room : Math.min(room, Math.ceil(full.join(' · ').length / full.length))
  while (pack(r).length > full.length) r++
  return pack(r).map((line, i) => ({ left: [span((i === 0 ? label : '').padEnd(label.length + 2), 'dim'), span(line, 'faint')] }))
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

/** What waits on Todd: each question that blocks, whole, then, past IDLE_QUIET, one line for those that block nothing. */
function questionRows(loop: BuildLoop, width: number): LoopRow[] {
  const rows = (loop.questions ?? []).flatMap(q => wrapWords(q, width - 2).map((line, i): LoopRow => ({ left: [span(`${i === 0 ? '◇' : ' '} ${line}`, 'yours')] })))
  const idle = loop.idle ?? 0
  if (idle > IDLE_QUIET) rows.push({ left: [span(`◇ ${idle} more block nothing  `, 'warn'), span('dispatch.sh mine lists them', 'dim')] })
  return rows
}

/** Each answered question on one dim line, cut to the card, since it waits on nobody. */
const answeredRows = (loop: BuildLoop, width: number): LoopRow[] =>
  loop.answered.map(q => ({ left: [span(clipLabel(`✓ answered: ${q.replace(/\s+/g, ' ')}`, width).trimEnd(), 'dim')] }))

/**
 * What the loop does this second, under its header: big numerals, a check's
 * tests on a tall bar, and the newest action. A hung check has no pace, so no
 * minutes left, and its line says in plain words what it waits on.
 */
function nowRows(loop: BuildLoop, now: number, width: number): LoopRow[] {
  const doing = loop.now
  if (doing === null) return []
  const sinceMs = loop.stageSinceMs ?? loop.lastLogged?.ms ?? loop.startedMs
  const elapsedMs = Math.max(0, now - sinceMs)
  const timer = countUp(doing.sinceMs, now)
  const minutes = (ms: number): string => String(Math.round(ms / 60_000))
  const tiles: { value: string; label: string; tone: LoopTone }[] = []
  const bar: LoopRow[] = []
  if (doing.of !== null && doing.done !== null) {
    const { done, of } = doing
    tiles.push({ value: String(done), label: `of ${of} tests`, tone: 'between' }, { value: String(doing.failing), label: 'failing', tone: doing.failing === 0 ? 'line' : 'warn' })
    if (done > 0 && done < of && loop.hung === null) tiles.push({ value: minutes(Math.max(60_000, (elapsedMs / done) * (of - done))), label: '~min left', tone: 'sub' })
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
  const mark = isDown ? span('✗', 'stop') : loop.state === 'finished' ? span('●', 'closed') : span('◐', 'mark')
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

/** Whether anything waits on Todd, or nothing when the questions could not be read. */
function waitSpans(loop: BuildLoop): LoopSpan[] {
  if (loop.questions === null) return []
  const n = loop.questions.length
  return [n === 0 ? span('nothing waits on you', 'dim') : span(`${n} ${n === 1 ? 'waits' : 'wait'} on you`, 'yours', true)]
}

/**
 * Where the slice stands: a line for its checks and one for its findings, one
 * cell a check or a finding on both. The checks keep the total they started
 * with and fill; the findings line grows as reviews find more, and `↑` says
 * the newest review left more open than it fixed. A line that could not be
 * read is not drawn.
 */
function ledgerRows(loop: BuildLoop, width: number): LoopRow[] {
  const { total, left, findings } = loop
  type Count = { label: string; done: number; all: number; restTone: LoopTone; mid: LoopSpan[]; right: LoopSpan[] }
  const counts: Count[] = []
  if (total !== null) {
    const done = left === null ? 0 : total - left
    counts.push({
      label: 'checks',
      done,
      all: total,
      restTone: 'line',
      mid: left === null ? [span(`${total} checks`, 'sub')] : [span(String(done), 'closed', true), span(` of ${total} closed`, 'sub')],
      right: left === null ? [] : [span(String(left), 'text', true), span(' left', 'sub')],
    })
  }
  const last = loop.rounds.at(-1)
  const newest = last === undefined ? loop.opening : last.found === null || last.fixed === null ? null : { found: last.found, fixed: last.fixed }
  const isUp = newest !== null && newest.found > newest.fixed
  const all = findings === null ? 0 : findings.open + findings.fixed
  if (findings !== null && all > 0) {
    counts.push({
      label: 'findings',
      done: findings.fixed,
      all,
      restTone: 'find',
      mid: [span(String(findings.fixed), 'text', true), span(` of ${all} fixed`, 'sub')],
      right: [...(isUp ? [span('↑ ', 'find')] : []), span(String(findings.open), 'text', true), span(' left', 'sub')],
    })
  }
  const LABEL = 10
  const midW = Math.max(0, ...counts.map(c => lengthOf(c.mid)))
  const rightW = Math.max(0, ...counts.map(c => lengthOf(c.right)))
  const bar = Math.max(4, width - LABEL - 2 - midW - 2 - rightW)
  const units = Math.max(0, ...counts.map(c => c.all))
  // One cell a check or a finding, or fewer for both when the longer would not fit; a count above 0 keeps a cell.
  const cells = (n: number): number => (n === 0 ? 0 : Math.max(1, Math.round(n * Math.min(1, bar / units))))
  const rows = counts.map((c): LoopRow => {
    const done = cells(c.done)
    const whole = Math.max(done + (c.all > c.done ? 1 : 0), cells(c.all))
    const row = [span(c.label.padEnd(LABEL), 'sub'), span('⣿'.repeat(done), 'closed'), span('⣀'.repeat(whole - done), c.restTone), gap(bar - whole + 2), ...c.mid, gap(midW - lengthOf(c.mid))]
    const left = row.filter(s => s.text !== '')
    return c.right.length === 0 ? { left } : { left, right: [gap(rightW - lengthOf(c.right)), ...c.right].filter(s => s.text !== '') }
  })
  if (findings !== null && all === 0) rows.push({ left: [span('findings'.padEnd(LABEL), 'sub'), span('none found', 'dim')] })
  return rows
}

/** A hung check's line as the probe wrote it, kept in reach under the stages, dim, or null when there is none or its plain words are the same. */
const rawHung = (loop: BuildLoop): string | null => (loop.hung === null || loop.now?.text === loop.hung ? null : loop.hung)

/** The steps done before a round's plan, folded into one. */
type Prep = { kind: 'prep'; state: 'done'; ms: number }

/** A stage on the joint row: done with its time, live, or to come with a guess. */
function stageSpans(loop: BuildLoop, s: BuildStage | Prep, now: number, hasTimes: boolean, hasGuess: boolean): LoopSpan[] {
  if (s.state === 'done') return [span('●', 'closed'), span(` ${s.kind}${hasTimes && s.ms !== null ? ` ${minutesOf(s.ms)}` : ''}`, 'faint')]
  if (s.state === 'todo') return [span('○', 'dim'), span(` ${s.kind}`, 'faint'), ...(hasGuess && s.guessMs !== null ? [span(` ${guessOf(s.guessMs)}`, 'dim')] : [])]
  // The live step carries the stage's clock, red past its guess; a hung check is said here, and only here.
  const sinceMs = loop.stageSinceMs
  const clock = sinceMs === null ? [] : [span(` ${minutesOf(now - sinceMs)}`, s.guessMs !== null && now - sinceMs > s.guessMs ? 'late' : 'live')]
  return [
    span('●', 'live'),
    span(` ${s.kind}${loop.hung === null ? '' : ' hung'}`, 'live', true),
    ...(s.kind === 'build' && loop.live?.sitting != null ? [span(` ${loop.live.sitting}`, 'live')] : []),
    ...clock,
    ...(loop.quietSinceMs === null ? [] : [span(` quiet ${minutesOf(now - loop.quietSinceMs)}`, 'warn')]),
  ]
}

/** The stages to draw: two or more done before the round's plan or build fold into one `prep`, since the round row before round 1 holds what they did. */
function shownStages(stages: readonly BuildStage[]): (BuildStage | Prep)[] {
  const own = stages.findIndex(s => s.kind === 'plan' || s.kind === 'build')
  const lead = stages.slice(0, Math.max(0, own)).filter(s => s.state === 'done')
  if (lead.length < 2) return [...stages]
  return [{ kind: 'prep', state: 'done', ms: lead.reduce((n, s) => n + (s.ms ?? 0), 0) }, ...stages.filter(s => !lead.includes(s))]
}

/** The stages under the round in flight, at the loosest spacing that fits. A narrower try drops the guesses but the next one, then the done steps' times, then the last guess, then the done steps, never the live step's clock. */
function stageRow(loop: BuildLoop, now: number, width: number, isWide: boolean): LoopRow {
  const joint = span(`${isWide ? '   ' : '  '}${rawHung(loop) === null ? '└─' : '├─'}`, 'line')
  const all = shownStages(loop.stages)
  const live = all.findIndex(s => s.state === 'live')
  const row = (cells: number, hasTimes: boolean, guesses: 'every' | 'next' | 'none', stages = all): LoopSpan[] => {
    const nextTodo = stages.findIndex(s => s.state === 'todo')
    return [
      joint,
      ...stages.flatMap((s, i) => [...(i === 0 ? [] : [gap(cells)]), ...stageSpans(loop, s, now, hasTimes, guesses === 'every' || (guesses === 'next' && i === nextTodo))]),
    ]
  }
  const fromLive = row(1, false, 'none', all.slice(Math.max(0, live)))
  const tries = [...(isWide ? [row(3, true, 'every'), row(2, true, 'every')] : []), row(1, true, 'every'), row(1, true, 'next'), row(1, false, 'next'), row(1, false, 'none'), fromLive]
  return { left: tries.find(t => lengthOf(t) <= width) ?? fromLive }
}

/** `text` wrapped in the card: `opener` and `lead` start its first line, and the rest hang under the text. */
function hangRows(text: string, tone: LoopTone, width: number, lead: LoopSpan[] = [], opener: LoopSpan = gap(6)): LoopRow[] {
  const indent = lengthOf(lead)
  return wrapWords(text, width - 6 - indent).map((line, i) => ({ left: [...(i === 0 ? [opener, ...lead] : [gap(6 + indent)]), span(line, tone)] }))
}

/** Why the loop stands where it does, under the rounds, wrapped in the card. */
const reasonRows = (text: string, tone: LoopTone, width: number): LoopRow[] => hangRows(text, tone, width, [], span('   └─ ', 'line'))

/** An ended loop in plain words: the TL;DR, the step to take, what else to know, and what the launch cost with its log. */
function explainedRows(reason: string, said: BuildExplained, width: number): LoopRow[] {
  // The spend and the log share a line when it holds both.
  const spent = spentParts(reason)
  const joined = spent.join(' · ')
  return [
    ...hangRows(said.tldr, 'text', width, [span('TL;DR: ', 'text', true)], span('   └─ ', 'line')),
    ...(said.next === null ? [] : hangRows(said.next, 'live', width, [span('▸ next: ', 'live', true)])),
    // The chain sentence is the launcher's, so it shows as written, whatever the notes say.
    ...[...said.notes, ...(/chain incomplete: [^.]+/.exec(reason) ?? [])].flatMap(n => hangRows(n, 'warn', width, [span('⚠ ', 'warn')])),
    ...(joined.length <= width - 6 ? [joined] : spent).flatMap(l => hangRows(l, 'dim', width)),
  ]
}

/**
 * The card's lines in `width` cells, its header first: where the slice
 * stands, its checks and its findings, then what each round did, and the
 * stages of the round in flight. With a
 * `summary` the card is folded: the header carries the summary, and only
 * what waits on Todd follows it.
 */
export function buildLoopRows(loop: BuildLoop, now: number, width: number, summary: string | null = null): LoopRow[] {
  const isWide = width >= WIDE_CELLS
  if (summary !== null) {
    const asked = questionRows(loop, width)
    return [headRow(loop, now, width, isWide, summary), ...(asked.length === 0 ? [] : [BLANK, ...asked])]
  }
  const rows: LoopRow[] = [headRow(loop, now, width, isWide, null), ...nowRows(loop, now, width)]
  const whole = pageRows(loop, width)
  if (whole.length > 0) rows.push(BLANK, ...whole)
  const { total, left } = loop

  // Where the slice stands: whether anything waits on Todd, then its checks and its findings.
  const head = loop.page === null ? [] : [span(loop.slice, 'text')]
  const waits = waitSpans(loop)
  const ledger = ledgerRows(loop, width)
  if (head.length > 0 || waits.length > 0 || ledger.length > 0) rows.push(BLANK)
  if (head.length > 0 || waits.length > 0) rows.push(waits.length === 0 ? { left: head } : { left: head, right: waits })
  rows.push(...ledger, ...questionRows(loop, width), ...answeredRows(loop, width))

  // What each round did: the checks it closed, and the findings its review found and fixed.
  const sizes = isWide ? { closed: 8, found: 7, fixed: 7, time: 7, cost: 6 } : { closed: 7, found: 6, fixed: 6, time: 7, cost: 6 }
  const nameW = Math.max(4, width - 5 - sizes.closed - sizes.found - sizes.fixed - sizes.time - sizes.cost)
  const foundText = (n: number | null): string => (n === null ? '' : n === 0 ? '·' : `+${n}`)
  const fixedText = (n: number | null): string => (n === null ? '' : closedText(n))
  const figures = (closed: string, found: string, fixed: string, time: string, cost: string): LoopSpan[] => [
    span(closed.padStart(sizes.closed), /^\d/.test(closed) ? 'closed' : 'dim'),
    span(found.padStart(sizes.found), found.startsWith('+') ? 'find' : 'dim'),
    span(fixed.padStart(sizes.fixed), /^\d/.test(fixed) ? 'closed' : 'dim'),
    span(time.padStart(sizes.time), 'faint'),
    span(cost.padStart(sizes.cost), 'text'),
  ]
  type Did = { closed: number; found: number | null; fixed: number | null }
  const step = (label: string, name: string, did: Did, time: string, cost: string): void => {
    rows.push({ left: [span(` ${label.padStart(2)}  `, 'faint'), span(clipLabel(name, nameW), 'sub'), ...figures(closedText(did.closed), foundText(did.found), fixedText(did.fixed), time, cost)] })
  }

  const firstRound = loop.rounds[0]
  const opened = firstRound === undefined ? left : firstRound.closed + firstRound.left
  const before = total === null || opened === null ? 0 : Math.max(0, total - opened)
  if (loop.rounds.length > 0 || loop.live !== null || before > 0 || loop.opening !== null) {
    const titles = `${'closed'.padStart(sizes.closed)}${'found'.padStart(sizes.found)}${'fixed'.padStart(sizes.fixed)}${'time'.padStart(sizes.time)}${'cost'.padStart(sizes.cost)}`
    rows.push(BLANK, { left: [span(`${'     round'.padEnd(5 + nameW)}${titles}`, 'dim')] })
  }
  // What earlier launches closed, and the review this launch opened on.
  if (before > 0 || loop.opening !== null) step('', 'before round 1', { closed: before, found: loop.opening?.found ?? null, fixed: loop.opening?.fixed ?? null }, '', '')
  const folded = loop.rounds.length > ROUNDS_SHOWN ? loop.rounds.slice(0, -ROUNDS_KEPT) : []
  const sum = (of: (r: BuildRound) => number): number => folded.reduce((n, r) => n + of(r), 0)
  const sumRead = (of: (r: BuildRound) => number | null): number | null => (folded.some(r => of(r) === null) ? null : sum(r => of(r) ?? 0))
  const lastFolded = folded.at(-1)
  if (lastFolded !== undefined) {
    const did = { closed: sum(r => r.closed), found: sumRead(r => r.found), fixed: sumRead(r => r.fixed) }
    step('', `rounds ${folded[0]?.n ?? 1}–${lastFolded.n}`, did, minutesOf(sum(r => r.ms)), dollars(sum(r => r.cost)))
  }
  for (const r of loop.rounds.slice(folded.length)) step(String(r.n), r.name, r, minutesOf(r.ms), dollars(r.cost))

  if (loop.live !== null) {
    const { n, name, startedMs, cost } = loop.live
    const tone: LoopTone = loop.state === 'running' ? 'live' : 'stop'
    const marker = loop.state === 'running' ? '▸' : '✗'
    rows.push({
      left: [span(`${marker}${String(n).padStart(2)}  `, tone), span(clipLabel(name, nameW), tone), ...figures('·', '·', '·', minutesOf((loop.endedMs ?? now) - startedMs), dollars(cost))],
    })
  }

  if (loop.state === 'running') {
    if (loop.stages.length > 0) rows.push(stageRow(loop, now, width, isWide))
    const raw = rawHung(loop)
    if (raw !== null) rows.push(...reasonRows(raw, 'dim', width))
  } else if (loop.state === 'gone') {
    rows.push(...reasonRows('loop gone, no finished line', 'text', width))
    if (loop.lastLogged !== null) {
      rows.push(...hangRows(`last logged ${minutesOf(now - loop.lastLogged.ms)} ago: ${loop.lastLogged.text}`, 'faint', width))
    }
  } else rows.push(...(loop.explained === null ? reasonRows(loop.reason, 'text', width) : explainedRows(loop.reason, loop.explained, width)))
  return rows
}
