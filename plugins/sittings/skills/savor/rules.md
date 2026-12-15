## Rules

- **Never grow scope.** Do not add features, cycles, phases, or new files to the touchlist.
- **Never shrink scope.** Do not remove features, defer work the spec committed to, or weaken acceptance criteria.
- **Tighten only.** Fix incorrect assumptions, add missing edge case handling within existing scope, clarify ambiguous language, flag test breakage the TDD plan missed, and make each proposed test able to fail for the reason it names.
- **Respect design decisions.** If the spec chose approach A over B, do not re-litigate. Only flag if approach A literally won't compile or has a bug.
- **Fresh context is the point.** The agents don't see the conversation that produced the spec. Their naivete is the value — they'll ask "wait, does this actually work?" about things the author assumed.
- **Launch mode never asks; it stops.** § Launch mode says where its questions go and when it stops.
- **One pass.** Savor runs once. If the user wants another round after fixes, they invoke `/savor` again. Don't recursively self-audit.
- **No implementation.** Savor edits the spec markdown. It never creates or modifies source code, tests, or build files. That's the implementer's job.
