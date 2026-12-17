// Run log lines as Claude Code writes them, for the run log tests and the board tests that draw a run.
import { emptyRunLog, runLogAfter } from '../hooks/run-log'
import type { LogEvent } from '../hooks/run-log'

// One event as Claude Code logs it: a message's blocks come a line each, under one id.
export const saidOrDid = (id: string, block: object, parent: string | null = null): string =>
  JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { id, content: [block] } })
export const said = (id: string, text: string, parent: string | null = null): string => saidOrDid(id, { type: 'text', text }, parent)
export const ran = (id: string, command: string, description?: string, parent: string | null = null): string =>
  saidOrDid(id, { type: 'tool_use', name: 'Bash', input: { command, ...(description === undefined ? {} : { description }) } }, parent)

// A tool call with its id, in a line of its own; one inside an agent names the agent's call.
export const useLine = (id: string, name: string, input: Record<string, string> = {}, nestedIn = ''): string =>
  JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] }, parent_tool_use_id: nestedIn === '' ? null : nestedIn })
export const skillLine = (id: string, skill: string, args: string): string => useLine(id, 'Skill', args === '' ? { skill } : { skill, args })
// A task's start, progress or end, as the session logs it for an agent or a background command.
export const taskLine = (step: 'started' | 'progress' | 'notification', id: string, type = ''): string =>
  JSON.stringify({ type: 'system', subtype: `task_${step}`, task_id: 'a1', run_id: 'r1', tool_use_id: id, ...(type === '' ? {} : { task_type: type }) })
export const resultLine = (id: string): string => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: 'ok' }] } })
// A fill to two places, so a checkpoint's fraction compares exactly.
export const near = (x: number | null): number | null => (x === null ? null : Math.round(x * 100) / 100)
/** A log of the lines given, each a line, as a read of its complete lines gets it. */
export const logOf = (...lines: (string | string[])[]): string => lines.flat().join('\n')
/** The events one read of the whole log `text` gives. */
export const eventsOf = (text: string): LogEvent[] => runLogAfter(emptyRunLog(), text).events
