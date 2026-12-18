// The failing card: what `scripts/check-report.mjs` prints, read strictly, and
// the card's rows as data. The script owns the windows, the ranking and the
// times; this module works out none of them.

import type { CheckKind, CheckReport, CheckRow, Checks, CheckWindow } from '../types'
import { isInt, isObject, jsonObject, num, str, wholeList } from './board'
import { BLANK, gap, lengthOf, span } from './build-loop'
import type { LoopRow, LoopSpan } from './build-loop'
import { sittingOf } from './run-name'
import { clockFace, dayOf, hoursMinutes, monthDay, parseMs } from './times'

// The version of the report this board reads.
const CHECK_REPORT_VERSION = 1

/** Text from a ledger with each control character as a space, so none reaches the terminal. */
const clean = (text: string): string => text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')

/** `v` as text of at least one character, cleaned, else null. */
const nameOf = (v: unknown): string | null => clean(str(v)) || null

function checkRow(x: Record<string, unknown>): CheckRow | null {
  const { kind, reds, branches } = x
  const name = nameOf(x.name)
  const minutes = num(x.minutes)
  if ((kind !== 'file' && kind !== 'stage') || name === null || !isInt(reds) || minutes === null) return null
  if (!Array.isArray(branches) || !branches.every(b => typeof b === 'string')) return null
  return { kind, name, reds, minutes, branches: branches.map(clean) }
}

function checkWindow(v: unknown): CheckWindow | null {
  if (!isObject(v)) return null
  const rows = wholeList(v.rows, checkRow)
  const unattributed = num(v.unattributed)
  return rows === null || unattributed === null ? null : { rows, unattributed }
}

function offendersOf(v: unknown): CheckReport['offenders'] {
  const [five, thirty] = isObject(v) ? [checkWindow(v['5']), checkWindow(v['30'])] : [null, null]
  return five === null || thirty === null ? null : { 5: five, 30: thirty }
}

/** One kind's median per window, or null when a window is missing or holds runs and no median. */
function mediansOf(v: unknown): (number | 'no runs')[] | null {
  if (!isObject(v)) return null
  const medians = ['1', '5', '30'].map(days => {
    const w = v[days]
    if (!isObject(w) || !isInt(w.count)) return null
    return w.count === 0 ? 'no runs' : num(w.median_seconds)
  })
  return medians.every(m => m !== null) ? medians : null
}

/**
 * The report `scripts/check-report.mjs` prints: `newer` for an integer version
 * the board does not know, `unknown` for any other text that is not version 1
 * of it. A part that is missing, null or malformed reads as null, so it is
 * never taken for a quiet one.
 */
export function checksOf(text: string): Checks['report'] {
  const d = jsonObject(text)
  if (d === null) return 'unknown'
  if (d.version !== CHECK_REPORT_VERSION) return isInt(d.version) ? 'newer' : 'unknown'
  const times = isObject(d.times) ? d.times : {}
  return {
    atMs: parseMs(d.at),
    offenders: offendersOf(d.offenders),
    flaky: wholeList(isObject(d.flaky) ? d.flaky['5'] : null, x => {
      const file = nameOf(x.file)
      return file === null || !isInt(x.runs) ? null : { file, runs: x.runs }
    }),
    times: {
      cycle_focus: mediansOf(times.cycle_focus),
      cycle_full: mediansOf(times.cycle_full),
      push_contracts: mediansOf(times.push_contracts),
      push_no_contracts: mediansOf(times.push_no_contracts),
    },
  }
}

// ---------- the card ----------

// The room of a card in a pane of 100 columns, from which it spreads out.
const WIDE_CELLS = 96
// What the header's Button draws before its children, `f: `.
const HOTKEY_CELLS = 3
// How many rows each window gives the card, and how many flaky files it names.
const FIVE_DAY_ROWS = 5
const THIRTY_DAY_ROWS = 3
const FLAKY_ROWS = 3
// A wide card's column widths, and a narrow card's for the times.
const WIDE_FAILING_CELLS = 30
const WIDE_TIME_CELLS = 25
const TIME_CELLS = 8
const LABEL_CELLS = 20
// A window that does not hold a row: its dot sits in the column's fourth cell from the end.
const DOT = '·   '
const NO_FILE = '+ no file'
const NO_FILE_LONG = '+ red runs that name no file'

// Each kind of run the card times, in order, by its label.
const KIND_LABEL: Record<CheckKind, string> = {
  cycle_focus: 'cycle, focused',
  cycle_full: 'cycle, full',
  push_contracts: 'push, all tests',
  push_no_contracts: 'push, no tool tests',
}

