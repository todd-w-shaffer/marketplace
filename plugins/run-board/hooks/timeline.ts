import type { BarTone, Block, Deck, Run, SittingState, Timeline, TimelineBar } from '../types'
import type { Ending, RawStatus, RecordRead, RunRecord, SlotSpan } from './board'
import { afterSittings } from './queue-model'
import { baseName, sittingOf } from './run-name'
import { elapsed, finishedAt, HOUR_MS, hour12, hoursMinutes, lineTimes, MINUTE_MS, offsetMinutes, TOTALS } from './times'

// The timeline card: `timelineOf` places each launch on its slot and projects
// the queue, and `laneRows`, `heldCells` and `axisCells` draw what it gives.
//
// A launch is read from status.json's slot fields and from its run record's
// launch spans, matched by their starts, because neither holds every launch.
// A relaunch that starts over empties the progress file, and with it the
// spans of the brief's earlier launches, which only status.json then holds. A
// new dispatcher empties status.json's finished list, and only the records
// hold the launches before it.

// The highest slot the board draws a lane for. The dispatcher runs a handful
// of slots, so a number past this one is a corrupt line, and the timeline
// builds one lane per slot up to the highest it sees.
const MAX_SLOT = 16

/** A slot number: a whole number from 1 to MAX_SLOT, else null. */
export const slotNumber = (v: number | null): number | null =>
  v !== null && Number.isInteger(v) && v >= 1 && v <= MAX_SLOT ? v : null

// The timeline's window: this far before now, and this far after.
export const TIMELINE_BACK_MS = 8 * HOUR_MS
export const TIMELINE_AHEAD_MS = 6 * HOUR_MS

// How far a record's `slot_taken` may sit from the stamp above its run's
// `slot:` line and still be the same launch: the launcher stamps the line a
// few seconds after the dispatcher takes the slot.
const SLOT_MATCH_MS = 5 * MINUTE_MS

/**
 * A record's launch spans, each slot a slot number. With `mtimeMs`, the
 * progress file's mtime for a run that is not running, a last span the record
 * leaves open ends there, stopped; without it the span stays open.
 */
function slotSpans(record: RunRecord | undefined, mtimeMs: number | null = null): SlotSpan[] {
  const out: SlotSpan[] = (record?.launchSpans ?? []).map(s => ({ ...s, slot: slotNumber(s.slot) }))
  const tail = out[out.length - 1]
  if (tail !== undefined && tail.endMs === null && mtimeMs !== null && mtimeMs > tail.startMs) out[out.length - 1] = { ...tail, endMs: mtimeMs, isLive: false }
  return out
}

/**
 * The span of a finished run that names no slot: its first stamp to its last
 * `finished:` line's, or, in a file with no stamps, its outcome's minutes
 * back from the file's mtime. Null when neither gives a span.
 */
function unslottedSpan(e: Ending): { startMs: number; endMs: number; isLive: boolean } | null {
  const { text: progress, mtimeMs } = e
  const { end } = e.record
  if (end === null) return null
  const stamps = lineTimes(progress).filter((t): t is number => t !== null)
  const first = stamps[0]
  if (first !== undefined) {
    const last = finishedAt(progress) ?? stamps[stamps.length - 1] ?? first
    return last > first ? { startMs: first, endMs: last, isLive: end.live } : null
  }
  const totals = TOTALS.exec(end.text)
  if (totals === null) return null
  return { startMs: mtimeMs - Number(totals[2]) * MINUTE_MS, endMs: mtimeMs, isLive: end.live }
}

const overlaps = (a: { startMs: number; endMs: number }, b: { startMs: number; endMs: number }): boolean =>
  a.startMs < b.endMs && b.startMs < a.endMs

/** `12a`, `2p`: an instant's local hour on a 12-hour face, in the offset `date +%z` prints. */
function hourLabel(localMs: number): string {
  const { hour, isPm } = hour12(localMs)
  return `${hour}${isPm ? 'p' : 'a'}`
}

