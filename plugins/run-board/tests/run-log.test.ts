import { expect, test } from 'claude-code/testing'

import { countUp } from '../hooks/board'
import { emptyLogMarks, lastActionOf, logEventsOf, logMarksAfter, logMarksText, phaseFill } from '../hooks/run-log'
import { marks, near, ran, resultMark, said, skillMark, taskMark, useMark } from './log-lines'

const NOW = Date.parse('2026-10-31T16:49:25Z')

const lastToolOf = (tail: string): string => lastActionOf(tail).text
const toolUse = (name: string, input: Record<string, unknown>): string =>
  JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } })

test('the newest tool call in a log tail names the tool and what it acts on', async () => {
  const tail = [
    '"partial line cut by tail -c"}]}}',
    toolUse('Read', { file_path: '/w/src/components/dashboard/ImagesPanel.tsx' }),
    toolUse('Bash', { command: 'npm run check:cycle > /tmp/x.log 2>&1', description: 'Run the focused check' }),
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } }),
    '',
  ].join('\n')
  expect(lastToolOf(tail)).toBe('Bash: Run the focused check')
  expect(lastToolOf(toolUse('Bash', { command: 'git   status\n --short' }))).toBe('Bash: git status --short')
  expect(lastToolOf(toolUse('Edit', { file_path: '/w/test/a/b.test.ts', old_string: 'a', new_string: 'b' }))).toBe('Edit: b.test.ts')
  expect(lastToolOf(toolUse('Skill', { skill: 'commit-skill:commit', args: 'S393 cycle 1' }))).toBe('Skill: commit-skill:commit')
  expect(lastToolOf(toolUse('Grep', { pattern: 'FeedbackLines' }))).toBe('Grep: FeedbackLines')
  expect(lastToolOf(toolUse('TaskStop', { task_id: 'x' }))).toBe('TaskStop')
  expect(lastToolOf(toolUse('Bash', { description: 'x'.repeat(80) })).length).toBe(48)
  expect(lastToolOf('not json\n')).toBe('')
})

test('a command with no description reads as the sentence said with it', () => {
  const cd = 'cd /Users/x/shop && npm test'
  expect(lastToolOf([said('1', 'The lamp in shelf.ts is lit. Writing the `result` now.'), ran('1', cd)].join('\n'))).toBe('Writing the result now.')
  // Two commands of one message share its sentence, and one said after the command counts too.
  expect(lastToolOf([said('1', 'Reading both files.'), ran('1', 'cat a'), ran('1', 'cat b')].join('\n'))).toBe('Reading both files.')
  expect(lastToolOf([ran('1', cd), said('2', 'All tests pass.')].join('\n'))).toBe('All tests pass.')
  // A sentence is not cut as short as a command, since the card cuts it to its width.
  const long = 'Checking the lamp again after the till has opened and closed twice'
  expect(lastToolOf([said('1', long), ran('1', cd)].join('\n'))).toBe(long)
  // A described command still reads as its description.
  expect(lastToolOf([said('1', 'Testing.'), ran('1', cd, 'Run the tests')].join('\n'))).toBe('Bash: Run the tests')
})

test('an action counts up from its own stamp, once it has run for 30 seconds', () => {
  const at = (line: string, ms: number): string => JSON.stringify({ ...JSON.parse(line), timestamp: new Date(ms).toISOString() })
  expect(lastActionOf([at(said('1', 'Testing.'), NOW - 9000), at(ran('1', 'npm test'), NOW - 8000)].join('\n'))).toEqual({ text: 'Testing.', sinceMs: NOW - 8000 })
  expect(lastActionOf([at(ran('1', 'npm test'), NOW - 8000), at(said('2', 'All pass.'), NOW - 3000)].join('\n'))).toEqual({ text: 'All pass.', sinceMs: NOW - 3000 })
  expect(lastActionOf(ran('1', 'ls')).sinceMs).toBe(null)
  expect([29, 30, 95, 3850].map(s => countUp(NOW - s * 1000, NOW))).toEqual(['', '0:30', '1:35', '1:04:10'])
  expect(countUp(null, NOW)).toBe('')
})

test('a command with no newer sentence reads without its cd', () => {
  expect(lastToolOf([said('1', 'Looking first.'), ran('1', 'ls'), ran('2', 'cd /Users/x/shop && npm test')].join('\n'))).toBe('Bash: npm test')
  expect(lastToolOf(ran('1', 'cd "/Users/x/my shop"; git status'))).toBe('Bash: git status')
  expect(lastToolOf(ran('1', 'cd /Users/x/shop\ngit log'))).toBe('Bash: git log')
  expect(lastToolOf(ran('1', 'cd /a && cd b && ls'))).toBe('Bash: ls')
  expect(lastToolOf(ran('1', 'cd /Users/x/shop'))).toBe('Bash: cd /Users/x/shop')
  // An agent's sentence is not the session's.
  expect(lastToolOf([said('9', 'I am an agent.', 'toolu_1'), ran('1', 'ls')].join('\n'))).toBe('Bash: ls')
})

