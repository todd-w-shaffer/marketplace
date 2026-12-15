## Historical classification heuristics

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
- **Premise fails** — launch mode only; § The `premise fails` class, in `launch-findings.md`, defines it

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
