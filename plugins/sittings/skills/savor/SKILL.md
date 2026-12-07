---
name: savor
description: >-
  Pre-implementation spec audit. Structural review (systems correctness +
  codebase integration + testing strategy when the spec has a TDD plan) plus
  contextual personas chosen per-spec to cover blind spots the structural
  reviewers can't see. Tightens without growing or shrinking scope. Two modes:
  decision mode is the planning pass, which probes each decision's premise,
  presses the decisions as product calls and records the user's answers; launch
  mode is the full savor at the start of a run, which never asks and stops on a
  failed premise.
  Triggered by: "/savor", "savor this spec", "review this spec before shipping",
  "/savor decision", "decision pass", "/savor launch", "savor this at launch".
user_invocable: true
---

# Savor

Slow down before shipping. Spawn fresh-context reviewers against a spec to find things that are obvious from a clean perspective but invisible after hours of design work.

The mandate is **tighten, not grow or shrink**. Findings fix corner cases, clarify ambiguities, flag test breakage, and correct assumptions — they never add features, remove scope, or re-litigate design decisions.

## Input

The user provides a path to a spec (markdown). If no path is given, ask which spec.

## Modes

The first argument picks the mode:

| Invocation | Mode | What runs |
|---|---|---|
| `/savor <spec>` | full | Phases 1 to 4, as written below |
| `/savor decision <spec>` | decision | § Decision mode: the planning pass |
| `/savor launch <spec> <findings file>` | launch | § Launch mode: Phases 1, 2 and 2b, then Phase 3 in a fresh agent |
| `/savor launch <spec> <findings file> <since sha> <spec sha>` | launch, delta pass | § The delta pass: Phase 1, then reviewers on what changed since an earlier launch savor |

A first argument that is neither `decision` nor `launch` is the spec path, and the mode is full. A `/savor`
invocation picks its mode from its first argument only. A request made in words, with no `/savor` invocation,
picks a mode only when it asks for that mode by name ("run a decision pass", "savor this at launch"), with the
same required arguments. In decision and
launch mode every argument in the mode's row is required: a missing one is a usage error, so state the row's
invocation as `Usage:` and stop. Launch mode's two trailing arguments come as a pair or not at all: one alone is a
usage error. Neither mode searches for a spec, and launch mode needs the findings file
because a caller that runs headless reads the findings from it.

Decision and launch modes read the repo's checks doc (§ Repo checks) for five things the skill does not name:
the status line each mode writes, the lines launch mode may not change, the size check launch mode runs after
its edits, the rulings documents a spec draws on, and the command that names the decisions in scope for decision
mode. Where the doc names none of them, each mode leaves the status line as it is, launch mode runs no size
check, protects the spec's decisions only, and reads only the rulings the spec cites, and decision mode presses
every decision.

## Phase 1: Context Gathering

Read the spec completely. Then identify every file the spec will modify (look for a "File touchlist" or "Modified" section — most specs have one). Read each of those files in full. Also read:

- `CLAUDE.md` — project conventions, test commands, commit style
- Any existing tests for the files being modified (e.g., `*_test.go`, `*.bats`, `*.test.ts`)
- If a knowledge graph exists (`graphify-out/GRAPH_REPORT.md`), read it to understand coupling beyond the direct touchlist

Build a mental model of: what the spec changes, what code it touches, what tests exist, and what downstream consumers depend on the APIs being modified.

### Staleness check

Before launching reviewers, verify that the spec's key claims match the current codebase. Grep for every function, type, method, constant, and event name the spec references, unless the repo has `docs/savor-checks.md`: its report already covers those searches, so skip the grep and work from the report (see Repo checks) instead of running the same search twice. Flag mismatches immediately — don't burn reviewer tokens on stale premises. Common staleness patterns:

- Spec says "Add `FooHelper`" but `FooHelper` already exists (shipped in an earlier cycle)
- Spec references `EventX` but the event was renamed or removed
- Spec lists a file as "Created" in the touchlist but the file already exists
- Spec assumes a struct field or method signature that has since changed

