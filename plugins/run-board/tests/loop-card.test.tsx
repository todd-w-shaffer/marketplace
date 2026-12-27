import { expect, test } from 'claude-code/testing'
import { buildBoard, inFlight, FOLD_KEY, statusLine, tileFace } from '../hooks/board'
import { buildLoopOf } from '../hooks/build-loop'
import { pieceRun, piece } from './pieces-fixture'
import type { Ended } from '../types'
import {
  NOW,
  phasesAt,
  runRead,
  BRIEFS,
  mountBoard,
  has,
  S684_STATUS,
  coloursOf,
  recentWithCycles,
  phaseClockBoard,
  MIN,
  iso,
  LOGS,
  statusOf,
  PEACH,
  YELLOW,
  SURFACE2,
  RED,
  runningStatus,
  pollPane,
  headerFigures,
} from './board-fixtures'
import type { Ui, Drawn } from './board-fixtures'

// ---------- the build loop ----------

const PAGELOOP = '/src/shootsfilm-pageloop'
const PAGELOOP_RUN = `${PAGELOOP}/2026-10-31-1500`
const BLUE = '#8aadf4'
const COSTS = '2.40\n10\n'
const PIECES = pieceRun(NOW, {
  args: ['shelf'],
  pieces: [piece(NOW, 1, 'Oak planks', 'landed', [100, 20], 12, 12, { cost: 10 }), piece(NOW, 2, 'Brass hooks', 'building', [20], 2, 5)],
})
const NO_RUN = JSON.stringify({ ...JSON.parse(runningStatus()), running: [] })
const pageloopFiles = (extra: Record<string, string> = {}): Record<string, string> => ({
  [`${LOGS}/status.json`]: NO_RUN,
  [`${PAGELOOP}/.lock/pid`]: '7\n',
  [`${PAGELOOP_RUN}/costs`]: COSTS,
  [`${PAGELOOP_RUN}/pieces.json`]: PIECES,
  ...extra,
})
/** The build loop card's border colour, or undefined with no card. */
const borderOf = async (ui: Ui): Promise<string | undefined> => {
  const boxes = await (ui as unknown as { findAll: (q: { type: string }) => Promise<{ text?: string; props?: { borderColor?: string } }[]> }).findAll({ type: 'Box' })
  return boxes.filter(x => x.props?.borderColor !== undefined && /[◐✗●] page loop/.test(x.text ?? '')).at(-1)?.props?.borderColor
}

test('the build loop draws its pieces from its folder beside the architecture loop, and counts as running', async ($, on) => {
  const { ui } = await pollPane($, on, pageloopFiles())
  for (const text of ['page loop Shelf', '12 of 17', 'Oak planks', 'Brass hooks', '$10.00', 'the last review', 'nothing waits on you']) {
    expect([text, await has(ui, text)]).toEqual([text, true])
  }
  expect(new Set(await headerFigures(ui))).toEqual(new Set(['1h49m · $12.40']))
  expect(await borderOf(ui)).toBe(SURFACE2)
  expect(await has(ui, tileFace('1', 'running').top)).toBe(true)
  // A piece in hand is blue from end to end.
  expect(await coloursOf(ui, ' building')).toEqual([BLUE])
  await ui.unmount()
})

test('a build loop whose process is gone keeps its card, under a red border', async ($, on) => {
  const { ui } = await pollPane($, on, pageloopFiles({ [`${PAGELOOP}/.lock/pid`]: '99\n' }))
  expect(await has(ui, 'the loop is gone, and wrote no end')).toBe(true)
  expect(await borderOf(ui)).toBe(RED)
  await ui.unmount()
})

test('a pieces.json that does not parse keeps the header, and one line says so', async ($, on) => {
  const { ui } = await pollPane($, on, pageloopFiles({ [`${PAGELOOP_RUN}/pieces.json`]: '{"run": "2026' }))
  expect(new Set(await headerFigures(ui))).toEqual(new Set(['1h49m · $12.40']))
  expect(await coloursOf(ui, 'pieces.json could not be read')).toContain(YELLOW)
  await ui.unmount()
})

test('a run with no pieces.json draws no card', async ($, on) => {
  const files = pageloopFiles()
  delete files[`${PAGELOOP_RUN}/pieces.json`]
  const { ui } = await pollPane($, on, files)
  expect(await has(ui, 'page loop')).toBe(false)
  await ui.unmount()
})

test('a run whose session cuts the pieces beside that check says that it cuts them', async ($, on) => {
  const { ui } = await pollPane($, on, pageloopFiles({ [`${PAGELOOP_RUN}/pieces.json`]: pieceRun(NOW, { state: 'mapping' }), [`${PAGELOOP_RUN}/start/shelf.log`]: '', [`${PAGELOOP_RUN}/map-faults-1.log`]: '' }))
  expect(await has(ui, 'cutting the pieces')).toBe(true)
  await ui.unmount()
})

test('a run cuts its pieces only once the check it opens with is done', async ($, on) => {
  const files = pageloopFiles({ [`${PAGELOOP_RUN}/pieces.json`]: pieceRun(NOW, { state: 'mapping' }), [`${PAGELOOP_RUN}/start/shelf.log`]: '', [`${PAGELOOP_RUN}/start/till.log`]: '', [`${PAGELOOP_RUN}/start/shelf.log.exit`]: '0' })
  const { ui, clock } = await pollPane($, on, files)
  expect(await has(ui, 'checking the page before it starts, 1 of 2')).toBe(true)
  files[`${PAGELOOP_RUN}/start.clicks`] = 'a'
  await clock.advance(5000)
  expect(await has(ui, 'cutting the pieces')).toBe(true)
  await ui.unmount()
})