test('logEventsOf reads tool calls, their inputs, nesting, task events and results from the marks', async () => {
  const events = logEventsOf(
    marks(
      '1:"type":"tool_use","id":"cut-off',
      skillMark(2, 'S1', 'simplify', 'over the changed'),
      taskMark(3, 'started', 'A1', 'local_agent'),
      resultMark(4, 'A1'),
      useMark(5, 'B1', 'Bash', '"command":"git diff --stat', 'A1'),
      taskMark(6, 'notification', 'A1'),
      'not a mark',
    ),
  )
  expect(events).toEqual([
    { kind: 'use', id: 'S1', name: 'Skill', detail: '', skill: 'simplify', args: 'over the changed', nested: false },
    { kind: 'task', step: 'started', id: 'A1', agent: true },
    { kind: 'result', id: 'A1' },
    { kind: 'use', id: 'B1', name: 'Bash', detail: 'git diff --stat', skill: '', args: '', nested: true },
    { kind: 'task', step: 'notification', id: 'A1', agent: false },
  ])
})

test("the log's marks hold a Skill call's name and args, from a real log line", async () => {
  // `grep -o` resumes after each match, as a global JS match does: an earlier mark must not take the skill's name.
  const line = '{"type":"tool_use","id":"R1","name":"Skill","input":{"skill":"code-review","args":"low abc..def"}}'
  const found = logMarksAfter(emptyLogMarks(), line).marks
  expect(found).toEqual(['1:"type":"tool_use","id":"R1","name":"Skill"', '1:"skill":"code-review","args":"low abc..def'])
  const bare = '{"type":"tool_use","id":"S1","name":"Skill","input":{"skill":"simplify"}}'
  const events = logEventsOf(logMarksText(logMarksAfter(emptyLogMarks(), bare)))
  expect(events).toEqual([{ kind: 'use', id: 'S1', name: 'Skill', detail: '', skill: 'simplify', args: '', nested: false }])
})

test('simplify fills by how many of its agents are back, then by its fixes, build and commit', async () => {
  const opened = [skillMark(1, 'S1', 'code-review', 'low abc'), skillMark(10, 'S2', 'simplify', 'over the range')]
  const fanned = [...opened, ...['A1', 'A2', 'A3', 'A4'].map((id, i) => taskMark(11 + i, 'started', id, 'local_agent'))]
  const fill = (...more: (string | string[])[]) => phaseFill('simplify', logEventsOf(marks(...fanned, ...more)))
  const none = fill()
  const two = fill(taskMark(20, 'notification', 'A2'), taskMark(21, 'notification', 'A4'))
  const all = fill(...['A1', 'A2', 'A3', 'A4'].map((id, i) => taskMark(20 + i, 'notification', id)))
  const fixed = fill(...['A1', 'A2', 'A3', 'A4'].map((id, i) => taskMark(20 + i, 'notification', id)), useMark(30, 'E1', 'Edit', '"file_path":"/x/a.ts'))
  const committed = fill(useMark(30, 'E1', 'Edit', '"file_path":"/x/a.ts'), skillMark(40, 'C1', 'commit-skill:commit', 'refactor: x'))
  expect(none).toBeLessThan(0.1)
  expect(near(two)).toBe(0.3)
  expect(near(all)).toBe(0.55)
  expect(near(fixed)).toBe(0.65)
  expect(near(committed)).toBe(0.9)
  // A second wave of agents does not draw the fill backwards.
  const wave = fill(taskMark(20, 'notification', 'A1'), taskMark(21, 'notification', 'A2'), taskMark(22, 'notification', 'A3'), taskMark(23, 'notification', 'A4'), taskMark(24, 'started', 'A5', 'local_agent'))
  expect(near(wave)).toBe(0.55)
  // A background build is no agent: it neither counts toward the fan-out nor holds it back.
  expect(near(fill(taskMark(16, 'started', 'K1', 'local_bash'), taskMark(20, 'notification', 'A2'), taskMark(21, 'notification', 'A4')))).toBe(0.3)
})