For each mismatch found, edit the spec inline (correct the claim, update the touchlist, fix the code example) and note it in a `## Staleness fixes applied` scratch section at the bottom of the spec. Delete this scratch section after Phase 3 merges everything.

This step is cheap (a few greps) and consistently saves reviewer attention for real design issues.

### Repo checks

If the repo has `docs/savor-checks.md`, read it now and follow it before Phase 2. It names the repo's own
mechanical checks (usually a script that prints a report), what to clear in the spec before reviewers launch,
and the lines each reviewer adds to its prompt. Hand each reviewer that report, so it judges what the report
flags instead of re-running the searches.

When writing a repo's checks script: it reports raw search hits, and the differences between those hits and
the paths the spec names. It never parses the spec's prose to infer intent, such as whether a file is
"mentioned" or a symbol is "deleted". A file counts as named only by its exact path, or a directory that holds
it. A symbol counts as deleted only by a list the spec keeps for that purpose. A hit the spec doesn't account
for goes to a reviewer as a raw hit.

## Phase 2: Structural Review

Pick the contextual personas and check the historical reviewer's trigger first (§ Phase 2b), then launch every reviewer **in one message**: systems and integration always, testing strategy whenever the spec proposes tests (see Agent 3's trigger), and the Phase 2b picks. Each gets the spec path and a brief of what files to read. No agent sees another's findings — independent perspectives are the point.

Every reviewer brief in this skill ends with the **reviewer footer**: "Report as a numbered list. Do not suggest scope changes. Keep it under 400 words."

### Agent 1: Systems Reviewer

"You are a systems programmer reviewing a spec for correctness before implementation."

This agent reads the spec against the **language and runtime**. It looks for:

- **Type mismatches** — does the spec propose returning a pointer where the underlying store holds values? Does it assume mutability where copies are returned?
- **Concurrency** — what runs on which goroutine/thread? Could a proposed side effect (I/O, syscall) block a hot path? Are shared data structures accessed safely?
- **API contracts** — do proposed method signatures hold under all call patterns? Are there off-by-one risks, nil/zero edge cases, or ordering assumptions?
- **Memory and performance** — does the spec's cost analysis hold? Are buffer sizes reasonable? Could a loop or scan become expensive at scale?
- **Semantic drift** — does a proposed change subtly alter the meaning of an existing return value, counter, or flag in a way callers won't expect?

Instruct the agent: "For each finding: what the issue is, why it matters, and what the fix is if obvious. Only flag things that would cause test failures, bugs, or silent behavioral changes." Then the reviewer footer.

### Agent 2: Integration Reviewer

"You are a developer who knows this codebase, reviewing a spec for integration issues."

This agent reads the spec against the **codebase as it exists today**. It looks for:

- **Naming collisions** — does a proposed name conflict with an existing type, method, variable, or constant?
- **Test breakage** — which *existing* tests assert behavior that the spec changes? Will they fail, and does the spec's TDD plan account for updating them? (The tests the spec *proposes* belong to Agent 3.)
- **Consumer impact** — what widgets, commands, or modules call the APIs being changed? Will they see different behavior (different counts, different return types, new nil cases)?
- **Event/data flow** — does the spec assume a particular ordering, batching, or timing of data arrival that the actual code doesn't guarantee?
- **Convention mismatch** — does the spec follow the project's patterns (test naming, constant placement, error handling, struct initialization) or accidentally introduce a new one?
- **Missing state transitions** — are there events, modes, or lifecycle moments the spec doesn't handle (reset, shutdown, reconnect, first-run)?

Instruct the agent: "For each finding: what the spec says, what the code actually does, and whether it's a problem." Then the reviewer footer.

### Agent 3: Testing-Strategy Reviewer