/**
 * The timeline card: a lane per slot from 1 to the highest slot the board
 * sees, then `you` and `held`, from TIMELINE_BACK_MS before now to
 * TIMELINE_AHEAD_MS after.
 *
 * A running or finished record with slot fields spans `slot_taken` to
 * `slot_released`, or to now while a running record holds its slot. A
 * finished record with no `slot_released` ends where the span its
 * `slot_taken` matches ends, else at its progress file's mtime. A running
 * record whose `slot_taken` does not parse starts at the run's start. A run's
 * progress file adds a span for each stamped `slot: <k>` line that no record's
 * `slot_taken` matches, so a run the finished list dropped keeps its slot and a
 * relaunched run keeps its earlier launches. A finished run that names no slot
 * anywhere goes on the lowest slot free over its span, and is not drawn when
 * none is free.
 *
 * With a median, the running run is projected to its start plus the median,
 * or to now once it is over. Then each queued entry that nothing holds, in
 * entry order, and each unqueued `ready` brief, by sitting, takes the slot where
 * it can start soonest, the lower slot on a tie, no earlier than the
 * projected end of each `After:` sitting and of the run that holds it off
 * the same paths. A wait that is itself queued or a `ready` brief projects
 * first, whatever its entry. An `After:` sitting that is not
 * running, queued or on `origin/main` waits on nothing; one that is but has
 * no bar leaves the brief undrawn. Every sitting `sittingsOf` finds held
 * counts once toward `held`.
 */
