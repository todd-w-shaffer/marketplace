import { expect, test } from 'claude-code/testing'
import { buildBoard, parseStatus, foldSummary, isFolded } from '../hooks/board'
import { laneRows, TIMELINE_AHEAD_MS, TIMELINE_BACK_MS } from '../hooks/timeline'
import { lineTimes } from '../hooks/times'
import type { Ended } from '../types'
import {
  NOW,
  runRead,
  endOf,
  ending,
  spanAt,
  BRIEFS,
  mountBoard,
  has,
  PROPOSED_RECENT,
  HOUR,
  endedOf,
  T0,
  S684_RUN,
  MIN,
  iso,
  stampedAt,
  S684_STOP,
  barsOf,
  GREEN,
  rowsOf,
  statusOf,
} from './board-fixtures'
import type { Ui } from './board-fixtures'

const LIVE_OUTCOME = 'shipped; production is live (run 1). ($20.00, 60 min)'
const TL_STATUS = JSON.stringify({
  dispatcher: 1,
  running: [
    { entry: 300, brief: `${BRIEFS}s692-design-tokens.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 5, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null },
  ],
  queued: [
    { entry: 301, brief: `${BRIEFS}s693-token-export.md`, lane: '', reason: 'S692', cause: null },
    { entry: 302, brief: `${BRIEFS}s695-admin-scale.md`, lane: '', reason: 'a free slot', cause: null },
    { entry: 303, brief: `${BRIEFS}s700-board-round-one.md`, lane: '', reason: 'run 77', cause: { kind: 'deploy-red', run: 77 } },
  ],
  finished: [
    { entry: 290, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 9 * HOUR), slot_released: iso(NOW - 7 * HOUR) },
    { entry: 295, brief: `${BRIEFS}s683-doc-tests.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 2, slot_taken: iso(NOW - 5 * HOUR), slot_released: iso(NOW - 3 * HOUR) },
  ],
})
const TL_AFTERS: Record<string, string[]> = {
  [`${BRIEFS}s684-home-gallery-sections.md`]: [],
  [`${BRIEFS}s685-layout-gallery-rows.md`]: ['S684'],
  [`${BRIEFS}s686-dashboard-rail.md`]: ['S685'],
  [`${BRIEFS}s692-design-tokens.md`]: [],
  [`${BRIEFS}s693-token-export.md`]: ['S692'],
  [`${BRIEFS}s695-admin-scale.md`]: [],
  [`${BRIEFS}s700-board-round-one.md`]: [],
}
/** S684's stop as its record states it: one launch on slot 2, from 40m back to its stop 19m back. */
const S684_ENDING = () =>
  ending(
    S684_RUN,
    NOW - 19 * MIN,
    endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($13.12, 19 min)', 'decision'),
    { launch_spans: [spanAt(2, -40, -19, false)] },
    S684_STOP,
  )
const tlBoard = (recent: Ended[] = endedOf(PROPOSED_RECENT)) => {
  const raw = parseStatus(TL_STATUS)
  if (raw === null) throw new Error('status did not parse')
  return buildBoard(raw, new Set([1, 11]), NOW, {
    recent,
    afters: TL_AFTERS,
    endings: [S684_ENDING()],
    utcOffset: '-0500',
  })
}

test('the timeline spans each slot from 8h back to 6h ahead: past runs, the run in flight, then the queue by its waits', () => {
  const b = tlBoard()
  expect([b.timeline.startMs, b.timeline.endMs]).toEqual([NOW - TIMELINE_BACK_MS, NOW + TIMELINE_AHEAD_MS])
  expect(b.timeline.slots.map(l => l.slot)).toEqual([1, 2])
  // S692 runs green to now and peach to its median end; S693 waits for that end on slot 1.
  expect(barsOf(b, 1)).toEqual(['S677 live -540..-420', 'S692 running -30..34 live to 0', 'S693 queued 34..98'])
  // S695 waits on nothing, so it takes the slot free at now.
  expect(barsOf(b, 2)).toEqual(['S683 live -300..-180', 'S684 stopped -40..-19', 'S695 queued 0..64'])
  expect(b.timeline.you).toEqual({ sitting: 'S684 ? 19m', tone: 'stopped', startMs: NOW - 19 * MIN, endMs: NOW, liveEndMs: NOW, isOverMedian: false })
  // S685 and S686 under BLOCKED, and S700 held by its cause, at the 1h04m median.
  expect(b.timeline.held).toEqual({ label: '3 held · ~3h12m', count: 3, ms: 192 * MIN })
  expect(b.timeline.hours.map(h => h.label)).toEqual(['4a', '6a', '8a', '10a', '12p', '2p', '4p'])
})

