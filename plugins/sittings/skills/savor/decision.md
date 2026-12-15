## Decision mode

Decision mode is the planning pass. It runs while the spec's author and the user are still talking, so a wrong
product call is caught in prose, before a structural savor treats it as settled. It launches no structural
reviewer, no contextual persona and no historical reviewer.

**Decision mode needs a user to answer.** If the `AskUserQuestion` tool is not available, as in a headless run,
state `Decision mode needs a user to answer its questions.` and stop before any agent launches.

1. **Read** the spec completely, and `CLAUDE.md` if it is not already in context.
2. **Run the repo checks** (§ Repo checks). Hand the report to both agents, and clear no flag in the spec.
3. **Name the scope.** Run the scope command the repo's checks doc names on the spec. Its list is the scope: each
   item opens with the words of a decision in scope. An empty list launches no agent: go to step 8. A command
   that fails, an answer the checks doc does not describe, a checks doc that names no command, or a spec with no
   decisions section puts every decision in scope, and the summary says why. An item that does not open with a
   decision number is no decision: both agents read it as context.
4. **Launch two fresh agents in parallel**, each with the spec path, the checks report and an `In scope:` line
   that holds the list, or `every decision`. Neither sees the other's answer. Both read the whole spec as
   context. A decision out of scope is settled: no probe, no critique, no question.
5. **Settle the critique's premises and knock-ons.** Collect each `premise:` line in the critique that names a
   claim missing from the prober's list, and each `knock-on:` line. Add each `knock-on:` decision to the scope.
   Send the premises and the knock-on decisions to the prober in one follow-up message (`SendMessage` to the
   agent's name), and count its answers with the rest in the summary.
6. **Choose the questions.** Ask only about a decision in scope. A decision that already carries a ruling (the
   user's words and a date) is settled: ask it again only when a premise it rests on answers `fails`. Of the open
   decisions, ask a one-way door, a decision whose premise answers `fails`, and a two-way door for which the
   critique wrote a question. Drop the rest, and count them in the summary.
7. **Ask.** In the message, before the question tool: one sentence on what is happening, then a good/bad table
   for each question, then your recommended pick. Then ask every question in one `AskUserQuestion` call, a second
   only when the questions outnumber what one call holds. Each option says in plain words what changes for the
   user or the product, and the recommended option comes first, marked `(Recommended)`. No file path, symbol or
   count goes in an option; the measurement goes in the message.
8. **Record.** Write each answer into the spec's decisions: the decision as ruled, the user's own words in
   quotes, and today's date. A failed premise the user rules on becomes a decision, not a fix. Then set the status
   line to the wording the repo's checks doc names for decision mode.

Decision mode edits nothing else in the spec: no fact, cycle, inventory row or touchlist entry.

### The premise prober

**Brief (pass to the agent verbatim, then append the reviewer footer):**

> You check the premises of a spec's decisions against the code as it is today. You do not judge whether a
> decision is a good idea.
>
> 1. List each decision in scope (the `In scope:` line) that rests on a claim about existing code: that a
>    function handles a case, that a file holds a value, that a script reads a line, that nothing else calls a
>    name. Read the rest of the spec as context only.
> 2. For each claim, read the code that would show it. Use the checks report first; read the file where the
>    report does not answer.
> 3. Answer `holds` or `fails` for each claim, with the file and the symbol you read, and one sentence of what the
>    code does. A claim you cannot settle by reading is `unread`, with the reason.
> 4. One claim per item: the decision's number, the claim, the answer, the read. Suggest no change to the spec.

### Decision mode's summary

```
Savor (decision): [spec name]
  Scope: N of M decisions | every decision, <why>
  Agents: premise prober + product critique | none, empty scope
  Premises: N hold, M fail, K unread
  Questions: N asked, M dropped (settled, or two-way with no question)
  Decisions recorded: [numbers]
  Status line: [the wording written, or "unchanged — the checks doc names none"]
```

`N` counts the items of the scope command's list that open with a decision number, and the `knock-on:` decisions
added to them. `M` counts the numbered decisions in
the spec's decisions section.