const line = (...left: LoopSpan[]): LoopRow => ({ left })
const UNKNOWN = line(span('unknown', 'dim'))
const twoDigits = (n: number): string => String(n).padStart(2, '0')
const minutesText = (minutes: number): string => hoursMinutes(Math.round(minutes))
const cutEnd = (text: string, room: number): string => (text.length <= room ? text : room <= 0 ? '' : `${text.slice(0, room - 1)}…`)
const cutStart = (text: string, room: number): string => (text.length <= room ? text : room <= 0 ? '' : `…${text.slice(text.length - room + 1)}`)

/** A path's bare name: no folder, and no `.test.ts` or other extension. */
function fileName(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1)
  return base.replace(/(\.(test|spec))?\.[a-z]+$/i, '') || base
}

/** A branch as a row names it: its sitting, else the branch whole. An `s` after a letter names no sitting. */
function branchLabel(branch: string): string {
  const named = /(?<![A-Za-z])s\d+-[^/]+/.exec(branch)?.[0]
  return named === undefined ? branch : sittingOf(named).sitting
}

/** A failing row: its bare name or its command, the one branch it failed on, and each window's count of it. */
type Failing = { name: string; isFile: boolean; branch: string | null; windows: (CheckRow | undefined)[] }

/** The rows the card draws: the last 5 days' first rows by fail count, then the last 30 days' first rows not drawn yet. */
function failingRows(offenders: NonNullable<CheckReport['offenders']>): Failing[] {
  const isSame = (a: CheckRow) => (b: CheckRow): boolean => a.kind === b.kind && a.name === b.name
  const five = offenders[5].rows.slice(0, FIVE_DAY_ROWS).sort((a, b) => b.reds - a.reds || b.minutes - a.minutes)
  const thirty = offenders[30].rows.slice(0, THIRTY_DAY_ROWS).filter(r => !five.some(isSame(r)))
  return [...five, ...thirty].map(r => {
    const windows = [offenders[5], offenders[30]].map(w => w.rows.find(isSame(r)))
    const [branch, ...others] = new Set(windows.flatMap(w => w?.branches ?? []))
    const isFile = r.kind === 'file'
    return {
      name: isFile ? fileName(r.name) : r.name,
      isFile,
      branch: branch === undefined || others.length > 0 || branch === 'HEAD' ? null : branchLabel(branch),
      windows,
    }
  })
}

/** A name cut to `room`: a file loses its start, a command its end. */
const cutName = (row: Failing, room: number): string => (row.isFile ? cutStart(row.name, room) : cutEnd(row.name, room))

/** `left`, then each span with its last cell at its end column. */
function endingAt(left: readonly LoopSpan[], ...cells: [LoopSpan, number][]): LoopRow {
  const out = [...left]
  for (const [s, end] of cells) out.push(gap(end - lengthOf(out) - s.text.length), s)
  return { left: out }
}

/** Whether a report that was read holds no red run at all. */
const isQuiet = ({ 5: five, 30: thirty }: NonNullable<CheckReport['offenders']>): boolean =>
  [five, thirty].every(w => w.rows.length === 0 && w.unattributed === 0)

const QUIET = 'nothing failed in 30 days'

/** The failing rows under their headings, then the minutes that name no file. No figure is cut: the name gives way. */
function failingLines(offenders: CheckReport['offenders'], room: number): LoopRow[] {
  if (offenders === null) return [UNKNOWN]
  if (isQuiet(offenders)) return [line(span(QUIET, 'closed'))]
  const isWide = room >= WIDE_CELLS
  const rows = failingRows(offenders)
  const figure = (r: CheckRow | undefined): string => (r === undefined ? DOT : `${minutesText(r.minutes)} x ${twoDigits(r.reds)}`)
  const columns = [offenders[5], offenders[30]].map((w, i) => {
    const heading = `${isWide ? 'last ' : ''}${i === 0 ? 5 : 30} days`
    const figures = rows.map(r => figure(r.windows[i]))
    const noFile = minutesText(w.unattributed)
    return { heading, figures, noFile, cells: isWide ? WIDE_FAILING_CELLS : 2 + Math.max(...[heading, noFile, ...figures].map(t => t.length)) }
  })
  const ends = [room - (columns[1]?.cells ?? 0), room]
  // A row: `left` fits the cells up to two before its first figure.
  const row = (texts: string[], tone: (text: string) => LoopSpan, left: (cells: number) => LoopSpan[]): LoopRow =>
    endingAt(left((ends[0] ?? 0) - (texts[0]?.length ?? 0) - 2), ...texts.map((t, i): [LoopSpan, number] => [tone(t), ends[i] ?? 0]))
  const dim = (text: string): LoopSpan => span(text, 'dim')
  return [
    row(columns.map(c => c.heading), dim, () => []),
    ...rows.map((r, at) =>
      row(
        columns.map(c => c.figures[at] ?? DOT),
        text => (text === DOT ? span(text, 'line') : span(text, 'live', true)),
        cells => {
          const name = cutName(r, cells)
          const branch = r.branch === null ? '' : cutEnd(r.branch, cells - name.length - 2)
          return [span(name, 'text'), ...(branch === '' ? [] : [gap(2), dim(branch)])]
        },
      ),
    ),
    row(columns.map(c => c.noFile), dim, cells => [dim(NO_FILE_LONG.length <= cells ? NO_FILE_LONG : NO_FILE)]),
  ]
}