test('a phase creeps toward its next checkpoint as tool calls land, and never reaches it', async () => {
  const opened = skillMark(1, 'X1', 'code-review', 'xhigh 719d3f796..HEAD')
  const calls = (n: number) => Array.from({ length: n }, (_, i) => useMark(2 + i, `N${i}`, 'Bash', '"command":"git diff', 'X1'))
  const fills = [0, 5, 20, 60, 400].map(n => phaseFill('review xhigh', logEventsOf(marks(opened, ...calls(n)))))
  for (let i = 1; i < fills.length; i++) expect(fills[i]).toBeGreaterThan(fills[i - 1] ?? 1)
  expect(fills[4]).toBeLessThan(0.7)
  // The review's end is a checkpoint; a fix after it and its commit are the next two.
  const ended = marks(opened, ...calls(60), taskMark(80, 'notification', 'X1'))
  expect(near(phaseFill('review xhigh', logEventsOf(ended)))).toBe(0.7)
  expect(near(phaseFill('review xhigh', logEventsOf(marks(ended, skillMark(90, 'C1', 'commit-skill:commit', 'fix: y')))))).toBe(0.9)
  // Nothing fills past the cap.
  expect(phaseFill('review xhigh', logEventsOf(marks(ended, skillMark(90, 'C1', 'commit-skill:commit', 'fix: y'), ...calls(400))))).toBeLessThan(0.96)
})

test('a cycle opens at the last review low and fills by its first edit, its build and its commit', async () => {
  const before = [skillMark(1, 'C0', 'commit-skill:commit', 'cycle 1 of S1'), useMark(2, 'E0', 'Edit', '"file_path":"/x/old.ts'), skillMark(3, 'R0', 'code-review', 'low a~1..a')]
  const fill = (...more: (string | string[])[]) => phaseFill('cycle 2', logEventsOf(marks(...before, ...more)))
  // The last cycle's edit and commit sit before the opener, so they count for nothing here.
  expect(fill()).toBeLessThan(0.05)
  expect(near(fill(useMark(10, 'E1', 'Write', '"file_path":"/x/a.test.ts')))).toBe(0.2)
  expect(near(fill(useMark(10, 'E1', 'Edit', '"file_path":"/x/a.ts'), useMark(11, 'B1', 'Bash', '"command":"npm run check:cycle')))).toBe(0.5)
  expect(near(fill(useMark(10, 'E1', 'Edit', '"file_path":"/x/a.ts'), skillMark(12, 'C1', 'commit-skill:commit', 'cycle 2 of S1')))).toBe(0.8)
  // An edit inside an agent is the agent's, not the cycle's.
  expect(fill(useMark(10, 'E1', 'Edit', '"file_path":"/x/a.ts', 'A9'))).toBeLessThan(0.05)
})

test('the savor fills by its agents, the ship by its push, the archive by its commit and push', async () => {
  const savor = [skillMark(1, 'V1', 'sittings:savor', 'launch docs/briefs/x.md'), ...['A1', 'A2'].map((id, i) => taskMark(2 + i, 'started', id, 'local_agent'))]
  expect(near(phaseFill('savor', logEventsOf(marks(...savor, taskMark(5, 'notification', 'A1')))))).toBe(0.4)
  expect(near(phaseFill('savor', logEventsOf(marks(...savor, skillMark(9, 'C1', 'commit-skill:commit', 'step 0')))))).toBe(0.9)
  const shipped = [skillMark(1, 'X1', 'code-review', 'xhigh a..HEAD'), skillMark(2, 'P1', 'commit-skill:ship', 'autopilot run')]
  expect(phaseFill('shipping', logEventsOf(marks(...shipped)))).toBeLessThan(0.1)
  expect(near(phaseFill('shipping', logEventsOf(marks(...shipped, taskMark(3, 'notification', 'P1')))))).toBe(0.8)
  const archived = [...shipped, taskMark(3, 'notification', 'P1'), skillMark(4, 'C2', 'commit-skill:commit', 'archive commit')]
  expect(phaseFill('archiving', logEventsOf(marks(...archived)))).toBeLessThan(0.1)
  expect(near(phaseFill('archiving', logEventsOf(marks(...archived, resultMark(5, 'C2')))))).toBe(0.4)
  expect(near(phaseFill('archiving', logEventsOf(marks(...archived, resultMark(5, 'C2'), skillMark(6, 'P2', 'commit-skill:ship', 'archive push')))))).toBe(0.6)
})

test('no marks fill a phase to nothing, and an unknown phase reads from its first event', async () => {
  expect(phaseFill('simplify', [])).toBe(0)
  expect(phaseFill('observations', logEventsOf(marks(useMark(1, 'E1', 'Edit', '"file_path":"/x/a.ts'))))).toBeGreaterThan(0)
})