**Trigger:** launch when the spec proposes tests — a TDD plan, RED steps, a test file in the touchlist, or named mutations. Skip for documentation-only specs and specs with no test plan; say so in the Phase 4 summary. This trigger is mechanical, so the agent is structural and never takes a contextual slot.

"You are a test engineer reviewing the tests a spec proposes, before any of them is written."

This agent reads the spec's **test plan** against the test harness and doubles as they exist today. The question it answers is not "is there enough coverage" but "can each proposed test prove what the spec says it proves". It looks for:

- **Red for the right reason** — will each RED test fail before the fix *because of the fault*, not because of a compile error, a missing import, or a hang? Is it still red at its step, or does an earlier cycle turn it green by accident?
- **Fail, not hang** — a test that waits on something that never settles (a reply, a timer, a stream) runs to the runner's timeout under its mutation, and a hang reads as a survived mutation. Does the plan bound the wait inside the test?
- **Mutation per test** — does each test name the mutation that proves it can fail, and would that mutation actually be caught? Flag a test whose only proof is "it passes".
- **Doubles model the contract** — does each fake, mock, or stub behave like the real dependency on the property the test depends on (abort, streaming, redirects, ordering, error shape)? A double more helpful or more blind than the real transport hides the fault.
- **Real writer, not seeds** — does a contract or invariant test go through the code path that writes the data in production, or through hand-built fixtures that can drift from it?
- **Races have a deterministic twin** — a test that relies on timing or interleaving needs a sequential twin that pins the same rule without depending on the schedule.
- **What the suite cannot see** — which behavior the spec commits to has no test that could observe it (chunk boundaries, encodings, wiring between two units that are each tested alone)? Name it, and name the one fixture or test that would make it visible, or say it belongs in the spec's residues.
- **Level** — is each test at the level that can see the fault (unit vs integration vs route)? Where is the wiring between tested units left untested?

Instruct the agent: "For each finding: which proposed test, what it cannot prove as written, and the smallest change that fixes it. Tighten only the tests the spec already commits to; do not propose coverage for behavior the spec does not change. A fixture that exposes a gap in committed behavior counts as tightening." Then the reviewer footer.

## Phase 2b: Contextual Personas

Before Phase 2 launches anything, read the spec one more time and ask:
**what risk surfaces does this spec expose that the structural reviewers
are blind to?**

Pick 1–2 contextual personas whose expertise covers those surfaces. They launch
in the same message as the Phase 2 agents.

**Announce your picks before launching.** Example:

> This spec has an interaction model (clicks, overlays, key cycling) and calls
> an external API, so I'm adding a **terminal UX reviewer** and a
> **reliability / failure-modes reviewer**.

### Persona selection guide

Match personas to what the spec actually touches — not every spec needs extras.
Pure plumbing specs (rename a field, add a config key) get 0.

| Spec touches…                        | Persona                          | Looks for…                                                                                       |
|---------------------------------------|----------------------------------|--------------------------------------------------------------------------------------------------|
| Interaction model (keys, clicks, mouse, overlays) | **UX / interaction reviewer**   | Hit-target ergonomics, discoverability, feedback loops, dismiss/toggle semantics, muscle-memory conflicts |
| External APIs or network              | **Reliability / failure-modes reviewer** | Timeout/retry behavior, partial failure, idempotency, backpressure, error surface coverage        |
| Visual rendering pipeline             | **Visual fidelity reviewer**     | Terminal compatibility, color space assumptions, animation frame budget, layout overflow, glyph width math |
| Security or trust boundaries          | **Attacker persona**             | Input validation, privilege escalation, injection surfaces, trust boundary crossings               |
| Data migration or schema change       | **Data integrity reviewer**      | Backward compatibility, zero-downtime migration, rollback path, data loss scenarios                |
| Deep-history touchlist (§ The Historical Reviewer) | **Historical reviewer** | Re-litigation of reverted approaches, eroded rationale of origin commits, dormant-area risk, re-introduction patterns (cites SHAs) |

