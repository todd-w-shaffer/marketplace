// The build loop: what its newest run's `pieces.json` says, and the rows its card draws.
// The header of scripts/lib/build-pieces.mjs in the shootsfilm repo states the file.
// Everything here is pure; register.tsx reads the files and paints the rows.
import type { BuildLoop, BuildPiece } from '../types'
import { clipLabel, isObject, jsonObject, money, runStartedMs, wholeList } from './board'
import { hoursMinutes, parseMs } from './times'

// Past this many rows of pieces the oldest that landed fold into one.
const PIECES_SHOWN = 10
// The clicks, time and cost columns.
const COLUMNS = { clicks: 6, time: 6, last: 9 }
// The states of a piece that a session or a check has in hand.
const IN_WORK: readonly string[] = ['building', 'checking', 'mending', 'landing']

/** The build loop's folder: status.json names the architecture loop's, and the build loop's is beside it. */
export const buildLoopDir = (archloopLogDir: string): string => `${archloopLogDir.replace(/\/+$/, '').replace(/[^/]*$/, '')}shootsfilm-pageloop`

// ---------- pieces.json ----------

type Item = { state: string; of: string }
type Piece = BuildPiece & { of: string; isFinal: boolean; lastMs: number }
type PiecesFile = { args: string[]; state: string; reason: string; at: Record<string, number>; waits: number; aside: Item[]; pieces: Piece[]; closes: Piece[] }

const words = (v: unknown): string => (typeof v === 'string' ? v : '')

/** The times of an `at` object that parse, by state. */
const timesOf = (v: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(isObject(v) ? v : {}).flatMap(([state, at]) => { const ms = parseMs(at); return ms === null ? [] : [[state, ms]] }))

function pieceOf(v: Record<string, unknown>): Piece | null {
  const items = wholeList(v.items, i => (typeof i.state === 'string' ? i.state : null))
  if (items === null || typeof v.state !== 'string') return null
  const at = timesOf(v.at)
  return {
    label: String(v.number ?? ''),
    name: words(v.name),
    of: words(v.of),
    state: v.state,
    // A fault nobody could see is not done, so its piece never reads as full.
    done: items.filter(s => s === 'passing' || s === 'fixed').length,
    all: items.length,
    startMs: at.building ?? null,
    endMs: v.state === 'landed' || v.state === 'aside' ? (at[v.state] ?? null) : null,
    cost: typeof v.cost === 'number' ? v.cost : null,
    isCostWhole: v.costUnknown !== true,
    isFinal: v.final === true,
    lastMs: Math.max(0, ...Object.values(at)),
  }
}

/** `pieces.json` as the card needs it, or null when the board cannot read it whole. */
function piecesFile(text: string): PiecesFile | null {
  const run = jsonObject(text)
  if (run === null || typeof run.state !== 'string') return null
  const pieces = wholeList(run.pieces, pieceOf)
  const closes = wholeList(run.closes, pieceOf)
  const aside = wholeList(run.aside, (a): Item => ({ state: 'aside', of: words(a.of) }))
  if (pieces === null || closes === null || aside === null || !Array.isArray(run.args)) return null
  return {
    args: run.args.filter(a => typeof a === 'string'),
    state: run.state,
    reason: words(run.reason),
    at: timesOf(run.at),
    waits: typeof run.waits === 'number' ? run.waits : 0,
    aside,
    pieces,
    closes,
  }
}

const isOver = (p: BuildPiece): boolean => p.state === 'landed' || p.state === 'aside'

/** What the run works on now: the `of` of the first piece that is not over, else the next one the launch names, else the last. */
function workOf(file: PiecesFile, isLive: boolean): string {
  const works = file.args.includes('--faults') ? file.args.slice(file.args.indexOf('--faults') + 1) : file.args.filter(a => !a.startsWith('--'))
  const open = file.pieces.find(p => !isOver(p))
  if (open !== undefined) return open.of
  // The launch's order, because an item that a map put aside says nothing of when. A slice whose rows all pass gets no piece.
  const last = Math.max(-1, ...[...file.pieces, ...file.aside].map(p => works.indexOf(p.of)))
  return (isLive && file.state !== 'closing' ? works[last + 1] : undefined) ?? works[Math.max(0, last)] ?? ''
}

/** What register.tsx read for the newest run's folder. */
export type BuildLoopInput = {
  /** The run folder's name. */
  name: string
  /** The text of `pieces.json`. */
  pieces: string
  /** The text of `costs`: a line for each session, its dollars or `unknown`. */
  costs: string
  /** Whether the lock names a live process and this is the run it works on. */
  isLive: boolean
  now: number
  /** The names in the run's `start` folder while the check of the page that it opens with runs, else null. */
  start?: readonly string[] | null
}

