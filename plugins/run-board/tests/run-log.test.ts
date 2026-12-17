import { expect, test } from 'claude-code/testing'

import { countUp } from '../hooks/board'
import { growingFile } from '../hooks/growing-file'
import type { FilePort } from '../hooks/growing-file'
import { emptyRunLog, lastActionOf, phaseFill, runLogAfter } from '../hooks/run-log'
import { eventsOf, logOf, near, ran, resultLine, said, skillLine, taskLine, useLine } from './log-lines'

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

test('a run log gives tool calls, their inputs, nesting, task events and results from its marks', async () => {
  const events = eventsOf(
    logOf(
      '"tool_use","id":"cut-off"}]}}',
      skillLine('S1', 'simplify', 'over the changed'),
      taskLine('started', 'A1', 'local_agent'),
      resultLine('A1'),
      useLine('B1', 'Bash', { command: 'git diff --stat' }, 'A1'),
      taskLine('notification', 'A1'),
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
  // A global match resumes after each match: an earlier mark must not take the skill's name.
  const line = '{"type":"tool_use","id":"R1","name":"Skill","input":{"skill":"code-review","args":"low abc..def"}}'
  expect(eventsOf(line)).toEqual([{ kind: 'use', id: 'R1', name: 'Skill', detail: '', skill: 'code-review', args: 'low abc..def', nested: false }])
  const bare = '{"type":"tool_use","id":"S1","name":"Skill","input":{"skill":"simplify"}}'
  const events = eventsOf(bare)
  expect(events).toEqual([{ kind: 'use', id: 'S1', name: 'Skill', detail: '', skill: 'simplify', args: '', nested: false }])
})

test('a run log keeps its newest 8000 events, however many marks each line holds', async () => {
  // An agent's call is three marks: its id and name, its input, and the agent it belongs to.
  const calls = Array.from({ length: 3000 }, (_, i) => useLine(`N${i}`, 'Bash', { command: 'ls' }, 'A1'))
  const events = eventsOf(logOf(skillLine('V1', 'sittings:savor', 'launch x'), ...calls))
  expect(events.length).toBe(3001)
  expect(events[0]).toEqual({ kind: 'use', id: 'V1', name: 'Skill', detail: '', skill: 'sittings:savor', args: 'launch x', nested: false })
  const more = Array.from({ length: 6000 }, (_, i) => useLine(`M${i}`, 'Read'))
  expect(eventsOf(logOf(...calls, ...more))[0]).toEqual({ kind: 'use', id: 'N1000', name: 'Bash', detail: 'ls', skill: '', args: '', nested: true })
})

test('simplify fills by how many of its agents are back, then by its fixes, build and commit', async () => {
  const opened = [skillLine('S1', 'code-review', 'low abc'), skillLine('S2', 'simplify', 'over the range')]
  const fanned = [...opened, ...['A1', 'A2', 'A3', 'A4'].map((id, i) => taskLine('started', id, 'local_agent'))]
  const fill = (...more: (string | string[])[]) => phaseFill('simplify', eventsOf(logOf(...fanned, ...more)))
  const none = fill()
  const two = fill(taskLine('notification', 'A2'), taskLine('notification', 'A4'))
  const all = fill(...['A1', 'A2', 'A3', 'A4'].map((id, i) => taskLine('notification', id)))
  const fixed = fill(...['A1', 'A2', 'A3', 'A4'].map((id, i) => taskLine('notification', id)), useLine('E1', 'Edit', { file_path: '/x/a.ts' }))
  const committed = fill(useLine('E1', 'Edit', { file_path: '/x/a.ts' }), skillLine('C1', 'commit-skill:commit', 'refactor: x'))
  expect(none).toBeLessThan(0.1)
  expect(near(two)).toBe(0.3)
  expect(near(all)).toBe(0.55)
  expect(near(fixed)).toBe(0.65)
  expect(near(committed)).toBe(0.9)
  // A second wave of agents does not draw the fill backwards.
  const wave = fill(taskLine('notification', 'A1'), taskLine('notification', 'A2'), taskLine('notification', 'A3'), taskLine('notification', 'A4'), taskLine('started', 'A5', 'local_agent'))
  expect(near(wave)).toBe(0.55)
  // A background build is no agent: it neither counts toward the fan-out nor holds it back.
  expect(near(fill(taskLine('started', 'K1', 'local_bash'), taskLine('notification', 'A2'), taskLine('notification', 'A4')))).toBe(0.3)
})

test('a phase creeps toward its next checkpoint as tool calls land, and never reaches it', async () => {
  const opened = skillLine('X1', 'code-review', 'xhigh 719d3f796..HEAD')
  const calls = (n: number) => Array.from({ length: n }, (_, i) => useLine(`N${i}`, 'Bash', { command: 'git diff' }, 'X1'))
  const fills = [0, 5, 20, 60, 400].map(n => phaseFill('review xhigh', eventsOf(logOf(opened, ...calls(n)))))
  for (let i = 1; i < fills.length; i++) expect(fills[i]).toBeGreaterThan(fills[i - 1] ?? 1)
  expect(fills[4]).toBeLessThan(0.7)
  // The review's end is a checkpoint; a fix after it and its commit are the next two.
  const ended = logOf(opened, ...calls(60), taskLine('notification', 'X1'))
  expect(near(phaseFill('review xhigh', eventsOf(ended)))).toBe(0.7)
  expect(near(phaseFill('review xhigh', eventsOf(logOf(ended, skillLine('C1', 'commit-skill:commit', 'fix: y')))))).toBe(0.9)
  // Nothing fills past the cap.
  expect(phaseFill('review xhigh', eventsOf(logOf(ended, skillLine('C1', 'commit-skill:commit', 'fix: y'), ...calls(400))))).toBeLessThan(0.96)
})

test('a cycle opens at the last review low and fills by its first edit, its build and its commit', async () => {
  const before = [skillLine('C0', 'commit-skill:commit', 'cycle 1 of S1'), useLine('E0', 'Edit', { file_path: '/x/old.ts' }), skillLine('R0', 'code-review', 'low a~1..a')]
  const fill = (...more: (string | string[])[]) => phaseFill('cycle 2', eventsOf(logOf(...before, ...more)))
  // The last cycle's edit and commit sit before the opener, so they count for nothing here.
  expect(fill()).toBeLessThan(0.05)
  expect(near(fill(useLine('E1', 'Write', { file_path: '/x/a.test.ts' })))).toBe(0.2)
  expect(near(fill(useLine('E1', 'Edit', { file_path: '/x/a.ts' }), useLine('B1', 'Bash', { command: 'npm run check:cycle' })))).toBe(0.5)
  expect(near(fill(useLine('E1', 'Edit', { file_path: '/x/a.ts' }), skillLine('C1', 'commit-skill:commit', 'cycle 2 of S1')))).toBe(0.8)
  // An edit inside an agent is the agent's, not the cycle's.
  expect(fill(useLine('E1', 'Edit', { file_path: '/x/a.ts' }, 'A9'))).toBeLessThan(0.05)
})

test('the savor fills by its agents, the ship by its push, the archive by its commit and push', async () => {
  const savor = [skillLine('V1', 'sittings:savor', 'launch docs/briefs/x.md'), ...['A1', 'A2'].map((id, i) => taskLine('started', id, 'local_agent'))]
  expect(near(phaseFill('savor', eventsOf(logOf(...savor, taskLine('notification', 'A1')))))).toBe(0.4)
  expect(near(phaseFill('savor', eventsOf(logOf(...savor, skillLine('C1', 'commit-skill:commit', 'step 0')))))).toBe(0.9)
  const shipped = [skillLine('X1', 'code-review', 'xhigh a..HEAD'), skillLine('P1', 'commit-skill:ship', 'autopilot run')]
  expect(phaseFill('shipping', eventsOf(logOf(...shipped)))).toBeLessThan(0.1)
  expect(near(phaseFill('shipping', eventsOf(logOf(...shipped, taskLine('notification', 'P1')))))).toBe(0.8)
  const archived = [...shipped, taskLine('notification', 'P1'), skillLine('C2', 'commit-skill:commit', 'archive commit')]
  expect(phaseFill('archiving', eventsOf(logOf(...archived)))).toBeLessThan(0.1)
  expect(near(phaseFill('archiving', eventsOf(logOf(...archived, resultLine('C2')))))).toBe(0.4)
  expect(near(phaseFill('archiving', eventsOf(logOf(...archived, resultLine('C2'), skillLine('P2', 'commit-skill:ship', 'archive push')))))).toBe(0.6)
})

test('no marks fill a phase to nothing, and an unknown phase reads from its first event', async () => {
  expect(phaseFill('simplify', [])).toBe(0)
  expect(phaseFill('observations', eventsOf(logOf(useLine('E1', 'Edit', { file_path: '/x/a.ts' }))))).toBeGreaterThan(0)
})

// ---------- one read for the action and the events ----------

/** A log in memory whose reads each return at most the next of `steps` bytes, so reads stop inside lines and characters. */
function chunkedFile(text: string, steps: readonly number[]) {
  const file = { data: new TextEncoder().encode(text), n: 0 }
  const port: FilePort = {
    size: async () => file.data.length,
    bytes: async (_, offset, length) => file.data.slice(offset, offset + Math.min(length, steps[file.n++ % steps.length] ?? length)),
  }
  return { port, write: (next: string) => void (file.data = new TextEncoder().encode(next)) }
}

const stamped = (line: string, s: number): string => JSON.stringify({ ...JSON.parse(line), timestamp: new Date(NOW - s * 1000).toISOString() })

// A session that says what it does, an agent that talks over it, and a command with no description, as one log.
const RUN_LOG = [
  stamped(skillLine('S1', 'sittings:savor', 'launch docs/briefs/x.md'), 90),
  stamped(taskLine('started', 'A1', 'local_agent'), 89),
  stamped(said('1', 'Reading the shelf first. Then the till.'), 80),
  stamped(said('9', 'I am the agent, looking around.', 'A1'), 79),
  stamped(ran('9', 'ls -la', undefined, 'A1'), 78),
  stamped(ran('1', 'cd /w && cat shelf.ts'), 77),
  stamped(resultLine('A1'), 70),
  stamped(taskLine('notification', 'A1'), 69),
  stamped(said('9', 'The agent is done here.', 'A1'), 60),
  stamped(useLine('E1', 'Edit', { file_path: '/w/till.ts' }), 50),
  stamped(said('2', 'Running the tests 🎞 now.'), 40),
  stamped(ran('2', 'npm test'), 39),
  stamped(said('9', 'An agent sentence after the call.', 'A1'), 30),
].join('\n')

test('a log read in uneven chunks gives the action, its start and the events one read of the whole log gives', async () => {
  const whole = runLogAfter(emptyRunLog(), RUN_LOG)
  expect(whole.action).toEqual({ text: 'Running the tests 🎞 now.', sinceMs: NOW - 39000 })
  expect(whole.events.map(e => `${e.kind} ${e.id}`)).toEqual(['use S1', 'task A1', 'result A1', 'task A1', 'use E1'])
  const text = `${RUN_LOG}\n`
  for (const steps of [[1], [7, 31, 3], [113, 2, 64], [text.length]]) {
    for (let grown = 0; grown <= text.length; grown += 41) {
      const { port, write } = chunkedFile(text.slice(0, grown), steps)
      const log = growingFile(emptyRunLog(), runLogAfter)
      await log.read(port, '/log', 'run')
      write(text)
      const read = await log.read(port, '/log', 'run')
      expect(read === null ? null : { action: read.action, events: read.events }).toEqual({ action: whole.action, events: whole.events })
    }
  }
})

test('a log replaced by a shorter one reads as the shorter log alone', async () => {
  // Its command shares a message id with the old log's last, so a sentence kept from the old log would name it.
  const shorter = `${stamped(ran('2', 'git status'), 19)}\n`
  const { port, write } = chunkedFile(`${RUN_LOG}\n`, [97, 5])
  const log = growingFile(emptyRunLog(), runLogAfter)
  await log.read(port, '/log', 'run')
  write(shorter)
  const read = await log.read(port, '/log', 'run')
  expect(read?.action).toEqual({ text: 'Bash: git status', sinceMs: NOW - 19000 })
  expect(read?.events).toEqual([])
})
