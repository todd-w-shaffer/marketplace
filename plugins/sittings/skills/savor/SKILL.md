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
| `/savor <spec>` | full | Phases 1 to 4: Phases 1, 2 and 2b below, § Phase 3 and § Phase 4 in `synthesis.md` |
| `/savor decision <spec>` | decision | § Decision mode: the planning pass |
| `/savor launch <spec> <findings file>` | launch | § Launch mode: Phases 1, 2 and 2b, then Phase 3 in a fresh agent |
| `/savor launch <spec> <findings file> <since sha> <spec sha>` | launch, delta pass | § The delta pass: Phase 1, then reviewers on what changed since an earlier launch savor |

Each reader loads the files its row names, from this skill's directory: each file in "Loads whole" before it
starts, and each file in "Loads when" only when that row's condition holds.

| Reader | Loads whole | Loads when |
|---|---|---|
| full-mode lead | `SKILL.md`, `synthesis.md`, `rules.md` | `historical-reviewer.md`, when the historical reviewer triggers |
| decision lead | `SKILL.md`, `decision.md`, `product-critique.md`, `rules.md` | none: decision mode launches no historical reviewer |
| launch lead | `SKILL.md`, `launch.md`, `launch-findings.md`, `synthesis.md`, `rules.md` | `historical-reviewer.md`, when the historical reviewer triggers |
| historical reviewer | `historical-reviewer.md`, as the lead passes it | none |
| Phase 3 agent | `synthesis.md`, `launch-findings.md`, `rules.md` | `product-critique.md`, when a finding would add a decision |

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

**Reviewer models:** launch testing strategy and the historical reviewer with the Agent tool's `model: "sonnet"`. Launch systems, integration and every other contextual persona with no `model`, so they run on the session's own model. This holds in full mode, launch mode and the delta pass.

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

That cap is the only limit on reviewers. They are read-only, so a limit on
concurrent agents from memory or project instructions does not apply. Launch
every persona whose surface the spec touches, up to 2, and never fold a
persona's checklist into another reviewer to save an agent.

Each contextual persona gets the same brief structure as the structural agents:
a role sentence, the spec path, the files to read, and the checklist of what to
look for, then the reviewer footer.

### The Historical Reviewer (brief in `historical-reviewer.md`)

Unlike the structural-pattern personas above (whose checklists are constructed
per-spec to match the risk surface), the historical reviewer's brief is fixed
— the mining steps and disciplines port unchanged from spec to spec. Use the
brief in `historical-reviewer.md` verbatim when this reviewer triggers.

**Trigger:** launch the historical reviewer when the touchlist contains at
least one file that exists at HEAD with >10 commits of history. Skip when
all touchlist files are net-new, all have ≤10 commits, or the spec is
documentation-only. The doc-only skip applies to `docs/**/*.md` and
`README*.md` only — `**/SKILL.md`, `**/CLAUDE.md`, and `agents/**.md` count
as executable prompt code and trigger the reviewer normally.

**Announce the pick:** *"This spec touches files with deep history, so I'm
adding a **historical reviewer**."*

**Brief:** read `historical-reviewer.md` in this skill's directory, and pass its brief to the agent verbatim,
with `<history script>` replaced by the absolute path of this skill's `scripts/history.sh`, then append the
reviewer footer.