export function timelineOf(input: {
  raw: RawStatus
  /** `raw.running` as buildBoard read it, in the same order. */
  running: readonly Pick<Run, 'startedMs'>[]
  /** Each running brief's record as the board read it. */
  records: Readonly<Record<string, RecordRead>>
  endings: readonly Ending[]
  blocks: readonly Block[]
  /** Each live sitting's state and waits, as `sittingsOf` gives them. */
  sittings: Readonly<Record<string, SittingState>>
  onDeck: readonly Deck[]
  /** RECENT's median run time in minutes, or null when no run is timed. */
  median: number | null
  now: number
  utcOffset: string
}): Timeline {
  const { raw, records, endings, blocks, sittings, onDeck, median, now } = input
  const startMs = now - TIMELINE_BACK_MS
  const endMs = now + TIMELINE_AHEAD_MS
  const medianMs = median === null ? null : median * MINUTE_MS
  const placed: { slot: number; bar: TimelineBar }[] = []
  const bar = (sitting: string, tone: BarTone, from: number, to: number, liveEndMs = to, isOverMedian = false): TimelineBar => ({
    sitting,
    tone,
    startMs: from,
    endMs: to,
    liveEndMs,
    isOverMedian,
  })
  type Unslotted = { sitting: string; tone: BarTone; startMs: number; endMs: number }
  const unslotted: Unslotted[] = []
  const ends = new Map<string, number>()
  let highest = 1

  // The launch stamps each record's slot fields account for, by run name.
  const recorded = new Map<string, number[]>()
  for (const r of [...raw.running, ...raw.finished]) {
    if (r.slot == null || r.slotTakenMs == null) continue
    const base = baseName(r.brief)
    recorded.set(base, [...(recorded.get(base) ?? []), r.slotTakenMs])
    highest = Math.max(highest, r.slot)
  }

  const isSameLaunch = (takenMs: number, span: SlotSpan): boolean => Math.abs(takenMs - span.startMs) <= SLOT_MATCH_MS

  raw.running.forEach((r, i) => {
    const { sitting } = sittingOf(r.brief)
    const read = records[r.brief]
    const spans = slotSpans(read?.kind === 'record' ? read.record : undefined).filter(s => s.slot !== null)
    const last = spans[spans.length - 1]
    // A run whose start does not parse starts at now, so it draws no bar.
    const started = input.running[i]?.startedMs ?? now
    const startedMs = started < now ? started : null
    // The launches before this one: each closed span that no record takes.
    // Without a record's slot, the file's last span is this launch.
    const taken = recorded.get(baseName(r.brief)) ?? []
    for (const s of spans) {
      if (s.slot === null || s.endMs === null || s.endMs <= s.startMs || (r.slot == null && s === last)) continue
      if (taken.some(t => isSameLaunch(t, s))) continue
      highest = Math.max(highest, s.slot)
      placed.push({ slot: s.slot, bar: bar(sitting, s.isLive ? 'live' : 'stopped', s.startMs, s.endMs) })
    }
    const slot = r.slot ?? last?.slot ?? null
    const from = r.slot != null ? (r.slotTakenMs ?? startedMs) : (last?.startMs ?? null)
    if (slot === null || from === null) {
      if (startedMs !== null) unslotted.push({ sitting, tone: 'running', startMs: startedMs, endMs: now })
      return
    }
    highest = Math.max(highest, slot)
    const released = r.slot != null ? (r.slotReleasedMs ?? null) : null
    const liveEnd = Math.max(from, released ?? now)
    const projected = medianMs === null || released !== null ? liveEnd : from + medianMs
    const isOver = projected <= now && medianMs !== null && released === null
    const end = isOver ? now : Math.max(liveEnd, projected)
    placed.push({ slot, bar: bar(sitting, 'running', from, end, liveEnd, isOver) })
    ends.set(sitting, end)
  })
  // Each ended run's launch spans, by run name, from its record.
  const spansOf = new Map(endings.map(e => [e.base, slotSpans(e.record, e.mtimeMs)] as const))
  // A finished record whose slot was never released, by run name: its progress file ends it.
  const unreleased = new Map<string, { slot: number; takenMs: number; tone: BarTone }[]>()
  for (const f of raw.finished) {
    if (f.slot == null || f.slotTakenMs == null) continue
    // The launch's own span in the record says whether it went live; a launch the record does not hold reads its own status fields.
    const takenMs = f.slotTakenMs
    const span = spansOf.get(baseName(f.brief))?.find(x => x.endMs !== null && isSameLaunch(takenMs, x))
    const tone: BarTone = (span?.isLive ?? (f.status === 0 && f.kind === null)) ? 'live' : 'stopped'
    if (f.slotReleasedMs == null) {
      const base = baseName(f.brief)
      unreleased.set(base, [...(unreleased.get(base) ?? []), { slot: f.slot, takenMs: f.slotTakenMs, tone }])
      continue
    }
    const to = Math.max(f.slotTakenMs, f.slotReleasedMs)
    placed.push({ slot: f.slot, bar: bar(sittingOf(f.brief).sitting, tone, f.slotTakenMs, to) })
  }
  for (const e of endings) {
    const { sitting } = sittingOf(e.base)
    const spans = slotSpans(e.record, e.mtimeMs).filter(s => s.slot !== null)
    for (const s of spans) highest = Math.max(highest, s.slot ?? 1)
    const taken = recorded.get(e.base) ?? []
    for (const s of spans) {
      if (s.slot === null || s.endMs === null || s.endMs <= s.startMs) continue
      if (taken.some(t => isSameLaunch(t, s))) continue
      placed.push({ slot: s.slot, bar: bar(sitting, s.isLive ? 'live' : 'stopped', s.startMs, s.endMs) })
    }
    // An unreleased record ends where the span it takes ends, else at the file's mtime.
    for (const u of unreleased.get(e.base) ?? []) {
      const to = spans.find(s => isSameLaunch(u.takenMs, s))?.endMs ?? e.mtimeMs
      if (to > u.takenMs) placed.push({ slot: u.slot, bar: bar(sitting, u.tone, u.takenMs, to) })
    }
    unreleased.delete(e.base)
    if (spans.length > 0 || recorded.has(e.base)) continue
    const span = unslottedSpan(e)
    if (span !== null) unslotted.push({ sitting, tone: span.isLive ? 'live' : 'stopped', startMs: span.startMs, endMs: span.endMs })
  }
  const slots = Array.from({ length: highest }, (_, i) => i + 1)
  for (const u of [...unslotted].sort((a, b) => a.startMs - b.startMs)) {
    const slot = slots.find(k => !placed.some(p => p.slot === k && overlaps(p.bar, u)))
    if (slot === undefined) continue
    placed.push({ slot, bar: bar(u.sitting, u.tone, u.startMs, u.endMs) })
    if (u.tone === 'running') ends.set(u.sitting, u.endMs)
  }

  const held = Object.values(sittings).filter(k => k.state === 'held').length

  if (medianMs !== null) {
    const free = new Map(slots.map(k => [k, now]))
    for (const p of placed) if (p.bar.tone === 'running') free.set(p.slot, Math.max(free.get(p.slot) ?? now, p.bar.endMs))
    const live = new Set([...Object.keys(sittings), ...onDeck.map(d => d.sitting)])
    type Pending = { sitting: string; after: readonly string[]; tone: BarTone }
    // A held or stuck sitting has no projected end and nothing after it projects.
    // An entry held off a run's paths starts no earlier than that run's end: the run is one of its waits.
    const pending: Pending[] = [
      ...[...raw.queued]
        .sort((a, b) => a.entry - b.entry)
        .map(q => sittingOf(q.brief).sitting)
        .flatMap(sitting => {
          const k = sittings[sitting]
          return k === undefined || k.state === 'held' || k.state === 'stuck' ? [] : [{ sitting, after: k.waits, tone: 'queued' as BarTone }]
        }),
      ...onDeck.filter(d => d.mode === 'ready').map(d => ({ sitting: d.sitting, after: afterSittings(d.after), tone: 'deck' as BarTone })),
    ]
    const bySitting = new Map<string, Pending>()
    for (const n of pending) if (!bySitting.has(n.sitting)) bySitting.set(n.sitting, n)
    const tried = new Set<string>()
    const project = (n: Pending) => {
      if (tried.has(n.sitting)) return
      tried.add(n.sitting)
      let ready = now
      for (const a of n.after) {
        if (a === n.sitting) continue
        const waited = bySitting.get(a)
        if (!ends.has(a) && waited !== undefined) project(waited)
        const end = ends.get(a)
        if (end !== undefined) ready = Math.max(ready, end)
        else if (live.has(a)) return
      }
      let best: { slot: number; at: number } | null = null
      for (const k of slots) {
        const at = Math.max(free.get(k) ?? now, ready)
        if (best === null || at < best.at) best = { slot: k, at }
      }
      if (best === null) return
      const end = best.at + medianMs
      placed.push({ slot: best.slot, bar: bar(n.sitting, n.tone, best.at, end) })
      free.set(best.slot, end)
      ends.set(n.sitting, end)
    }
    // Queue order, then each deck brief, except that a wait projects before what waits on it.
    for (const n of pending) project(n)
  }

  // The oldest decision stop, from its finish to now. A stopped node with no ending has no finish to draw from.
  const stops = blocks
    .flatMap(k => (k.kind === 'decision' && k.finishedMs !== null ? [{ sitting: k.sitting, sinceMs: k.finishedMs }] : []))
    .sort((a, b) => a.sinceMs - b.sinceMs)
  const oldest = stops[0]
  const you =
    oldest === undefined
      ? null
      : bar(`${oldest.sitting} ? ${elapsed(oldest.sinceMs, now)}${stops.length > 1 ? ` +${stops.length - 1}` : ''}`, 'stopped', oldest.sinceMs, now)

  const heldMs = medianMs === null ? null : held * medianMs
  const heldLabel = held === 0 ? '' : `${held} held${heldMs === null ? '' : ` · ~${hoursMinutes(heldMs / MINUTE_MS)}`}`

  const shift = (offsetMinutes(input.utcOffset) ?? 0) * MINUTE_MS
  const hours: Timeline['hours'] = []
  for (let local = Math.ceil((startMs + shift) / (2 * HOUR_MS)) * 2 * HOUR_MS; local - shift <= endMs; local += 2 * HOUR_MS) {
    hours.push({ ms: local - shift, label: hourLabel(local) })
  }

  const inWindow = (b: TimelineBar): boolean => b.endMs > startMs && b.startMs < endMs
  return {
    startMs,
    endMs,
    nowMs: now,
    hours,
    slots: slots.map(slot => ({
      slot,
      bars: placed
        .filter(p => p.slot === slot && inWindow(p.bar))
        .map(p => p.bar)
        .sort((a, b) => a.startMs - b.startMs),
    })),
    you,
    held: { label: heldLabel, count: held, ms: heldMs },
  }
}

