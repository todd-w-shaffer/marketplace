## The `premise fails` class

A finding is `premise fails` when its fix would change one of the spec's decisions or a line the repo's checks
doc says launch mode may not change, or would add a decision that is a one-way door
(§ The product-critique reviewer, in `product-critique.md`, defines one) and that the spec does not make. Phase 3's "make the choice" does not reach it. The agent
records it and leaves the spec as it is: a decision belongs to whoever made it, and a run that makes or rewrites
one has stopped being the run the user agreed to.

**A fork that a ruling already settles is not `premise fails`.** Before the agent classifies a finding
`premise fails`, it reads the rulings the spec draws on: each ruling the spec cites, and each rulings document
the repo's checks doc names for the spec. When one of those rulings picks an option, the user has already made
the choice. The agent applies that option as `fixed`, names the ruling and its document in the changed decision,
and names them again in the findings row. The run does not stop on that finding. A finding stays `premise fails`
only when no ruling picks an option, or when two rulings pick different ones.

## The findings file

One Markdown table, one row per finding that survived the signal filter:

```
| Reviewer | Finding | Outcome |
|---|---|---|
| systems, integration | <one-line claim> | fixed |
```

`Outcome` is `fixed` (fix in spec), `noted` (code comment), `discarded` (not a problem) or `premise fails`. A `|`
inside a cell is written `\|`. A savor with no surviving finding writes the header and no rows.

## The stop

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

## Launch mode's summary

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