test('a dry run that is over gives way to the run before it', async ($, on) => {
  const dry = pieceRun(NOW, { args: ['--dry-run', 'till'], state: 'ended', pieces: [piece(NOW, 1, 'Coin tray', 'waiting', [], 0, 3)] })
  const { ui } = await pollPane($, on, pageloopFiles({ [`${PAGELOOP}/.lock/pid`]: '99\n', [`${PAGELOOP}/2026-10-31-1640/pieces.json`]: dry }))
  expect(await has(ui, 'Coin tray')).toBe(false)
  expect(await has(ui, 'Oak planks')).toBe(true)
  await ui.unmount()
})

test('a relaunch that goes on in an older folder draws that run', async ($, on) => {
  const other = pieceRun(NOW, { args: ['till'], state: 'ended', pieces: [piece(NOW, 1, 'Coin tray', 'landed', [30, 10], 3, 3)] })
  const later = `${PAGELOOP}/2026-10-31-1640/pieces.json`
  const { ui } = await pollPane($, on, pageloopFiles({ [later]: other }), undefined, { [later]: NOW - 5 * MIN })
  expect(await has(ui, 'Brass hooks')).toBe(true)
  expect(await has(ui, 'Coin tray')).toBe(false)
  await ui.unmount()
})

test('folded on `l`, the card keeps its header with the count', async ($, on) => {
  expect(FOLD_KEY.loop).toBe('l')
  const buildLoop = buildLoopOf({ name: '2026-10-31-1500', pieces: PIECES, costs: COSTS, isLive: true, now: NOW })
  const { ui } = await mountBoard($, on, buildBoard(statusOf({}), new Set(), NOW, { buildLoop }), { loop: true }, 50)
  expect(await has(ui, '◐ page loop Shelf · 12 of 17')).toBe(true)
  expect(await has(ui, 'Oak planks')).toBe(false)
  const buttons: Drawn[] = await ui.findAll({ type: 'Button' })
  expect(buttons.some(x => x.props?.hotkey === 'l')).toBe(true)
  await ui.unmount()
})

test('the build loop puts nothing on the hint line', () => {
  const raw = statusOf({})
  const buildLoop = buildLoopOf({ name: '2026-10-31-1500', pieces: PIECES, costs: COSTS, isLive: true, now: NOW })
  expect(statusLine(buildBoard(raw, new Set(), NOW, { buildLoop }))).toBe(statusLine(buildBoard(raw, new Set(), NOW)))
  expect(inFlight(buildBoard(raw, new Set(), NOW, { buildLoop }))).toBe(0)
})

// ---------- a run's bar labels ----------

/** The bar's label row: the Text after the bar, which opens on braille, has a gap between blocks and ends on its `⡇` cap. */
const labelRowOf = async (ui: Ui): Promise<{ bar: string; labels: string }> => {
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text ?? '')
  const at = texts.findIndex(t => t.endsWith('⡇') && t.includes(' ') && /^[⠀-⣿][⠀-⣿⋮ ]*$/.test(t))
  const rest = texts.slice(at + 1)
  return { bar: texts[at] ?? '', labels: rest.find(t => t.length > 1 && !/^[⠀-⣿⋮ ]+$/.test(t) && t.trim().split(/ +/).length > 1) ?? '' }
}
/** S692's board with its record at `phases`, the live one opened `minutes` ago. */
const litBoard = (phases: object[], minutes: number, recent: Ended[] = []) =>
  buildBoard(S684_STATUS, new Set([1, 11]), NOW, {
    recent,
    records: { [`${BRIEFS}s692-design-tokens.md`]: runRead({ phases, phase_since: iso(NOW - minutes * MIN), note: null }) },
  })

for (const columns of [100, 60]) {
  test(`the lit label carries its phase's clock, whole, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, phaseClockBoard(recentWithCycles([12, 20, 30])), {}, columns)
    const { bar, labels } = await labelRowOf(ui)
    expect(labels).toContain('cycle 1 9m')
    expect(labels.length <= bar.length).toBe(true)
    expect(await coloursOf(ui, '9m')).toEqual([PEACH])
    await ui.unmount()
  })

  test(`a lit label's clock turns red past the phase's median, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, phaseClockBoard(recentWithCycles([4, 6, 8])), {}, columns)
    expect((await labelRowOf(ui)).labels).toContain('cycle 1 9m')
    expect(await coloursOf(ui, '9m')).toEqual([RED])
    await ui.unmount()
  })

  test(`a sitting at its savor reads its clock on the savor label, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, litBoard([{ label: 'savor', short: 'savor', state: 'live' }, ...phasesAt(2, -1)], 3), {}, columns)
    const { bar, labels } = await labelRowOf(ui)
    expect(labels.startsWith('savor 3m')).toBe(true)
    expect(labels.length <= bar.length).toBe(true)
    await ui.unmount()
  })

  test(`a lit label that would pass the cap ends at it, at ${columns} columns`, async ($, on) => {
    const { ui } = await mountBoard($, on, litBoard(phasesAt(1, 4), 9), {}, columns)
    const { bar, labels } = await labelRowOf(ui)
    expect(labels.endsWith('archive 9m')).toBe(true)
    expect(labels.length).toBe(bar.length)
    await ui.unmount()
  })
}