/** One cell of a drawn timeline row: its glyph, what it stands for, and whether it is a name drawn on its bar. */
export type TimelineCell = { ch: string; tone: CellTone; isLabel: boolean }

/** A bar's tone, `ahead` for a running bar's projection, then the idle track, the now-line, `held` and an empty cell. */
export type CellTone = BarTone | 'ahead' | 'idle' | 'now' | 'held' | 'blank'

// The braille bit for the dot at column x (0-1) and row y (0-3) of a cell.
export const DOT_BIT = [
  [0x01, 0x02, 0x04, 0x40],
  [0x08, 0x10, 0x20, 0x80],
] as const

// The braille bits of a cell's left and right dot columns, all four dots each.
const LEFT_DOTS = DOT_BIT[0].reduce((a: number, b) => a | b, 0)
const RIGHT_DOTS = DOT_BIT[1].reduce((a: number, b) => a | b, 0)

/** Draws the now-line at cell `at` of `out` when the cell is on the track and `isFree`. */
function withNowLine(out: TimelineCell[], at: number, isFree = true): TimelineCell[] {
  if (at >= 0 && at < out.length && isFree) out[at] = { ch: '│', tone: 'now', isLabel: false }
  return out
}

/** The cell an instant falls in on a track `cells` wide, unclamped. */
const cellOf = (t: Timeline, ms: number, cells: number): number => Math.floor(((ms - t.startMs) / (t.endMs - t.startMs)) * cells)

