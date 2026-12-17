import { jsonObject, obj } from './board'
import { parseMs } from './times'

// A run log: a run's stream-json `<name>.log`, which the board reads for the
// run's newest action, and for the events its phase fill reads.

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : []

// How much of a run's stream-json log the board reads for its newest tool
// call. A log passes the 4 MiB read cap within hours, so the board reads its
// end with `tail -c`; one event line rarely passes 256 KiB.
export const LOG_TAIL_BYTES = 262144

// The longest tool summary the board draws, ellipsis included.
const TOOL_SUMMARY_MAX = 48

/** What a tool call acts on, in a few words: a Bash call's description, an edit's file name. */
function toolDetail(name: string, input: Record<string, unknown>): string {
  const field = (k: string): string => (typeof input[k] === 'string' ? (input[k] as string) : '')
  if (name === 'Bash') return field('description') || withoutCd(field('command'))
  if (name === 'Skill') return field('skill')
  if (name === 'Agent' || name === 'Task') return field('description')
  if (name === 'Grep' || name === 'Glob') return field('pattern')
  return field('file_path').replace(/^.*\//, '') || field('notebook_path').replace(/^.*\//, '')
}

// A `cd` that opens a command, with the `&&`, `;` or newline after it.
const LEADING_CD = /^\s*cd\s+(?:"[^"]*"|'[^']*'|(?:\\.|[^\s;&\\])+)[ \t]*(?:&&|;|\n)\s*/

/** A command from its first step that is not a `cd`; a command that is only a `cd` stays whole. */
function withoutCd(command: string): string {
  let rest = command
  while (LEADING_CD.test(rest)) rest = rest.replace(LEADING_CD, '')
  return rest.trim() === '' ? command : rest
}

// The longest sentence kept; the card cuts it to its own width.
const SENTENCE_MAX = 160

/** The last sentence of what a session said, with no markdown marks, or empty. */
function lastSentence(text: string): string {
  const line = text.split('\n').map(l => l.replace(/[`*]/g, '').trim()).filter(l => l !== '').at(-1) ?? ''
  return clipTo(line.split(/(?<=[.!?])\s+/).at(-1) ?? '', SENTENCE_MAX)
}

const clipTo = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** An assistant event's message id, the agent it belongs to, and its blocks; null for any other line. */
function assistantEvent(line: string): { id: unknown; parent: unknown; atMs: number | null; blocks: Record<string, unknown>[] } | null {
  const e = line.includes('"assistant"') ? jsonObject(line) : null
  const message = obj(e?.message)
  if (e === null || e.type !== 'assistant' || message === null || !Array.isArray(message.content)) return null
  return { id: message.id, parent: e.parent_tool_use_id ?? null, atMs: parseMs(e.timestamp), blocks: list(message.content) }
}

/** What a run did last, and when it started that. */
export type Action = { text: string; sinceMs: number | null }

const sentenceOf = (blocks: readonly Record<string, unknown>[]): string => lastSentence(str(blocks.filter(c => c.type === 'text').at(-1)?.text))

/**
 * What one speaker, the session or an agent of it, has said so far. `said`
 * is its newest sentence since its message before the newest that called a
 * tool: a message's blocks come a line each under one id, so the lines of
 * the newest calling message, and what was said between them, all count.
 * `sinceCall` is its newest sentence after its newest call.
 */
type Speaker = { calls: boolean; callId: unknown; said: string; sinceCall: string }

/** The newest tool call: who made it and when, how it reads, whether it is a Bash call with no description, and what its speaker said with it. */
type Call = { parent: unknown; atMs: number | null; text: string; isBare: boolean; said: string }

/** The newest action as read so far: the newest call, the newest sentence its speaker said after it, and each speaker's window. */
type ActionRead = { call: Call | null; after: Action | null; speakers: ReadonlyMap<unknown, Speaker> }

const emptyActionRead = (): ActionRead => ({ call: null, after: null, speakers: new Map() })

/** The action read after one more log line. */
function actionAfter(read: ActionRead, line: string): ActionRead {
  const event = assistantEvent(line)
  if (event === null) return read
  const said = sentenceOf(event.blocks)
  const use = event.blocks.filter(c => c.type === 'tool_use' && typeof c.name === 'string').at(-1)
  const was = read.speakers.get(event.parent) ?? { calls: false, callId: undefined, said: '', sinceCall: '' }
  let now: Speaker
  if (event.blocks.some(c => c.type === 'tool_use')) {
    // A message with a new id starts the window after the speaker's call before it.
    const window = was.calls && was.callId === event.id ? was.said : was.sinceCall
    now = { calls: true, callId: event.id, said: said || window, sinceCall: '' }
  } else now = said === '' ? was : { ...was, said, sinceCall: said }
  const speakers = now === was ? read.speakers : new Map(read.speakers).set(event.parent, now)
  if (use === undefined) {
    const after = said !== '' && read.call !== null && read.call.parent === event.parent ? { text: said, sinceMs: event.atMs } : read.after
    return { call: read.call, after, speakers }
  }
  const name = str(use.name)
  const input = obj(use.input) ?? {}
  const detail = toolDetail(name, input).replace(/\s+/g, ' ').trim()
  const call = {
    parent: event.parent,
    atMs: event.atMs,
    text: clipTo(detail === '' ? name : `${name}: ${detail}`, TOOL_SUMMARY_MAX),
    isBare: name === 'Bash' && str(input.description) === '',
    said: now.said,
  }
  return { call, after: null, speakers }
}

/**
 * What a run did last: its newest tool call, as `Bash: Run the focused
 * check`, or empty when the log holds none. A command with no description
 * reads as the newest sentence its speaker said after it, else what it said
 * with it, back to its message before that called a tool, and with neither,
 * as the command without its leading `cd`. `sinceMs` is the stamp of the
 * event that gave the text, or null with no stamp.
 */
function actionOf(read: ActionRead): Action {
  const { call, after } = read
  if (call === null) return { text: '', sinceMs: null }
  if (call.isBare && after !== null) return after
  if (call.isBare && call.said !== '') return { text: call.said, sinceMs: call.atMs }
  return { text: call.text, sinceMs: call.atMs }
}

/** What a run did last, from its log's lines; a first line `tail -c` cut fails to parse and is skipped. */
export function lastActionOf(tail: string): Action {
  return actionOf(tail.split('\n').reduce(actionAfter, emptyActionRead()))
}

// The marks the phase fill reads from a run log's line, one alternative each:
// a tool call's id and name; the first field of its input; a Skill call's
// name and the start of its args, a mark of its own, since a global match
// resumes after a match and an input mark would take the name; a task's
// start, progress or end, with the tool call it belongs to; a task's type; a
// tool result; and the agent a nested event belongs to. Each match stops at a
// quote, so a mark never runs into the large fields that follow, and a line
// with no mark is passed over without parsing it.
const LOG_MARKS = new RegExp(
  [
    '"type":"tool_use","id":"(?<use>[^"]+)","name":"(?<name>[^"]+)"',
    '"input":\\{"(?:command|description|file_path)":"(?<detail>[^"]{0,80})',
    '"skill":"(?<skill>[^"]+)"(?:,"args":"(?<args>[^"]{0,24}))?',
    '"subtype":"task_(?<step>started|progress|notification)","task_id":"[^"]+",(?:"run_id":"[^"]+",)?"tool_use_id":"(?<task>[^"]+)"',
    '"task_type":"(?<type>[a-z_]+)"',
    '"tool_use_id":"(?<result>[^"]+)","type":"tool_result"',
    '"parent_tool_use_id":"(?<parent>[^"]+)"',
  ].join('|'),
  'g',
)

// How many of the newest events the board keeps. A phase's opener sits within
// a few thousand events of the end.
const LOG_EVENTS_KEPT = 8000

/**
 * A run log as read so far, from its complete lines: the run's newest
 * `action`, the newest LOG_EVENTS_KEPT `events` the phase fill reads, and
 * what the next lines' action is read against.
 */
export type RunLog = { action: Action; events: LogEvent[]; actionRead: ActionRead }

export const emptyRunLog = (): RunLog => ({ action: actionOf(emptyActionRead()), events: [], actionRead: emptyActionRead() })

/** The run log after its next complete lines, `text`. */
export function runLogAfter(state: RunLog, text: string): RunLog {
  const found: LogEvent[] = []
  let actionRead = state.actionRead
  for (const line of text.split('\n')) {
    found.push(...lineEvents(line))
    actionRead = actionAfter(actionRead, line)
  }
  const events = found.length >= LOG_EVENTS_KEPT ? found.slice(-LOG_EVENTS_KEPT) : [...state.events, ...found].slice(-LOG_EVENTS_KEPT)
  return { action: actionOf(actionRead), events, actionRead }
}

/** One event of a run's log that the phase fill reads, in log order. */
export type LogEvent =
  | { kind: 'use'; id: string; name: string; detail: string; skill: string; args: string; nested: boolean }
  | { kind: 'task'; step: 'started' | 'progress' | 'notification'; id: string; agent: boolean }
  | { kind: 'result'; id: string }

/**
 * The events one log line holds, from its marks. The marks of a line
 * describe one event, so they are read together: an input or a Skill's args
 * belongs to the tool call before it on the line, a task type to the task,
 * and a parent id nests every tool call on the line.
 */
function lineEvents(line: string): LogEvent[] {
  const marks = [...line.matchAll(LOG_MARKS)].map(m => m.groups ?? {})
  if (marks.length === 0) return []
  const nested = marks.some(g => g.parent !== undefined)
  const agent = marks.some(g => g.type === 'local_agent')
  const out: LogEvent[] = []
  let use: Extract<LogEvent, { kind: 'use' }> | null = null
  for (const g of marks) {
    if (g.use !== undefined) {
      use = { kind: 'use', id: g.use, name: g.name ?? '', detail: '', skill: '', args: '', nested }
      out.push(use)
    } else if (g.detail !== undefined && use !== null) {
      use.detail = g.detail
    } else if (g.skill !== undefined && use !== null) {
      use.skill = g.skill
      use.args = g.args ?? ''
    } else if (g.task !== undefined) {
      const step = g.step as 'started' | 'progress' | 'notification'
      out.push({ kind: 'task', step, id: g.task, agent: step === 'started' && agent })
    } else if (g.result !== undefined) out.push({ kind: 'result', id: g.result })
  }
  return out
}

// How many tool calls close about two thirds of the gap to the next checkpoint.
const CREEP_CALLS = 20
// The most a live phase fills.
const FILL_CAP = 0.95

type FillContext = { opener: string; last: string }
type Checkpoint = { at: number; hit: (e: LogEvent, c: FillContext) => boolean }
type FillSpec = {
  /** The index of the event that opens the phase, or -1 for the log's start. */
  opener: (events: readonly LogEvent[]) => number
  /** The span the phase's agents fill, by how many of them are back, before any checkpoint. */
  fanOut?: [number, number]
  checkpoints: Checkpoint[]
}

const topUse = (e: LogEvent, name?: string): e is Extract<LogEvent, { kind: 'use' }> =>
  e.kind === 'use' && !e.nested && (name === undefined || e.name === name)
const skillUse = (e: LogEvent, skill: string, args = ''): boolean => topUse(e, 'Skill') && e.skill === skill && e.args.startsWith(args)
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const edited = (e: LogEvent): boolean => topUse(e) && EDITS.has(e.name)
// A Bash call that runs a build or a suite, by the start of its command.
const BUILD = /\b(check|test|tests|vitest|vt\.sh|door\.sh|build|lint|typecheck)\b/i
const built = (e: LogEvent): boolean => topUse(e, 'Bash') && BUILD.test(e.detail)
const committed = (e: LogEvent): boolean => skillUse(e, 'commit-skill:commit')
const shipped = (e: LogEvent): boolean => skillUse(e, 'commit-skill:ship')
/** Whether `e` ends the tool call `id`: its result, or its task's end. */
const ends = (e: LogEvent, id: string): boolean =>
  id !== '' && e.id === id && (e.kind === 'result' || (e.kind === 'task' && e.step === 'notification'))

const reviewLow = (e: LogEvent): boolean => skillUse(e, 'code-review', 'low')
const reviewXhigh = (e: LogEvent): boolean => skillUse(e, 'code-review', 'xhigh')

/** The first event after `from` that `f` matches, or -1. */
const firstAfter = (events: readonly LogEvent[], from: number, f: (e: LogEvent) => boolean): number => {
  const i = events.findIndex((e, k) => k > from && f(e))
  return i
}

/**
 * Where each phase opens in the log and what it passes on the way. A cycle
 * opens at the last `code-review low`, or at the savor's commit before the
 * first review, and passes its first edit, a build and its commit. The
 * savor and simplify fill by their agents first. The xhigh review is one
 * forked task, so its own tool calls carry it to its end. The ship ends when
 * its forked `/ship` does, and the archive passes its commit and its push.
 */
function fillSpec(label: string): FillSpec {
  if (label === 'savor')
    return { opener: es => es.findIndex(e => skillUse(e, 'sittings:savor')), fanOut: [0.05, 0.75], checkpoints: [{ at: 0.9, hit: committed }] }
  if (label.startsWith('cycle '))
    return {
      opener: es => {
        const review = es.findLastIndex(reviewLow)
        if (review !== -1) return review
        const savor = es.findIndex(e => skillUse(e, 'sittings:savor'))
        return savor === -1 ? -1 : firstAfter(es, savor, committed)
      },
      checkpoints: [
        { at: 0.2, hit: edited },
        { at: 0.5, hit: built },
        { at: 0.8, hit: committed },
      ],
    }
  if (label === 'simplify')
    return {
      opener: es => {
        const at = es.findLastIndex(e => skillUse(e, 'simplify'))
        return at !== -1 ? at : es.findLastIndex(reviewLow)
      },
      fanOut: [0.05, 0.55],
      checkpoints: [
        { at: 0.65, hit: edited },
        { at: 0.75, hit: built },
        { at: 0.9, hit: committed },
      ],
    }
  if (label === 'review xhigh')
    return {
      opener: es => es.findLastIndex(reviewXhigh),
      checkpoints: [
        { at: 0.7, hit: (e, c) => ends(e, c.opener) },
        { at: 0.8, hit: edited },
        { at: 0.9, hit: committed },
      ],
    }
  if (label === 'shipping')
    return {
      opener: es => firstAfter(es, es.findLastIndex(reviewXhigh), shipped),
      checkpoints: [{ at: 0.8, hit: (e, c) => ends(e, c.opener) }],
    }
  if (label === 'archiving')
    return {
      opener: es => es.findLastIndex(committed),
      checkpoints: [
        { at: 0.4, hit: (e, c) => ends(e, c.opener) },
        { at: 0.6, hit: shipped },
        { at: 0.9, hit: (e, c) => ends(e, c.last) },
      ],
    }
  return { opener: () => -1, checkpoints: [] }
}

/**
 * How far the live phase `label` has come, 0 to FILL_CAP, from its log
 * events. The phase sits at the last checkpoint it passed, or, before any,
 * at the share of its agents that are back. From there it creeps toward the
 * next checkpoint with each tool call, its agents' included, and never
 * reaches it: a long wait inside one step still moves, but claims no step it
 * has not passed. The fill never falls below its highest point.
 */
export function phaseFill(label: string, events: readonly LogEvent[]): number {
  const spec = fillSpec(label)
  const from = spec.opener(events)
  const head = from === -1 ? undefined : events[from]
  const context: FillContext = { opener: head?.kind === 'use' ? head.id : '', last: '' }
  const agents = new Set<string>()
  const back = new Set<string>()
  const first = spec.checkpoints[0]?.at ?? FILL_CAP
  let reached = -1
  let calls = 0
  const now = (): number => {
    let base = 0
    let next = first
    if (reached !== -1) {
      base = spec.checkpoints[reached]?.at ?? 0
      next = spec.checkpoints[reached + 1]?.at ?? FILL_CAP
    } else if (spec.fanOut !== undefined) {
      const [lo, hi] = spec.fanOut
      const share = (n: number) => lo + ((hi - lo) * n) / agents.size
      if (agents.size === 0) next = lo
      else {
        base = share(back.size)
        next = back.size === agents.size ? first : share(back.size + 1)
      }
    }
    return Math.min(FILL_CAP, base + (next - base) * (1 - Math.exp(-calls / CREEP_CALLS)))
  }
  // A later wave of agents lowers the share that are back, so the fill keeps
  // its highest point and never draws a step backwards.
  let peak = 0
  for (const e of events.slice(from + 1)) {
    const k = spec.checkpoints.findIndex((c, i) => i > reached && c.hit(e, context))
    if (k !== -1) {
      reached = k
      if (e.kind === 'use') context.last = e.id
      calls = 0
    } else if (spec.fanOut !== undefined && reached === -1 && e.kind === 'task' && e.agent) {
      agents.add(e.id)
      calls = 0
    } else if (e.kind === 'task' && e.step === 'notification' && agents.has(e.id) && !back.has(e.id)) {
      back.add(e.id)
      calls = 0
    } else if (e.kind === 'use') calls++
    peak = Math.max(peak, now())
  }
  return Math.max(peak, now())
}