Most specs get 1 contextual persona. Specs that touch two surfaces in the table
get 2. Cap at 2 — more dilutes focus. There is no chaos-engineer row: its one
recurring finding, a race test with no deterministic twin, is on Agent 3's
checklist, and runtime ordering and TOCTOU belong to the systems reviewer.

The historical reviewer is mechanically triggered, so it launches in
addition to the judgment picks and does not count against the cap of 2.

Each contextual persona gets the same brief structure as the structural agents:
a role sentence, the spec path, the files to read, and the checklist of what to
look for, then the reviewer footer.

### The Historical Reviewer (embedded brief)

Unlike the structural-pattern personas above (whose checklists are constructed
per-spec to match the risk surface), the historical reviewer's brief is fixed
— the mining steps and disciplines port unchanged from spec to spec. Use the
brief below verbatim when this reviewer triggers.

**Trigger:** launch the historical reviewer when the touchlist contains at
least one file that exists at HEAD with >10 commits of history. Skip when
all touchlist files are net-new, all have ≤10 commits, or the spec is
documentation-only. The doc-only skip applies to `docs/**/*.md` and
`README*.md` only — `**/SKILL.md`, `**/CLAUDE.md`, and `agents/**.md` count
as executable prompt code and trigger the reviewer normally.

**Announce the pick:** *"This spec touches files with deep history, so I'm
adding a **historical reviewer**."*

**Brief (pass to the agent verbatim, with `<history script>` replaced by the absolute path of this skill's
`scripts/history.sh`, then append the reviewer footer):**

