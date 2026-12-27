// A build loop's `pieces.json`, in the shape scripts/lib/build-pieces.mjs writes: invented slices, pieces and times.

const MIN = 60_000
const iso = (ms: number): string => new Date(ms).toISOString()

/** `done` items that pass, or are fixed in a list of faults, then `rest` ones up to `all`. */
const itemsOf = (done: number, all: number, isFaults: boolean, rest: string) =>
  Array.from({ length: all }, (_, i) => ({ item: `item ${i + 1}`, state: i < done ? (isFaults ? 'fixed' : 'passing') : rest }))

export const FAULTS = 'docs/shelf/faults.md'

/**
 * Piece `number` in `state`. `span` is the minutes before `now` that its first
 * build began, then those that it landed or went aside; an empty one was never built.
 */
export function piece(now: number, number: number | string, name: string, state: string, span: number[], done: number, all: number, more: { of?: string; rest?: string; cost?: number | null; costUnknown?: boolean; final?: boolean } = {}) {
  const { of = 'shelf', rest = 'open', cost = null, costUnknown = false } = more
  const [from, to] = span
  return {
    number, name, of, needs: [], items: itemsOf(done, all, of === FAULTS, rest),
    at: { waiting: iso(now - 600 * MIN), ...(from === undefined ? {} : { building: iso(now - from * MIN) }), ...(to === undefined ? {} : { [state]: iso(now - to * MIN) }) },
    cost, costUnknown, summaries: 0, sessions: 1, before: 0, fails: { check: 0, push: 0 }, state,
    ...(more.final === undefined ? {} : { final: more.final }),
  }
}

/** The text of a run's `pieces.json`; `ended` is the minutes before `now` that it got to its end or its stop. */
export function pieceRun(now: number, run: { args?: string[]; state?: string; reason?: string | null; ended?: number; waits?: number; aside?: object[]; pieces?: object[]; closes?: object[] }): string {
  const { args = ['shelf'], state = 'building', reason = null, ended, waits = 0, aside = [], pieces = [], closes = [] } = run
  return JSON.stringify({ run: 'r', args, state, reason, at: { mapping: iso(now - 600 * MIN), ...(ended === undefined ? {} : { [state]: iso(now - ended * MIN) }) }, waits, aside, doubts: [], pieces, closes }, null, 2)
}