/** The slices whose first check ended, of all that it reads: a `.log` each, then its `.log.exit`. A second try moves the first log to `<slice>-1.log`. */
function firstCheckOf(names: readonly string[]): { done: number; all: number } {
  const slices = names.filter(n => n.endsWith('.log') && !/-\d+\.log$/.test(n))
  return { done: slices.filter(n => names.includes(`${n}.exit`)).length, all: slices.length }
}

/** Whether a run folder's `pieces.json` is a dry run's, which builds nothing. */
export const isDryRun = (pieces: string): boolean => piecesFile(pieces)?.args.includes('--dry-run') === true

/** What the sessions of a run cost, and whether each one's cost is known. */
function costsOf(text: string): Pick<BuildLoop, 'cost' | 'isCostWhole'> {
  const lines = text.split('\n').filter(l => l.trim() !== '')
  const known = lines.map(Number).filter(Number.isFinite)
  return { cost: known.reduce((n, c) => n + c, 0), isCostWhole: known.length === lines.length }
}

/** The loop as its card draws it. A `pieces.json` that could not be read leaves the header its clock and its cost. */
export function buildLoopOf({ name, pieces: text, costs, isLive, now, start = null }: BuildLoopInput): BuildLoop {
  const file = piecesFile(text)
  const startedMs = runStartedMs(name) ?? now
  const spent = costsOf(costs)
  if (file === null) {
    return { work: '', isFaults: false, state: isLive ? 'running' : 'unread', reason: '', startedMs, endedMs: null, ...spent, done: 0, all: 0, pieces: null, close: null, firstCheck: null, waits: 0 }
  }
  // A loop that stopped keeps its lock while a close of the record alone runs. Any other live lock beats an end that an
  // earlier launch of the same run wrote.
  const isRecording = file.state === 'stopped' && file.closes.some(c => !c.isFinal && !isOver(c))
  const state = isLive && !isRecording ? 'running' : file.state === 'ended' ? 'finished' : file.state === 'stopped' ? 'stopped' : 'gone'
  const work = workOf(file, isLive)
  const pieces = file.pieces.filter(p => p.of === work)
  const times = [...Object.values(file.at), ...[...file.pieces, ...file.closes].map(p => p.lastMs)]
  const endedMs = state === 'running' ? null : ((state === 'finished' ? file.at.ended : state === 'stopped' ? file.at.stopped : undefined) ?? Math.max(startedMs, ...times))
  return {
    work,
    isFaults: work.endsWith('.md'),
    state,
    reason: file.reason,
    startedMs,
    endedMs,
    ...spent,
    done: pieces.filter(p => p.state === 'landed').reduce((n, p) => n + p.done, 0),
    all: pieces.reduce((n, p) => n + p.all, 0) + file.aside.filter(a => a.of === work).length,
    pieces,
    close: file.closes.findLast(c => c.isFinal) ?? null,
    firstCheck: start === null ? null : firstCheckOf(start),
    waits: file.waits,
  }
}

// ---------- the card ----------

/** What a span of a row means; register.tsx gives each its colour. `head` is a card's own name, and `work` what the loop has in hand. */
export type LoopTone = 'head' | 'text' | 'sub' | 'dim' | 'faint' | 'line' | 'closed' | 'work' | 'live' | 'warn' | 'stop'
export type LoopSpan = { text: string; tone: LoopTone; bold?: boolean }
/** One line of the card: `right` ends at the card's edge. */
export type LoopRow = { left: LoopSpan[]; right?: LoopSpan[] }

export const span = (text: string, tone: LoopTone, bold = false): LoopSpan => (bold ? { text, tone, bold } : { text, tone })
export const gap = (cells: number): LoopSpan => span(' '.repeat(Math.max(0, cells)), 'dim')
export const lengthOf = (spans: readonly LoopSpan[]): number => spans.reduce((n, s) => n + s.text.length, 0)
export const BLANK: LoopRow = { left: [] }
const minutesOf = (ms: number): string => hoursMinutes(Math.max(0, Math.floor(ms / 60_000)))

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

const wrapped = (text: string, tone: LoopTone, width: number): LoopRow[] => wrapWords(text, width).map(line => ({ left: [span(line, tone)] }))

/** What the run builds: `Edit layer` for a slice, `13 faults` for a list, and `faults` before its map counts them. */
function workName(loop: BuildLoop): string {
  if (loop.isFaults) return loop.all === 0 ? 'faults' : `${loop.all} faults`
  const name = loop.work.replaceAll('-', ' ')
  return `${name.slice(0, 1).toUpperCase()}${name.slice(1)}`
}