/**
 * A lane's bars as `cells` braille cells, 2 dots each. A bar fills its dots
 * with `⣿` but its last, so neighbours stay apart; a running bar past the
 * median ends one cell past now. On a slot, a sitting's name is its last two
 * digits, so it fits the bar of a short run. A name replaces a bar's cells where it fits,
 * else follows the bar, else leads it, each with a cell between. On a slot, an
 * ended run's name beside its bar stays left of now, because past it the name
 * reads as a run in flight. A name with no room on the lane goes on a row
 * under it, at its bar's first cell, and takes a further row when that one is
 * full there. A bar clipped at the window start reads `◂ 77`. A slot's empty
 * cells are the idle track; the now-line takes the empty cell at now.
 */
export function laneRows(t: Timeline, bars: readonly TimelineBar[], cells: number, isSlot: boolean): TimelineCell[][] {
  const width = Math.max(0, Math.floor(cells))
  const dots = width * 2
  const span = Math.max(1, t.endMs - t.startMs)
  const dotOf = (ms: number): number => Math.floor(((ms - t.startMs) / span) * dots)
  const owner = new Array<number>(dots).fill(-1)
  const toneOf = new Array<CellTone>(dots).fill('blank')
  bars.forEach((b, i) => {
    const first = dotOf(b.startMs)
    const end = Math.max(first + 2, b.isOverMedian ? dotOf(t.nowMs) + 2 : dotOf(b.endMs))
    const liveEnd = dotOf(b.liveEndMs)
    for (let d = Math.max(0, first); d < Math.min(dots, end - 1); d++) {
      if (owner[d] !== -1) continue
      owner[d] = i
      toneOf[d] = b.tone === 'running' && d >= liveEnd ? 'ahead' : b.tone
    }
  })
  const cellOwner = new Array<number>(width).fill(-1)
  const out: TimelineCell[] = Array.from({ length: width }, (_, c) => {
    const left = owner[2 * c] ?? -1
    const right = owner[2 * c + 1] ?? -1
    const o = left !== -1 ? left : right
    if (o === -1) return isSlot ? { ch: '⣀', tone: 'idle', isLabel: false } : { ch: ' ', tone: 'blank', isLabel: false }
    cellOwner[c] = o
    const bits = (left === o ? LEFT_DOTS : 0) | (right === o ? RIGHT_DOTS : 0)
    return { ch: String.fromCodePoint(0x2800 | bits), tone: toneOf[left === o ? 2 * c : 2 * c + 1] ?? 'blank', isLabel: false }
  })
  const isFree = (c: number): boolean => c >= 0 && c < width && cellOwner[c] === -1 && !(out[c]?.isLabel ?? true) && out[c]?.tone !== 'now'
  const written = new Set<number>()
  const under: { label: string; at: number; tone: CellTone }[] = []
  const now = cellOf(t, t.nowMs, width)
  bars.forEach((b, i) => {
    const mine = cellOwner.flatMap((o, c) => (o === i ? [c] : []))
    const first = mine[0]
    const last = mine[mine.length - 1]
    if (first === undefined || last === undefined) return
    const name = isSlot ? b.sitting.replace(/^S\d*(\d\d)$/, '$1') : b.sitting
    const label = `${b.startMs < t.startMs ? '◂ ' : ''}${name}`
    const room = last - first + 1
    if (label.length <= room) {
      const at = first + Math.floor((room - label.length) / 2)
      const tone = out[at]?.tone ?? b.tone
      for (let j = 0; j < label.length; j++) out[at + j] = { ch: label[j] ?? ' ', tone, isLabel: true }
      return
    }
    const tone = out[first]?.tone ?? b.tone
    const isEnded = isSlot && (b.tone === 'live' || b.tone === 'stopped')
    const limit = isEnded ? now : width
    const fits = (at: number): boolean => Array.from({ length: label.length }, (_, j) => at + j).every(c => c < limit && isFree(c) && !written.has(c))
    const at = fits(last + 2) ? last + 2 : fits(first - 1 - label.length) ? first - 1 - label.length : null
    if (at === null) {
      under.push({ label, at: Math.max(0, Math.min(first, limit - label.length)), tone })
      return
    }
    for (let j = 0; j < label.length; j++) {
      out[at + j] = { ch: label[j] ?? ' ', tone, isLabel: false }
      written.add(at + j)
    }
  })
  const rows = [withNowLine(out, now, cellOwner[now] === -1 && !written.has(now))]
  const names: TimelineCell[][] = []
  for (const { label, at, tone } of under) {
    const isClear = (row: TimelineCell[]): boolean => row.slice(Math.max(0, at - 1), at + label.length + 1).every(c => c.tone === 'blank')
    let row = names.find(isClear)
    if (row === undefined) {
      row = Array.from({ length: width }, () => ({ ch: ' ', tone: 'blank', isLabel: false }))
      names.push(row)
    }
    for (let j = 0; j < label.length && at + j < width; j++) row[at + j] = { ch: label[j] ?? ' ', tone, isLabel: false }
  }
  for (const row of names) rows.push(withNowLine(row, now, row[now]?.tone === 'blank'))
  return rows
}

