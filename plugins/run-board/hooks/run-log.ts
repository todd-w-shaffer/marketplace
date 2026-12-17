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

/**
 * What a run did last, from the tail of its stream-json log: its newest tool
 * call, as `Bash: Run the focused check`, or empty when the tail holds none.
 * A command with no description reads as the last sentence the session said
 * with it or since, and with none, as the command without its leading `cd`.
 * `sinceMs` is when the call was made, or null with no stamp. The tail's first
 * line is cut by `tail -c` and fails to parse, so it is skipped.
 */
export function lastActionOf(tail: string): Action {
  const lines = tail.split('\n')
  // The newest sentence of each speaker, the session or an agent of it, after the command.
  const since = new Map<unknown, Action>()
  for (let i = lines.length - 1; i >= 0; i--) {
    const event = assistantEvent(lines[i] ?? '')
    if (event === null) continue
    const use = event.blocks.filter(c => c.type === 'tool_use' && typeof c.name === 'string').at(-1)
    if (use === undefined) {
      const said = sentenceOf(event.blocks)
      if (said !== '' && !since.has(event.parent)) since.set(event.parent, { text: said, sinceMs: event.atMs })
      continue
    }
    const name = str(use.name)
    const input = obj(use.input) ?? {}
    if (name === 'Bash' && str(input.description) === '') {
      const after = since.get(event.parent)
      if (after !== undefined) return after
      const said = saidWith(lines, i, event)
      if (said !== '') return { text: said, sinceMs: event.atMs }
    }
    const detail = toolDetail(name, input).replace(/\s+/g, ' ').trim()
    return { text: clipTo(detail === '' ? name : `${name}: ${detail}`, TOOL_SUMMARY_MAX), sinceMs: event.atMs }
  }
  return { text: '', sinceMs: null }
}

const sentenceOf = (blocks: readonly Record<string, unknown>[]): string => lastSentence(str(blocks.filter(c => c.type === 'text').at(-1)?.text))

/** The sentence a session said between the command at line `at` and its message before that called a tool, or empty. */
function saidWith(lines: readonly string[], at: number, command: { id: unknown; parent: unknown }): string {
  for (let i = at; i >= 0; i--) {
    const event = assistantEvent(lines[i] ?? '')
    if (event === null || event.parent !== command.parent) continue
    if (event.id !== command.id && event.blocks.some(c => c.type === 'tool_use')) return ''
    const said = sentenceOf(event.blocks)
    if (said !== '') return said
  }
  return ''
}

// The marks the phase fill reads from a run's stream-json log, one `grep -oE`
// alternative each: a tool call's id and name; the first field of its input;
// a Skill call's name and the start of its args, a mark of its own, since
// `grep -o` resumes after a match and an input mark would take the name; a task's start, progress or
// end, with the tool call it belongs to; a task's type; a tool result; and
// the agent a nested event belongs to. Each match stops at a quote, so a mark
// never runs into the large fields that follow.
const LOG_MARKS = [
  '"type":"tool_use","id":"[^"]+","name":"[^"]+"',
  '"input":\\{"(command|description|file_path)":"[^"]{0,80}',
  '"skill":"[^"]+"(,"args":"[^"]{0,24})?',
  '"subtype":"task_(started|progress|notification)","task_id":"[^"]+",("run_id":"[^"]+",)?"tool_use_id":"[^"]+"',
  '"task_type":"[a-z_]+"',
  '"tool_use_id":"[^"]+","type":"tool_result"',
  '"parent_tool_use_id":"[^"]+"',
].join('|')

// How many of the newest marks the board reads. A phase's opener sits within
// a few thousand marks of the end, and the output stays under the 4 MiB cap.
const LOG_MARK_LINES = 8000

/**
 * A run log's marks as read so far: how many `lines` they were read from, and
 * the newest LOG_MARK_LINES `marks`, each `<line>:<match>` as
 * `grep -noE LOG_MARKS` prints it.
 */
export type LogMarks = { lines: number; marks: string[] }

export const emptyLogMarks = (): LogMarks => ({ lines: 0, marks: [] })

/** The marks after the log's next complete lines, `text`. */
export function logMarksAfter(state: LogMarks, text: string): LogMarks {
  const found: string[] = []
  let line = state.lines
  for (const l of text.split('\n')) {
    line += 1
    for (const m of l.matchAll(new RegExp(LOG_MARKS, 'g'))) found.push(`${line}:${m[0]}`)
  }
  const marks = found.length >= LOG_MARK_LINES ? found.slice(-LOG_MARK_LINES) : [...state.marks, ...found].slice(-LOG_MARK_LINES)
  return { lines: line, marks }
}

/** The marks as `logEventsOf` reads them. */
export const logMarksText = (state: LogMarks): string => state.marks.join('\n')

/** One event of a run's log that the phase fill reads, in log order. */
export type LogEvent =
  | { kind: 'use'; id: string; name: string; detail: string; skill: string; args: string; nested: boolean }
  | { kind: 'task'; step: 'started' | 'progress' | 'notification'; id: string; agent: boolean }
  | { kind: 'result'; id: string }

/**
 * The events in `grep -noE LOG_MARKS` output, in log order. The marks of one
 * log line describe one event, so they are read together: an input or a
 * Skill's args belongs to the tool call before it on the line, a task type
 * to the task, and a parent id nests every tool call on the line. A line
 * that is no mark, such as one `tail` cut, is skipped.
 */
export function logEventsOf(marks: string): LogEvent[] {
  const lines = new Map<string, string[]>()
  for (const line of marks.split('\n')) {
    const m = /^(\d+):(.*)$/.exec(line)
    if (m) (lines.get(m[1] ?? '') ?? lines.set(m[1] ?? '', []).get(m[1] ?? ''))?.push(m[2] ?? '')
  }
  const out: LogEvent[] = []
  for (const group of lines.values()) {
    const nested = group.some(g => g.startsWith('"parent_tool_use_id":'))
    const agent = group.some(g => g === '"task_type":"local_agent"')
    let use: Extract<LogEvent, { kind: 'use' }> | null = null
    for (const g of group) {
      const call = /^"type":"tool_use","id":"([^"]+)","name":"([^"]+)"$/.exec(g)
      const input = /^"input":\{"([a-z_]+)":"(.*)$/.exec(g)
      const skill = /^"skill":"([^"]+)"(?:,"args":"(.*))?$/.exec(g)
      const task = /^"subtype":"task_(started|progress|notification)",.*"tool_use_id":"([^"]+)"$/.exec(g)
      const result = /^"tool_use_id":"([^"]+)","type":"tool_result"$/.exec(g)
      if (call) {
        use = { kind: 'use', id: call[1] ?? '', name: call[2] ?? '', detail: '', skill: '', args: '', nested }
        out.push(use)
      } else if (input && use !== null) {
        use.detail = input[2] ?? ''
      } else if (skill && use !== null) {
        use.skill = skill[1] ?? ''
        use.args = skill[2] ?? ''
      } else if (task) {
        const step = task[1] as 'started' | 'progress' | 'notification'
        out.push({ kind: 'task', step, id: task[2] ?? '', agent: step === 'started' && agent })
      } else if (result) out.push({ kind: 'result', id: result[1] ?? '' })
    }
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
