import { expect, test } from 'claude-code/testing'
import { buildBoard } from '../hooks/board'
import { recentOf } from '../hooks/recent'
import type { Ended } from '../types'
import { NOW, endOf, ending, mountBoard, has, coloursOf, PROPOSED_RECENT, HOUR, endedOf, PLAN_COSTS_STDOUT } from './board-fixtures'
import type { Ui } from './board-fixtures'

const recentBoard = (recent: Ended[], extra: Parameters<typeof buildBoard>[3] = {}) =>
  buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { recent, ...extra })

test('recent ends in a totals row: count, span, median, total time and the unrounded spend', async ($, on) => {
  const { ui } = await mountBoard($, on, recentBoard(endedOf(PROPOSED_RECENT)))
  expect(await has(ui, '10 live in 12h · median 1h04m')).toBe(true)
  expect(await has(ui, '14h52m')).toBe(true)
  // The rows round to $234; the total sums the unrounded costs, then rounds.
  expect(await coloursOf(ui, '$238')).toEqual(['#cad3f5'])
  expect(await has(ui, '$22.40')).toBe(false)
  expect(await has(ui, '$22')).toBe(true)
  // Over twice the median draws peach; S676's 1h57m is under it.
  expect(await coloursOf(ui, '4h57m')).toEqual(['#f5a97f'])
  expect(await coloursOf(ui, '1h57m')).toEqual(['#939ab7'])
  await ui.unmount()
})

test('a total wider than the rows widens its column, so the rows line up under it', async ($, on) => {
  const long = endedOf(PROPOSED_RECENT.map(([s]) => [s, 600, 1100] as [string, number, number]))
  const { ui } = await mountBoard($, on, recentBoard(long))
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  expect(texts).toContain('100h00m')
  expect(texts).toContain(' 10h00m')
  expect(texts).toContain(' $11,000')
  expect(texts).toContain('  $1,100')
  await ui.unmount()
})

test('a run with no totals counts, and moves no median or sum', async ($, on) => {
  const eleven = endedOf([...PROPOSED_RECENT, ['S673', null, null]])
  const { ui } = await mountBoard($, on, recentBoard(eleven))
  expect(await has(ui, '11 live in 12h · median 1h04m')).toBe(true)
  expect(await has(ui, '14h52m')).toBe(true)
  expect(await has(ui, '$238')).toBe(true)
  await ui.unmount()
})

test('recent draws each run as a phase split, and a file with no times as the grey baseline', async ($, on) => {
  const live = endOf('shipped; production is live (run 1). ($22.40, 60 min)')
  // 10m of savor, 40m of cycles and 10m of ship, as a record states them; a record with no split draws the baseline.
  const files = [
    ending('kickoff-sitting-s682-dom-wait-quiet', NOW - 2 * HOUR, live, { phase_split: { savor: 600000, cycles: 2400000, ship: 600000 } }),
    ending('kickoff-sitting-s683-doc-tests-read-map', NOW - 3 * HOUR, live),
  ]
  const recent = recentOf(files, [])
  expect(recent.map(d => d.split)).toEqual([{ savor: 1, cycles: 4, ship: 1 }, null])
  const { ui } = await mountBoard($, on, recentBoard(recent))
  // Savor lavender, cycles green, ship blue; the legend in the card head names them.
  expect(await coloursOf(ui, '⣿')).toEqual(['#b7bdf8', '#8aadf4'])
  expect(await coloursOf(ui, '⣿⣿⣿⣿')).toEqual(['#a6da95'])
  expect(await coloursOf(ui, '⣀⣀⣀⣀⣀⣀')).toEqual(['#494d64'])
  expect(await has(ui, '▪ savor ▪ cycles ▪ ship')).toBe(true)
  await ui.unmount()
})
const PLAN_COSTS: Record<string, number> = JSON.parse(PLAN_COSTS_STDOUT).plan
/** RECENT's rows with their plan costs as recentRows sets them from PLAN_COSTS. */
const planned = (recent: Ended[]): Ended[] => recent.map(d => ({ ...d, plan: PLAN_COSTS[d.sitting] ?? 'none' }))

test('recent draws each run its plan cost, dim, bright past the build cost, and +— with none', async ($, on) => {
  const recent = planned(endedOf(PROPOSED_RECENT.slice(0, 3)))
  const { ui } = await mountBoard($, on, recentBoard(recent))
  expect(await coloursOf(ui, '+$6')).toEqual(['#8087a2'])
  // S683's plan cost passes its $34 build.
  expect(await coloursOf(ui, '+$40')).toEqual(['#cad3f5'])
  expect(await coloursOf(ui, '+—')).toEqual(['#5b6078'])
  expect(await has(ui, '+ $46 plan')).toBe(true)
  await ui.unmount()
})

test('a ledger that could not be read draws no plan cell and no plan total', async ($, on) => {
  const { ui } = await mountBoard($, on, recentBoard(endedOf(PROPOSED_RECENT.slice(0, 3)), { plans: null }))
  expect(await has(ui, '+$')).toBe(false)
  expect(await has(ui, '+—')).toBe(false)
  expect(await has(ui, 'plan')).toBe(false)
  await ui.unmount()
})

const LONG_SLUG = 'a-slug-much-longer-than-the-old-cut-point-for-names'
const longSlugBoard = () => recentBoard(endedOf([['S682', 73, 22.4]]).map(d => ({ ...d, slug: LONG_SLUG })))

test('a recent slug draws whole where the pane is wide', async ($, on) => {
  const { ui } = await mountBoard($, on, longSlugBoard(), {}, 100)
  expect(await has(ui, `S682 ${LONG_SLUG}`)).toBe(true)
  await ui.unmount()
})

test('a recent slug is cut where the pane is narrow', async ($, on) => {
  const { ui } = await mountBoard($, on, longSlugBoard(), {}, 50)
  expect(await has(ui, LONG_SLUG)).toBe(false)
  expect(await has(ui, 'S682 a-slug')).toBe(true)
  expect(await has(ui, '…')).toBe(true)
  await ui.unmount()
})

test("recent's totals put the time and cost under the rows' columns when plan cells show", async ($, on) => {
  const recent = planned(endedOf(PROPOSED_RECENT.slice(0, 3)))
  const { ui } = await mountBoard($, on, recentBoard(recent))
  const texts = (await (ui as Ui).findAll({ type: 'Text' })).map(t => t.text ?? '')
  // How many cells follow a figure's last cell in its line.
  const after = (line: string | undefined, figure: string): number => (line === undefined ? -1 : line.length - (line.indexOf(figure) + figure.length))
  const row = texts.find(t => t.includes('$34') && t.includes('+$40'))
  const total = texts.find(t => t.includes('$95') && t.includes('+ $46 plan'))
  expect(after(total, '$95')).toBe(after(row, '$34'))
  expect(after(total, '4h39m')).toBe(after(row, '1h39m'))
  await ui.unmount()
})