/** The header: its mark and what the run builds at the left, its clock and its cost at the right. The left gives way first. */
function headRow(loop: BuildLoop, now: number, width: number, isFolded: boolean): LoopRow {
  const isDown = loop.state === 'stopped' || loop.state === 'gone'
  const mark = isDown ? span('✗ ', 'stop') : loop.state === 'finished' ? span('● ', 'closed') : span('◐ ', 'work')
  const end = loop.endedMs ?? (loop.state === 'running' ? now : null)
  const right = [span([...(end === null ? [] : [minutesOf(end - loop.startedMs)]), costText(loop)].join(' · '), 'text')]
  const title = [mark, span('page loop', 'text', true)]
  const count = `${loop.done} of ${loop.all}`
  const name = !isFolded || loop.all === 0 ? workName(loop) : loop.isFaults ? `${count} faults` : `${workName(loop)} · ${count}`
  const room = width - lengthOf(title) - lengthOf(right) - 3
  return { left: name === '' || room < 2 ? title : [...title, span(` ${clipLabel(name, Math.min(name.length, room)).trimEnd()}`, 'sub')], right }
}

/** The items that are live of all of them, on one bar. It is full only when every one is. */
function barRow(loop: BuildLoop, width: number): LoopRow {
  const label = (loop.isFaults ? 'faults' : 'clicks').padEnd(8)
  const count = `  ${loop.done} of ${loop.all}`
  const size = Math.max(1, width - label.length - count.length)
  const full = loop.done === loop.all ? size : Math.min(size - 1, Math.round((loop.done / loop.all) * size))
  return { left: [span(label, 'sub'), span('⣿'.repeat(full), 'closed'), span('⣀'.repeat(size - full), 'line'), span(count, 'text')] }
}

const costText = (p: Pick<BuildPiece, 'cost' | 'isCostWhole'>): string => (p.cost === null ? '—' : `${money(p.cost)}${p.isCostWhole ? '' : '+'}`)

/** The pieces, oldest first, then the last review. */
function pieceRows(loop: BuildLoop, pieces: readonly BuildPiece[], now: number, width: number): LoopRow[] {
  const end = loop.endedMs ?? now
  const landed = pieces.filter(p => p.state === 'landed')
  const old = pieces.length > PIECES_SHOWN ? landed.slice(0, pieces.length - PIECES_SHOWN + 1) : []
  const shown = pieces.filter(p => !old.includes(p))
  const msOf = (p: BuildPiece): number | null => (p.startMs === null ? null : (p.endMs ?? end) - p.startMs)
  const sum = (of: (p: BuildPiece) => number): number => old.reduce((n, p) => n + of(p), 0)
  const oldMs = sum(p => msOf(p) ?? 0)
  // A number of two digits needs a cell more, which the names give up.
  const markW = Math.max(3, ...shown.map(p => p.label.length + 2))
  // So does a time of ten hours, which keeps a space before it.
  const timeW = Math.max(COLUMNS.time, ...[oldMs, ...[...shown, ...(loop.close === null ? [] : [loop.close])].map(p => msOf(p) ?? 0)].map(ms => minutesOf(ms).length + 1))
  const nameW = Math.max(4, width - markW - COLUMNS.clicks - timeW - COLUMNS.last)
  type Cells = { mark: string; name: string; clicks: string; ms: number | null; last: string }
  type Tones = { mark: LoopTone; name: LoopTone; clicks: LoopTone; last: LoopTone }
  const row = (c: Cells, t: Tones): LoopRow => ({
    left: [
      span(c.mark.padEnd(markW), t.mark),
      span(clipLabel(c.name, nameW), t.name),
      span(c.clicks.padStart(COLUMNS.clicks), t.clicks),
      span((c.ms === null ? '' : minutesOf(c.ms)).padStart(timeW), 'sub'),
      span(c.last.padStart(COLUMNS.last), t.last),
    ],
  })
  const all = (tone: LoopTone): Tones => ({ mark: tone, name: tone, clicks: tone, last: tone })
  const clicksOf = (done: number, of: number): string => (done === of ? String(of) : `${done}/${of}`)
  const landedTones = (done: number, of: number): Tones => ({ mark: 'sub', name: 'sub', clicks: done === of ? 'closed' : 'warn', last: 'text' })
  const isDown = loop.state !== 'running'
  // A piece in hand when the loop went down is where it broke off.
  const workTone: LoopTone = isDown ? 'stop' : 'work'
  const workMark = isDown ? '✗' : '▸'
  const rows: LoopRow[] = []
  if (old.length > 0) {
    const [done, of] = [sum(p => p.done), sum(p => p.all)]
    const cost = { cost: sum(p => p.cost ?? 0), isCostWhole: old.every(p => p.isCostWhole && p.cost !== null) }
    rows.push(row({ mark: '', name: `${old.length} earlier pieces`, clicks: clicksOf(done, of), ms: oldMs, last: costText(cost) }, landedTones(done, of)))
  }
  for (const p of shown) {
    const cells = { mark: p.label, name: p.name, clicks: `${p.done}/${p.all}`, ms: msOf(p), last: p.state }
    if (p.state === 'landed') rows.push(row({ ...cells, clicks: clicksOf(p.done, p.all), last: costText(p) }, landedTones(p.done, p.all)))
    else if (p.state === 'aside') rows.push(row(cells, all('warn')))
    else if (p.state === 'waiting') rows.push(row({ ...cells, clicks: String(p.all) }, all('dim')))
    // A state the board does not know draws its own word, with no claim that the piece is in hand.
    else if (!IN_WORK.includes(p.state)) rows.push(row(cells, all('sub')))
    else rows.push(row({ ...cells, mark: `${workMark}${p.label}` }, all(workTone)))
  }
  const { close } = loop
  // A close of the record alone reviews nothing.
  const closing = close !== null && close.all === 1 ? 'the record' : 'the last review'
  const none = { clicks: '', last: '' }
  if (close === null || close.state === 'waiting') {
    if (loop.state === 'running') rows.push({ left: [span('○'.padEnd(markW), 'dim'), span(closing, 'dim')] })
  } else if (close.state === 'landed') rows.push(row({ ...none, mark: '', name: closing, ms: msOf(close), last: costText(close) }, landedTones(1, 1)))
  else if (IN_WORK.includes(close.state)) rows.push(row({ ...none, mark: workMark, name: closing, ms: msOf(close) }, all(workTone)))
  else rows.push(row({ ...none, mark: '', name: closing, ms: msOf(close), last: close.state }, all('warn')))
  return rows
}