test('with RECENT empty there is no median: no projected bar, and held reads its count alone', () => {
  const b = tlBoard([])
  expect(barsOf(b, 1)).toEqual(['S677 live -540..-420', 'S692 running -30..0'])
  expect(barsOf(b, 2)).toEqual(['S683 live -300..-180', 'S684 stopped -40..-19'])
  expect(b.timeline.held).toEqual({ label: '3 held', count: 3, ms: null })
})

test('the timeline projects a queued entry after the sitting it waits on, whatever their entry order, and a path-held entry after the run that holds it', () => {
  // S701 waits on S702, which the dispatcher queued later and holds off S692's paths.
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: 1,
      running: [
        { entry: 300, brief: `${BRIEFS}s692-design-tokens.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 5, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null },
      ],
      queued: [
        { entry: 401, brief: `${BRIEFS}s701-rail-rows.md`, lane: '', reason: 'S702', cause: { kind: 'after', waits_on: 'S702' } },
        { entry: 402, brief: `${BRIEFS}s702-button-affordance.md`, lane: '', reason: 'kickoff-sitting-s692-design-tokens in slot 1: both touch src/a.ts', cause: { kind: 'paths', peer: 'kickoff-sitting-s692-design-tokens', path: 'src/a.ts' } },
      ],
      finished: [
        { entry: 295, brief: `${BRIEFS}s683-doc-tests.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 2, slot_taken: iso(NOW - 5 * HOUR), slot_released: iso(NOW - 3 * HOUR) },
      ],
    }),
  )
  if (raw === null) throw new Error('status did not parse')
  const b = buildBoard(raw, new Set([11]), NOW, {
    recent: endedOf(PROPOSED_RECENT),
    afters: { [`${BRIEFS}s701-rail-rows.md`]: ['S702'], [`${BRIEFS}s702-button-affordance.md`]: [] },
    utcOffset: '-0500',
  })
  // S702 starts when S692's median end frees its paths, though slot 2 is free now; S701 follows S702.
  expect(barsOf(b, 1)).toEqual(['S692 running -30..34 live to 0', 'S702 queued 34..98', 'S701 queued 98..162'])
  expect(barsOf(b, 2)).toEqual(['S683 live -300..-180'])
  expect(b.timeline.held.count).toBe(0)
})

test('a first entry with the highest number takes the earliest projected bar, and a status with no first field goes by number', () => {
  const barsWith = (first: object): string[] => {
    const raw = parseStatus(
      JSON.stringify({
        dispatcher: 1,
        running: [{ entry: 1, brief: `${BRIEFS}s9000-run.md`, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 5, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null }],
        queued: [
          { entry: 2, brief: `${BRIEFS}s9001-a.md`, lane: '', reason: 'a free slot', cause: null },
          { entry: 3, brief: `${BRIEFS}s9002-b.md`, lane: '', reason: 'a free slot', cause: null, ...first },
        ],
        finished: [],
      }),
    )
    if (raw === null) throw new Error('status did not parse')
    return barsOf(buildBoard(raw, new Set([11]), NOW, { recent: endedOf(PROPOSED_RECENT), utcOffset: '-0500' }), 1)
  }
  expect(barsWith({ first: true })).toEqual(['S9000 running -30..34 live to 0', 'S9002 queued 34..98', 'S9001 queued 98..162'])
  expect(barsWith({})).toEqual(['S9000 running -30..34 live to 0', 'S9001 queued 34..98', 'S9002 queued 98..162'])
})

