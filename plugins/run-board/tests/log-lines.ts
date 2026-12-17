// Run log lines as Claude Code writes them, for the run log tests and the board tests that draw a run.
import { emptyRunLog, phaseFill, runLogAfter } from '../hooks/run-log'
import type { Action, LogEvent } from '../hooks/run-log'

// One assistant line: a sentence or a tool call, under a message id and a tool id where given; one inside an agent names the agent's call.
export const saidOrDid = (
  content: string | { name: string; input: object },
  { message, tool, parent }: { message?: string; tool?: string; parent?: string } = {},
): string => {
  const block = typeof content === 'string' ? { type: 'text', text: content } : { type: 'tool_use', ...(tool === undefined ? {} : { id: tool }), ...content }
  return JSON.stringify({ type: 'assistant', message: { ...(message === undefined ? {} : { id: message }), content: [block] }, parent_tool_use_id: parent || null })
}
// One event as Claude Code logs it: a message's blocks come a line each, under one id.
export const said = (id: string, text: string, parent?: string): string => saidOrDid(text, { message: id, parent })
export const ran = (id: string, command: string, description?: string, parent?: string): string =>
  saidOrDid({ name: 'Bash', input: { command, ...(description === undefined ? {} : { description }) } }, { message: id, parent })

// A tool call with its id, in a line of its own; one inside an agent names the agent's call.
export const useLine = (id: string, name: string, input: Record<string, unknown> = {}, nestedIn?: string): string =>
  saidOrDid({ name, input }, { tool: id, parent: nestedIn })
export const skillLine = (id: string, skill: string, args: string): string => useLine(id, 'Skill', args === '' ? { skill } : { skill, args })
// A task's start, progress or end, as the session logs it for an agent or a background command.
export const taskLine = (step: 'started' | 'progress' | 'notification', id: string, type = ''): string =>
  JSON.stringify({ type: 'system', subtype: `task_${step}`, task_id: 'a1', run_id: 'r1', tool_use_id: id, ...(type === '' ? {} : { task_type: type }) })
export const resultLine = (id: string, content = 'ok'): string =>
  JSON.stringify({ type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content }] } })
// More than 256 KiB of tool results, to come after a call; they name no call, so they give no events.
export const longResults = (): string[] =>
  Array.from({ length: 300 }, () => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'x'.repeat(1000) }] } }))
// A line with its stamp at `ms`.
export const stamped = (line: string, ms: number): string => JSON.stringify({ ...JSON.parse(line), timestamp: new Date(ms).toISOString() })

/** A log of the lines given, each a line, as a read of its complete lines gets it. */
export const logOf = (...lines: (string | string[])[]): string => lines.flat().join('\n')
/** The events one read of the whole log `text` gives. */
export const eventsOf = (text: string): LogEvent[] => runLogAfter(emptyRunLog(), text).events
/** The action one read of a log of the lines given gives. */
export const actionOf = (...lines: (string | string[])[]): Action => runLogAfter(emptyRunLog(), logOf(...lines)).action
/** The fill of the phase `label` over a log of the lines given. */
export const fillOf = (label: string, ...lines: (string | string[])[]): number => phaseFill(label, eventsOf(logOf(...lines)))

// The events a log's lines give: a tool call, a task's step, a tool result.
export const use = (id: string, name: string, more: Partial<{ detail: string; skill: string; args: string; nested: boolean }> = {}): LogEvent => ({
  kind: 'use',
  id,
  name,
  detail: '',
  skill: '',
  args: '',
  nested: false,
  ...more,
})
export const task = (step: 'started' | 'progress' | 'notification', id: string, agent = false): LogEvent => ({ kind: 'task', step, id, agent })
export const result = (id: string): LogEvent => ({ kind: 'result', id })