/** What a run with no pieces does: it checks the page as it stands, which can take an hour, then cuts the work into pieces. */
const openingWords = ({ firstCheck }: BuildLoop): string =>
  firstCheck === null ? 'cutting the pieces' : `checking the page before it starts${firstCheck.all === 0 ? '' : `, ${firstCheck.done} of ${firstCheck.all}`}`

/** How the run ended, in plain words, and what waits on Todd. */
function footRows(loop: BuildLoop, now: number, width: number): LoopRow[] {
  const ago = `${minutesOf(now - (loop.endedMs ?? now))} ago`
  const waits = loop.waits === 0 ? span('nothing waits on you', 'dim') : span(`${loop.waits} ${loop.waits === 1 ? 'waits' : 'wait'} on you`, 'stop', true)
  if (loop.state === 'finished') return [{ left: [span(`finished ${ago} · `, 'dim'), waits] }]
  if (loop.state === 'running') return [{ left: [waits] }]
  const why = loop.state === 'gone' ? `the loop is gone, and wrote no end. Its last step was ${ago}` : `stopped ${ago}: ${loop.reason === '' ? 'it gave no reason' : loop.reason}`
  return [...wrapped(why, 'text', width), { left: [waits] }]
}

/**
 * The card's lines in `width` cells, its header first: the bar of the items
 * that are live, a row for each piece, the last review, and what waits on
 * Todd. A folded card is its header alone, with the count of live items.
 */
export function buildLoopRows(loop: BuildLoop, now: number, width: number, isFolded = false): LoopRow[] {
  const head = headRow(loop, now, width, isFolded)
  if (isFolded) return [head]
  if (loop.pieces === null) return [head, BLANK, ...wrapped('pieces.json could not be read', 'warn', width)]
  const rows = [head]
  if (loop.all > 0) rows.push(BLANK, barRow(loop, width))
  if (loop.pieces.length > 0) {
    const titles = `${(loop.isFaults ? 'faults' : 'clicks').padStart(COLUMNS.clicks)}${'time'.padStart(COLUMNS.time)}${'cost'.padStart(COLUMNS.last)}`
    rows.push(BLANK, { left: [span(`${'   piece'.padEnd(width - titles.length)}${titles}`, 'dim')] }, ...pieceRows(loop, loop.pieces, now, width))
  } else if (loop.all > 0) rows.push(BLANK, ...pieceRows(loop, [], now, width))
  else if (loop.state === 'running') rows.push(BLANK, { left: [span(openingWords(loop), 'work')] })
  return [...rows, BLANK, ...footRows(loop, now, width)]
}