/** How long each kind of run takes: its median over each window. */
function timeLines(times: CheckReport['times'], room: number): LoopRow[] {
  const isWide = room >= WIDE_CELLS
  const cells = isWide ? WIDE_TIME_CELLS : TIME_CELLS
  const ends = [room - 2 * cells, room - cells, room]
  const across = (left: LoopSpan[], spans: LoopSpan[]): LoopRow => endingAt(left, ...spans.map((s, i): [LoopSpan, number] => [s, ends[i] ?? room]))
  const title = [span('how long', 'text', true), span(' · median', 'faint')]
  const headings = ['24 hours', '5 days', '30 days'].map(h => span(isWide ? `last ${h}` : h, 'dim'))
  return [
    ...(isWide ? [across(title, headings)] : [line(...title), across([], headings)]),
    ...(Object.keys(KIND_LABEL) as CheckKind[]).map(kind => {
      const label = span(KIND_LABEL[kind].padEnd(LABEL_CELLS), 'sub')
      const medians = times[kind]
      if (medians === null) return line(label, ...UNKNOWN.left)
      return across([label], medians.map(m => (m === 'no runs' ? span('0 runs', 'dim') : span(clockFace(Math.round(m)), 'text'))))
    }),
  ]
}

/** The files that failed and then passed a rerun: on one line when the card is wide and they fit, else a line each. */
function flakyLines(flaky: CheckReport['flaky'], room: number): LoopRow[] {
  const title = line(span('flaky runs', 'text', true), span(' · last 5 days', 'faint'))
  if (flaky === null) return [title, UNKNOWN]
  if (flaky.length === 0) return [title, line(span('no flaky file', 'closed'))]
  const files = flaky.slice(0, FLAKY_ROWS).map(f => ({ name: fileName(f.file), runs: twoDigits(f.runs) }))
  const together = files.flatMap((f, i) => [...(i === 0 ? [] : [span(', ', 'text')]), span(`x${f.runs}`, 'warn'), span(` ${f.name}`, 'text')])
  if (room >= WIDE_CELLS && lengthOf(together) <= room) return [title, { left: together }]
  return [
    title,
    ...files.map(f => {
      const count = `x ${f.runs}`
      return line(span(count, 'warn'), span(` ${cutStart(f.name, room - count.length - 1)}`, 'text'))
    }),
  ]
}

/** What a report that could not be read draws in place of the whole card. */
const unreadWords = (report: 'unknown' | 'newer'): string => (report === 'newer' ? 'unknown · newer report' : 'unknown')

/** The one line a folded card keeps, in `room` cells: the first row's name and first count, or what the card draws in place of rows. */
function foldedWords(report: Checks['report'], room: number): string {
  if (typeof report === 'string') return cutEnd(unreadWords(report), room)
  if (report.offenders === null) return cutEnd('unknown', room)
  const first = failingRows(report.offenders)[0]
  if (first === undefined) return cutEnd(isQuiet(report.offenders) ? QUIET : NO_FILE, room)
  const count = ` x ${twoDigits(first.windows.find(w => w !== undefined)?.reds ?? 0)}`
  return `${cutName(first, room - count.length)}${count}`
}

/**
 * The failing card's rows, its header first, in `room` cells at the time `now`.
 * A folded card is its header alone. The header names the report's local day
 * only when that day is before `now`'s.
 */
export function checksLines({ report, offset }: Checks, now: number, room: number, isFolded: boolean): LoopRow[] {
  const atMs = typeof report === 'string' ? null : report.atMs
  const isStale = atMs !== null && dayOf(atMs, offset) < dayOf(now, offset)
  const title = [
    span(isFolded ? '▸ ' : '▾ ', 'faint'),
    span('failing', 'head', true),
    ...(isStale ? [span(` · from ${monthDay(atMs, offset)}`, 'dim')] : []),
  ]
  if (isFolded) return [line(...title, gap(2), span(foldedWords(report, room - HOTKEY_CELLS - lengthOf(title) - 2), 'faint'))]
  if (typeof report === 'string') return [line(...title), line(span(unreadWords(report), 'dim'))]
  return [line(...title), ...failingLines(report.offenders, room), BLANK, ...timeLines(report.times, room), BLANK, ...flakyLines(report.flaky, room)]
}