test('a run reads its slot from its record, else its stamped slot line, else the lowest slot free over its span', () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: null,
      running: [],
      queued: [],
      finished: [
        { entry: 1, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 9 * HOUR), slot_released: iso(NOW - 7 * HOUR) },
        // The lane is not the slot.
        { entry: 2, brief: `${BRIEFS}s688-account.md`, lane: '2', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) },
        // A record whose slot fields are null draws nothing of its own.
        { entry: 3, brief: `${BRIEFS}s679-null-slot.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: null, slot_taken: null, slot_released: null },
      ],
    }),
  )
  if (raw === null) throw new Error('status did not parse')
  const done = 'finished: shipped; production is live (run 1). ($9.00, 40 min)'
  const live = endOf(done.slice('finished: '.length))
  const endings = [
    // The status record takes the span its stamp matches, so S677 draws once.
    ending('kickoff-sitting-s677-drafts', NOW - 7 * HOUR, live, { launch_spans: [spanAt(1, -540 + 0.05, -420)] }, stampedAt([[NOW - 9 * HOUR + 3000, 'slot: 1'], [NOW - 7 * HOUR, done]])),
    // The finished list no longer holds S681: its record's span places it.
    ending(
      'kickoff-sitting-s681-dropped',
      NOW - 290 * MIN,
      live,
      { launch_spans: [spanAt(2, -360, -300)] },
      stampedAt([[NOW - 6 * HOUR, 'slot: 2'], [NOW - 5 * HOUR, 'landed: a..b'], [NOW - 290 * MIN, done]]),
    ),
    // Neither: slot 1 holds S677 then, so slot 2 takes it.
    ending('kickoff-sitting-s679-null-slot', NOW - 430 * MIN, live, { launch_spans: [spanAt(null, -470, -430)] }, stampedAt([[NOW - 470 * MIN, 'slot: none'], [NOW - 430 * MIN, done]])),
    // Neither, and no slot is free over its span: not drawn.
    ending('kickoff-sitting-s678-no-room', NOW - 440 * MIN, live, {}, stampedAt([[NOW - 460 * MIN, 'skill: simplify x'], [NOW - 440 * MIN, done]])),
  ]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: {} })
  expect(barsOf(b, 1)).toEqual(['S677 live -540..-420', 'S688 live -120..-60'])
  expect(barsOf(b, 2)).toEqual(['S679 live -470..-430', 'S681 live -360..-300'])
})

test('a slot past the most a dispatcher runs reads as no slot, on a record and on a stamped line', () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: null,
      running: [],
      queued: [],
      finished: [{ entry: 1, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1e21, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) }],
    }),
  )
  if (raw === null) throw new Error('status did not parse')
  const done = 'finished: shipped; production is live (run 1). ($9.00, 40 min)'
  const endings = [ending('kickoff-sitting-s681-dropped', NOW - 5 * HOUR, endOf(done.slice('finished: '.length)), { launch_spans: [spanAt(99999999, -360, -300)] })]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: {} })
  expect(b.timeline.slots.map(l => l.slot)).toEqual([1])
})

const MANTLE = '#1e2030'
const IDLE = '#494d64'

test('the timeline card draws each lane in braille under the hour labels, with names inside their bars', async ($, on) => {
  const { ui } = await mountBoard($, on, tlBoard())
  const rows = await rowsOf(ui)
  const row = (name: string): string => rows.find(r => r.startsWith(`${name} `)) ?? ''
  // A slot's names are their last two digits.
  expect(row('slot 1')).toContain('◂ 77')
  expect(row('slot 1')).toContain('92')
  expect(row('slot 1')).toContain('93')
  expect(row('slot 1')).not.toContain('S6')
  // Slot 2 sits idle for 3h, a faint track, before S683.
  expect(row('slot 2')).toMatch(/^slot 2 ⣀{15,}⣿/)
  expect(row('slot 2')).toContain('83')
  expect(row('you')).toContain('S684 ? 19m')
  expect(row('held')).toContain('3 held · ~3h12m')
  // A name inside its bar is mantle on the bar's colour.
  const texts = await (ui as Ui).findAll({ type: 'Text' })
  expect(texts.filter(t => t.text === '92' && t.props?.backgroundColor !== undefined).map(t => [t.props?.color, t.props?.backgroundColor])).toEqual([[MANTLE, GREEN]])
  // Slot 2's idle span, longer than any phase block or RECENT's baseline.
  const idle = texts.filter(t => /^⣀{15,}$/.test(t.text ?? ''))
  expect(idle.length > 0 && idle.every(t => t.props?.color === IDLE)).toBe(true)
  await ui.unmount()
})

test("every run keeps its name, and a finished run's name never reaches the now-line", () => {
  // 84 cells over 14h: 10 minutes a cell, so now is cell 48.
  const t = { ...tlBoard([]).timeline, startMs: NOW - TIMELINE_BACK_MS, endMs: NOW + TIMELINE_AHEAD_MS, nowMs: NOW }
  const ran = (from: number, to: number, tone: 'live' | 'stopped' | 'running' = 'live') => ({
    sitting: 'S915', tone, startMs: NOW + from * MIN, endMs: NOW + to * MIN, liveEndMs: NOW + to * MIN, isOverMedian: false,
  })
  const rows = (bars: ReturnType<typeof ran>[]) => laneRows(t, bars, 84, true).map(r => r.map(c => c.ch).join(''))
  const drawn = (bars: ReturnType<typeof ran>[]) => rows(bars)[0] ?? ''
  // Two digits fit the bar of a 20-minute run.
  expect(drawn([ran(-50, -30)])).toMatch(/^⣀{43}15⣀{3}│/)
  // Too short for its name, with room before now: the name follows the bar.
  expect(drawn([ran(-120, -110)])).toMatch(/⣀15⣀+│/)
  // The name would cross now, so it leads the bar, and the now-line draws.
  for (const tone of ['live', 'stopped'] as const) {
    const row = drawn([ran(-20, -10, tone)])
    expect(row.indexOf('15')).toBe(43)
    expect(row[48]).toBe('│')
  }
  // No room on either side: the name goes under its bar, still left of now.
  const tight = rows([{ ...ran(-80, -20), sitting: 'S911' }, ran(-20, -10)])
  expect(tight.length).toBe(2)
  expect(tight[0]?.[48]).toBe('│')
  expect(tight[1]?.indexOf('15')).toBe(46)
  expect(tight[1]?.[48]).toBe('│')
  // Two names that would touch under the lane take a row each.
  const crowd = rows([ran(-40, -30), { ...ran(-30, -20), sitting: 'S916' }, { ...ran(-20, -10), sitting: 'S917' }])
  expect(crowd.length).toBe(3)
  for (const name of ['15', '16', '17']) expect(crowd.join('\n')).toContain(name)
  // A run in flight keeps its name past now.
  expect(drawn([ran(-10, 0, 'running')]).indexOf('15')).toBeGreaterThan(47)
})

test('at a narrow pane every timeline row is as long as the axis row', async ($, on) => {
  const { ui } = await mountBoard($, on, tlBoard(), {}, 61)
  const rows = await rowsOf(ui)
  expect(rows.length).toBe(5)
  expect(rows.map(r => r.length)).toEqual(rows.map(() => 61 - 4))
  await ui.unmount()
})

test('the timeline card sits under BLOCKED and above the running cards, reads t: ▾ timeline, and t folds it', async ($, on) => {
  const b = tlBoard()
  const { ui, sets } = await mountBoard($, on, b, { recent: false })
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  // The card heads in order: BLOCKED, then the timeline, then the rest.
  const heads = texts.filter(t => /^[▾▸] /.test(t))
  expect(b.blocked.length > 0).toBe(true)
  expect(heads.slice(0, 2)).toEqual(['▾ blocked', '▾ timeline'])
  const head = texts.indexOf('▾ timeline')
  // The running card's sitting draws after the timeline's now-line and before the next card head.
  const nowLine = texts.findIndex((t, i) => i > head && t.trimStart() === 'now')
  const running = texts.findIndex((t, i) => i > nowLine && t === 'S692')
  const next = texts.findIndex((t, i) => i > head && /^[▾▸] /.test(t))
  expect(nowLine > head && running > nowLine && running < next).toBe(true)
  // A plain Button draws its hotkey, a colon, then its label: `t: ▾ timeline`.
  const buttons: { text?: string; props?: { hotkey?: string; plain?: boolean } }[] = await ui.findAll({ type: 'Button' })
  expect(buttons.filter(x => x.text === '▾ timeline').map(x => [x.props?.hotkey, x.props?.plain])).toEqual([['t', true]])
  await ui.press({ key: 'fold-timeline' })
  expect(sets[0]).toEqual({ recent: false, timeline: true })
  await ui.unmount()
})

test('a folded timeline keeps one line: what holds each slot now, and the held count', async ($, on) => {
  const b = tlBoard()
  expect(foldSummary('timeline', b)).toBe('slot 1 S692 · slot 2 idle · 3 held')
  const { ui } = await mountBoard($, on, b, { timeline: true })
  expect(await has(ui, 'S684 ? 19m')).toBe(false)
  expect(await has(ui, '▸ timeline')).toBe(true)
  expect(await has(ui, 'slot 1 S692 · slot 2 idle · 3 held')).toBe(true)
  await ui.unmount()
})

test('the timeline does not fold itself while BLOCKED shows', () => {
  expect(isFolded('timeline', {}, true)).toBe(false)
})

const DONE_LIVE = 'finished: shipped; production is live (run 1). ($9.00, 40 min)'

test('a finished record whose slot was never released draws once, to its span end or the file mtime', () => {
  const raw = statusOf({
    finished: [
      { entry: 1, brief: `${BRIEFS}s681-dropped.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 2, slot_taken: iso(NOW - 4 * HOUR), slot_released: null },
      { entry: 2, brief: `${BRIEFS}s682-no-slot-line.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 1, slot_taken: iso(NOW - 4 * HOUR), slot_released: null },
    ],
  })
  const live = endOf(DONE_LIVE.slice('finished: '.length))
  const endings = [
    ending('kickoff-sitting-s681-dropped', NOW - 3 * HOUR, live, { launch_spans: [spanAt(2, -240 + 0.05, -180)] }, stampedAt([[NOW - 4 * HOUR + 3000, 'slot: 2'], [NOW - 3 * HOUR, DONE_LIVE]])),
    // No span to match: the status record draws to the file's mtime.
    ending('kickoff-sitting-s682-no-slot-line', NOW - 150 * MIN, live, {}, stampedAt([[NOW - 4 * HOUR, 'skill: simplify x'], [NOW - 150 * MIN, DONE_LIVE]])),
  ]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: {} })
  expect(barsOf(b, 2)).toEqual(['S681 live -240..-180'])
  expect(barsOf(b, 1)).toEqual(['S682 live -240..-150'])
})

test('a running bar that ends at now holds its slot in the folded line', () => {
  expect(foldSummary('timeline', tlBoard([]))).toBe('slot 1 S692 · slot 2 idle · 3 held')
})

test("a relaunched run's earlier launches draw on their own slots", () => {
  const brief = `${BRIEFS}s684-home-gallery-sections.md`
  const raw = statusOf({
    running: [{ entry: 5, brief, lane: '', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 1, slot: 1, slot_taken: iso(NOW - 30 * MIN), slot_released: null }],
  })
  // Its record: a launch on slot 2 that stopped two hours back, and the launch in flight on slot 1.
  const records = { [brief]: runRead({ launch_spans: [spanAt(2, -240, -120, false), spanAt(1, -30, null)] }) }
  const b = buildBoard(raw, new Set([11]), NOW, { records, endings: [], afters: {} })
  expect(barsOf(b, 2)).toEqual(['S684 stopped -240..-120'])
  expect(barsOf(b, 1)).toEqual(['S684 running -30..0'])
})

test("a run that is not running closes its record's open last span at its progress file's mtime", () => {
  // The record closed S681's first launch at the next slot line and left the last one open; neither run has ended.
  const endings = [
    ending(
      'kickoff-sitting-s681-dropped',
      NOW - 3 * HOUR,
      null,
      { launch_spans: [spanAt(2, -360, -300, false), spanAt(2, -300, null)] },
      stampedAt([[NOW - 6 * HOUR, 'slot: 2'], [NOW - 330 * MIN, 'skill: x'], [NOW - 5 * HOUR, 'slot: 2'], [NOW - 4 * HOUR, 'skill: y']]),
    ),
    ending('kickoff-sitting-s690-lone', NOW - 150 * MIN, null, { launch_spans: [spanAt(1, -200, null)] }, stampedAt([[NOW - 200 * MIN, 'slot: 1']])),
  ]
  const b = buildBoard(statusOf({}), new Set(), NOW, { endings, afters: {} })
  expect(barsOf(b, 2)).toEqual(['S681 stopped -360..-300', 'S681 stopped -300..-180'])
  expect(barsOf(b, 1)).toEqual(['S690 stopped -200..-150'])
})

test('an empty or unparsable at line keeps the stamp above it', () => {
  expect(lineTimes(`at: ${iso(T0)}\nslot: 1\nat: \nskill: x\nat: garbage\nbash: y`)).toEqual([T0, T0, T0, T0, T0, T0])
})

test("you starts at the stop of the ending BLOCKED reads, the sitting's newest", () => {
  const raw = parseStatus(TL_STATUS)
  if (raw === null) throw new Error('status did not parse')
  const older = `${stampedAt([[NOW - 4 * HOUR, 'skill: x'], [NOW - 3 * HOUR, 'kind: decision']])}\nfinished: stopped: an older stop. ($1.00, 60 min)`
  const b = buildBoard(raw, new Set([1, 11]), NOW, {
    recent: endedOf(PROPOSED_RECENT),
    afters: TL_AFTERS,
    endings: [ending('kickoff-sitting-s684-an-older-slug', NOW - 3 * HOUR, endOf('stopped: an older stop. ($1.00, 60 min)', 'decision'), {}, older), S684_ENDING()],
    utcOffset: '-0500',
  })
  expect(b.timeline.you?.sitting).toBe('S684 ? 19m')
})

test('a running record whose slot_taken does not parse draws on its slot from its start, projected', () => {
  const raw = statusOf({
    running: [{ entry: 5, brief: `${BRIEFS}s692-design-tokens.md`, lane: '', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 1, slot: 2, slot_taken: 'not a time', slot_released: null }],
  })
  const b = buildBoard(raw, new Set([11]), NOW, { recent: endedOf(PROPOSED_RECENT), endings: [], afters: {} })
  expect(barsOf(b, 1)).toEqual([])
  expect(barsOf(b, 2)).toEqual(['S692 running -30..34 live to 0'])
})

test('a lane label of two digits keeps a space before its track', async ($, on) => {
  const raw = statusOf({
    finished: [{ entry: 1, brief: `${BRIEFS}s677-drafts.md`, lane: '', status: 0, outcome: LIVE_OUTCOME, kind: null, slot: 16, slot_taken: iso(NOW - 2 * HOUR), slot_released: iso(NOW - HOUR) }],
  })
  const { ui } = await mountBoard($, on, buildBoard(raw, new Set(), NOW, { endings: [], afters: {} }))
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  const lanes = texts.filter(t => /^slot \d+/.test(t) && t.length > 8)
  expect(lanes.length).toBe(16)
  expect(lanes.filter(t => !/^slot \d+ +[^ ]/.test(t))).toEqual([])
  expect(new Set(lanes.map(t => t.length)).size).toBe(1)
  await ui.unmount()
})