/** The `held` lane: its label from now, then a dashed strip as long as the held work. */
export function heldCells(t: Timeline, cells: number): TimelineCell[] {
  const width = Math.max(0, Math.floor(cells))
  const out: TimelineCell[] = Array.from({ length: width }, () => ({ ch: ' ', tone: 'blank', isLabel: false }))
  const now = Math.max(0, cellOf(t, t.nowMs, width))
  const { label, ms } = t.held
  if (label === '') return withNowLine(out, now)
  const end = ms === null ? now : cellOf(t, t.nowMs + ms, width)
  for (let c = now; c < width && c <= end; c++) out[c] = { ch: '⠤', tone: 'held', isLabel: false }
  for (let j = 0; j < label.length && now + j < width; j++) out[now + j] = { ch: label[j] ?? ' ', tone: 'held', isLabel: false }
  return out
}

/** The axis: each hour's label from its cell, where it fits whole after the label before it. */
export function axisCells(t: Timeline, cells: number): string {
  const width = Math.max(0, Math.floor(cells))
  const out = new Array<string>(width).fill(' ')
  let next = 0
  for (const h of t.hours) {
    const at = cellOf(t, h.ms, width)
    if (at < next || at + h.label.length > width) continue
    for (let j = 0; j < h.label.length; j++) out[at + j] = h.label[j] ?? ' '
    next = at + h.label.length + 1
  }
  return out.join('')
}

/** Where the now-line falls on a track `cells` wide, clamped to the track. */
export const nowCell = (t: Timeline, cells: number): number => Math.min(Math.max(0, cellOf(t, t.nowMs, cells)), Math.max(0, cells - 1))