> You are a regression auditor reviewing a spec against the git history of
> touched files. Flag four specific patterns. You are not writing provenance
> narrative — that's a separate command. Your job is bounded findings that
> change Phase 3's classification.
>
> **Mining: one call.** Run `bash <history script> <each touchlist file>`
> from the repository, as its own Bash call, with no `cd`, pipe or loop
> around it. Do not run the git commands it runs yourself: a worktree's
> isolation guard refuses a chained or looping git call. Its header states
> its output. It does, in order:
>
> - **Setup.** It prints the repo and whether the clone is shallow. If
>   `shallow: true`, the >10-commit trigger, origin, and dormancy results
>   are all structurally misleading: note it in `investigation_notes`,
>   prefix every finding with `(shallow clone — provenance is
>   approximate)`, and continue. If it exits 2 (not in a git repo), abort
>   the reviewer and write a single `investigation_notes` line.
> - **The per-file gate and the cap.** It mines only files with more than
>   10 commits, at most 5, the 5 with the most commits; each other file
>   prints `skipped:` with its reason, and `overflow:` lists the files past
>   the cap. Copy each skip and the overflow into `investigation_notes`.
>   Skip `Create:` entries before you run it.
> - **Origin**, the first commit, followed through renames, with its body.
>   Read the rationale. If the body is terse ("initial commit", "add
>   file"), note that: eroded-rationale findings need a quotable stated
>   reason to land. If the origin's subject looks like a rename, note
>   "origin uncertain (likely rename)" in `investigation_notes` and treat
>   eroded-rationale findings for that file as low-confidence.
> - **Inflection**, up to 3 commits whose subject names a refactor,
>   migrate, rewrite, rip out, flip, introduce, deprecate, split or merge,
>   or whose body is over 5 lines.
> - **Recent**, the last 10 commits, whatever timeframe they span. Use it
>   to judge whether the spec's premise matches what people have actually
>   been doing in the file lately, and as the cross-reference set for
>   re-introduction-pattern findings.
> - **Dormant**, `yes` when no commit touched the file in 90 days. Merges
>   count here: on merge-heavy branches a file with only merge commits in
>   the last 90 days is still "being paid attention to."
>
> **Empty-result discipline.** A section that prints nothing gets a
> one-line entry in `investigation_notes` under `empty mining steps`. Do
> not fabricate findings from missing data.
>
> **Symbol resolution (opportunistic).** If the spec names symbols rather
> than paths, try LSP to map symbol → file:line. If LSP is unavailable,
> fall back to grep across the touchlist files. **Mandatory
> `investigation_notes` line:** record which resolution path was taken —
> `lsp`, `grep`, or `direct` (spec named paths). Without this line,
> synthesis can't tell whether file references are precise or fuzzy, and
> the easiest way to lose this step is to silently skip it.
>
> **Findings categories (each finding gets exactly one tag):**
>
> - **re-litigation** — the spec re-proposes an approach that a prior
>   inflection commit explicitly tried and reverted. Cite both SHAs.
> - **eroded rationale** — the origin commit's stated reason still holds,
>   and the spec breaks the constraint motivating the code. Quote the
>   origin's body.
> - **dormant-area risk** — the file has no commits in the last 90 days.
>   Downstream consumers may have drifted from commit-history assumptions.
> - **re-introduction pattern** — three or more prior commits to this
>   file each re-introduced the same class of bug or undid the same
>   change. Cite the SHAs.
>
> **Category precedence:** if a finding fits both **re-litigation** and
> **eroded rationale**, tag re-litigation (the revert SHA is stronger
> citation). **re-introduction pattern** requires ≥3 prior commits with
> the same shape — a file with 11–14 commits cannot meaningfully surface
> this category; skip it (note in `investigation_notes`) and let the
> other three categories carry the file.
>
> **Output format (reproduce this skeleton verbatim per finding — do not
> collapse into prose):**
>
> ```
> N. [<category-tag>] <one-line summary>
>    File: <path>
>    SHAs: <abc123>, <def456>
>    Detail: <2–3 sentences of specifics, with quoted bodies if relevant>
> ```
>
> End with the `investigation_notes` section (always emit, even when empty
> — use `(none)` placeholders so synthesis can tell "checked, found
> nothing" from "forgot to check"):
>
> ```
> investigation_notes:
> - skipped files: <path: reason | (none)>
> - shallow clone: <yes — caveat applied | no>
> - resolution path: <lsp | grep | direct>
> - low-confidence origins (likely rename): <path | (none)>
> - empty mining steps: <path: step | (none)>
> - terse origin bodies (rationale unjudgeable): <path | (none)>
> ```
>
> **Discipline:**
>
> - **No redesigns.** No "this file has churned a lot, consider redesigning."
> - **Cite SHAs.** Every finding references at least one commit.
> - **State gaps.** Don't pad with weak findings.
> - **Weak-finding test:** for each candidate, ask "would this change a
>   Phase 3 classification decision — fix-in-spec, code-comment, or
>   discard?" If the answer is "no, this is a vague historical
>   observation," drop it.
> - **Budget:** the 400-word cap excludes `investigation_notes`. Over it,
>   drop the weakest findings first; never truncate SHAs or quoted commit
>   bodies mid-finding.


**Default Phase 3 classification heuristics** (still subject to the signal
filter):

- **re-litigation** → usually *fix in spec* (change the proposed approach)
  or *code comment* if the spec keeps it consciously.
- **eroded rationale** → usually *fix in spec* (re-evaluate against the
  still-valid constraint) or *code comment* documenting the constraint.
- **re-introduction pattern** → usually *code comment* at the recurring
  site, warning future editors.
- **dormant-area risk** → usually *code comment* surfacing the
  under-attended status, or *discard* when no concrete consequence
  emerges. This category is informational by nature; the signal filter
  trims aggressively here — expected, not a bug.

## Phase 3: Synthesize

When all agents return (Phase 2 + 2b), merge their findings. Tag each finding with the reviewer that raised it (several tags when reviewers converged). Apply two filters before classifying:

**Signal filter:** For each finding, ask: "would this change code behavior or prevent a test failure?" If not — if it's stylistic preference, vague caution, or a theoretical concern with no concrete trigger — discard it. Reviewers casting a wide net is expected; your job is to narrow. Aim for fewer, sharper findings over comprehensive coverage.

**Resolve, don't punt:** When a finding identifies a real issue, resolve it in the spec right now. Do not leave it as a "risk to remember" or "consideration for implementation." If the fix is obvious, apply it. If it requires a design choice, make the choice and document the reasoning. The spec should leave this phase tighter than it entered — no loose threads for the implementer to carry.

For each surviving finding, classify:

- **Fix in spec** — the spec text is wrong or incomplete, update it
- **Code comment** — the spec is fine but the implementation needs a specific explanatory comment at a specific location (name the file and the function/block)
- **Not a problem** — the reviewer flagged something that's actually handled; discard
- **Premise fails** — launch mode only; § Launch mode defines it

Present the merged findings as a numbered list with classifications. Then immediately apply all "fix in spec" items — edit the spec file directly. For "code comment" items, add a note in the relevant spec section with the exact location (e.g., "Add a comment in `handleEvent()` explaining why X is safe here").

## Phase 4: Summary

Present what changed:

```
Savor: [spec name]
  Structural: systems + integration [+ testing strategy, or "(no test plan)"]
  Contextual: [persona names, or "none — pure plumbing"]
  Findings: N total (X fixed in spec, Y noted for code comments, Z discarded)
  Kept by reviewer: [reviewer: count, ... — a converged finding counts for each]
  Sections modified: [list]
  No scope changes.
```

The `Contextual:` line lists every persona that actually ran. When
nothing contextual ran, write `"none — pure plumbing"`.

The `Kept by reviewer:` line counts findings that survived the signal
filter, per reviewer. It exists so a persona that stops earning its place
can be cut on evidence rather than gut: a reviewer with zero kept findings
across many savors is a candidate for removal.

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


### The product-critique reviewer

**Brief (pass to the agent verbatim, then append the reviewer footer):**

> You are a product owner's sparring partner, reviewing a spec's decisions before they are settled. You press
> the decisions themselves: product direction, user behaviour, business trade-offs. You do not review how the
> spec is built.
>
> 1. Press only the decisions in scope (the `In scope:` line), and read the rest of the spec as context. For each
>    decision in scope, say whether it is a **one-way door** (costly or impossible to undo once shipped: stored
>    data, a public URL, a promise to users, a name others depend on) or a **two-way door** (cheap to change
>    later).
> 2. Test each decision against concrete scenarios: a named kind of user doing a named thing, or a business event
>    such as growth, a price change, a vendor change or a support request. Say what the decision does in each.
> 3. For each decision where a scenario goes badly, write a question for the user, with two to four options and
>    what each option costs.
> 4. Stay out of implementation and architecture: no naming, file layout, test plan, performance or code
>    structure. Another review covers those.
> 5. Where a decision rests on a claim about the code that looks false, name the claim in one line, marked
>    `premise:`, and do not investigate it. A separate agent reads the code.
> 6. Where a change to a decision in scope makes a decision out of scope wrong, name that decision by its number
>    in one line, marked `knock-on:`, with the reason. Press it no further.
> 7. One decision per item: its door, the scenarios, and the question, or `no question` with the reason.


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

## Launch mode

Launch mode is the full savor, run on the tree the spec will change, at the start of the run that implements it.
It runs Phases 1, 2 and 2b as a full savor does, and differs in three ways:

1. **It never asks.** It makes no `AskUserQuestion` call. A question the lead would put to the user goes into
   the `lead` scratch file, and the Phase 3 agent classifies it.
2. **The lead edits nothing in the spec, and judges no finding.** The session that implements the spec does not
   judge its own spec's findings. In Phase 1, each fix the staleness check or the repo checks doc tells the lead to
   make in the spec goes into the `lead` scratch file, one numbered finding per fix, instead of into the spec.
   Each reviewer's prompt names that file as claims the lead already knows are stale, so no reviewer spends
   turns finding them again.
3. **Phase 3 runs in one fresh agent**, with the `premise fails` class below.

**The findings file must not exist when the run starts.** If it does, state that the path is taken and stop, so
an old table can never pass for this run's.

### The handoff to the Phase 3 agent

Make a new, empty scratch directory for this run (under the session's scratchpad if it has one, else a new
temporary directory), so no file from an earlier run is read as this run's. Write `lead.md` there before the
reviewers launch. Each Phase 2 and 2b reviewer's prompt ends with: `Write your full answer to
<directory>/<name>.md with the Write tool, never a heredoc or another Bash command, then reply with that
path only.` The names are `systems`, `integration`,
`testing-strategy`, `historical`, and each persona's name in lowercase with every run of other characters as one
hyphen (`reliability-failure-modes-reviewer`). When every reviewer returns, create an empty file for any reviewer
whose file does not exist. Do not summarise, merge or filter an answer.

Then launch one fresh agent, in the same working tree, with no worktree isolation, because it edits the spec in
place. Give it the spec path, the repo's checks doc path (or `none`), the checks report's path, the findings file
path, the path of this `SKILL.md`, the scratch files' paths, the list of reviewers that ran, the reviewers
skipped with the reason (`testing strategy: no test plan`), and this brief:

> Read § Phase 2b's historical classification heuristics, § Phase 3, § Phase 4 and § Launch mode of the
> `SKILL.md` at the path given, and the repo's checks doc. Apply § Phase 3 to the spec at the path given, with
> the reviewers' files as the findings; a reviewer's file name is its tag. Do not apply a `premise fails` fix.
> Then run the size check the checks doc names, if it names one. If nothing stops the run, set the status line
> to the wording the checks doc names for launch mode, if it names one. Write the findings table to the findings
> file. Answer with the summary § Launch mode states, and nothing else. Ask the user nothing. Do not commit.

The lead prints the agent's summary as it is. If the agent returns nothing, or the findings file does not exist
after it returns, the lead prints the stop block `Stop: agent failed — the Phase 3 agent wrote no findings file.`
with the paths of the spec and the scratch directory in place of a question and options, then the summary line
`Stop: agent failed`, and stops. The spec may hold part of the agent's edits.

### The `premise fails` class

A finding is `premise fails` when its fix would change one of the spec's decisions or a line the repo's checks
doc says launch mode may not change, or would add a decision that is a one-way door (§ Decision mode's critique
brief defines one) and that the spec does not make. Phase 3's "make the choice" does not reach it. The agent
records it and leaves the spec as it is: a decision belongs to whoever made it, and a run that makes or rewrites
one has stopped being the run the user agreed to.

**A fork that a ruling already settles is not `premise fails`.** Before the agent classifies a finding
`premise fails`, it reads the rulings the spec draws on: each ruling the spec cites, and each rulings document
the repo's checks doc names for the spec. When one of those rulings picks an option, the user has already made
the choice. The agent applies that option as `fixed`, names the ruling and its document in the changed decision,
and names them again in the findings row. The run does not stop on that finding. A finding stays `premise fails`
only when no ruling picks an option, or when two rulings pick different ones.

### The findings file

One Markdown table, one row per finding that survived the signal filter:

```
| Reviewer | Finding | Outcome |
|---|---|---|
| systems, integration | <one-line claim> | fixed |
```

`Outcome` is `fixed` (fix in spec), `noted` (code comment), `discarded` (not a problem) or `premise fails`. A `|`
inside a cell is written `\|`. A savor with no surviving finding writes the header and no rows.

### The stop

Launch mode stops when a finding is `premise fails`, or when the size check the repo's checks doc names fails on
the spec after the edits. The summary then opens with one block per cause, each `premise fails` finding its own:

```
Stop: <premise fails | size check> — <one line: the premise that fails, or the size check and its number>
  Question: <what the user decides>
  Options:
    A. <option> — <what the code does under it>
    B. <option> — <what the code does under it>
```

The edits and the findings file stay in place, uncommitted, for the caller. The repo's own rules say what the
caller does next.

### The delta pass

Launch mode given `<since sha>` and `<spec sha>` reviews only what changed since an earlier savor of this
spec, a full savor at planning or a launch savor. `<since sha>` is the base that savor ran at. `<spec sha>` is the commit that holds the spec as that savor
left it. The caller supplies both; the skill reads neither from the spec.

1. **Run Phase 1 whole**: the staleness check and the repo checks, as launch mode does.
2. **Check the pair and build two deltas in one call:** `bash <this skill's directory>/scripts/delta.sh <since sha>
   <spec sha> <spec> <scratch directory> <path>...`, as its own Bash call, from the repository. The paths are the
   ones the repo checks report names, or every path the spec names in backticks when there is no report. The
   script's header states the checks and the two files. It writes `spec-delta.diff`, the spec's diff since
   `<spec sha>` with each hunk that changes only the status line left out, because the caller rewrites that line
   on every relaunch, and `code-delta.diff`, the paths' diff since `<since sha>` with the spec left out. It prints
   each file's changed-line count. When it prints `full pass: <check>` and exits 3, run the full launch pass
   instead, and the summary's `Delta:` line says which check failed.
3. **Read the deltas** at those two paths.
4. **Both deltas empty: no reviewer runs.** Write the findings file with the header and no rows, set the status
   line as launch mode does, and print the summary. No Phase 3 agent runs.
5. **Otherwise, launch the reviewers the deltas call for, in one message.** Systems and integration always run. Testing strategy
   runs when either delta touches the spec's test plan or a test file. The historical reviewer runs only when the
   code delta is not empty. Pick personas from § Phase 2b's guide by what the deltas touch, not by the whole spec.
   Each prompt carries both delta paths and this line: `Judge what these deltas change, and what they break in the
   rest of the spec. The rest of the spec was savored at <since sha>; do not review it again.`
6. **Phase 3 runs in one fresh agent**, as § The handoff to the Phase 3 agent states, with `premise fails` and the
   stop unchanged. Give it the two delta paths beside the reviewers' files, and both shas, which it copies into
   the summary's `Delta:` line as given.

### Launch mode's summary

Any `Stop:` blocks come first. Then the Phase 4 summary, with its first line `Savor (launch): [spec name]`, its
`Findings:` line counting `W premise fails` beside the other three, and two more lines after `Sections modified:`:

```
  Findings file: <path>
  Stop: none | premise fails | size check | premise fails + size check | agent failed
```

A delta pass adds a line after `Stop:`, and each reviewer it skipped goes on the `Structural:` or `Contextual:`
line as `<name> (no delta)`:

```
  Delta: since <since sha>, spec at <spec sha> | none, both deltas empty | full pass, <the check that failed>
```

## Rules

- **Never grow scope.** Do not add features, cycles, phases, or new files to the touchlist.
- **Never shrink scope.** Do not remove features, defer work the spec committed to, or weaken acceptance criteria.
- **Tighten only.** Fix incorrect assumptions, add missing edge case handling within existing scope, clarify ambiguous language, flag test breakage the TDD plan missed, and make each proposed test able to fail for the reason it names.
- **Respect design decisions.** If the spec chose approach A over B, do not re-litigate. Only flag if approach A literally won't compile or has a bug.
- **Fresh context is the point.** The agents don't see the conversation that produced the spec. Their naivete is the value — they'll ask "wait, does this actually work?" about things the author assumed.
- **Launch mode never asks; it stops.** § Launch mode says where its questions go and when it stops.
- **One pass.** Savor runs once. If the user wants another round after fixes, they invoke `/savor` again. Don't recursively self-audit.
- **No implementation.** Savor edits the spec markdown. It never creates or modifies source code, tests, or build files. That's the implementer's job.
