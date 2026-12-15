# Run board

The board that shows what the sitting dispatcher is running, what waits, and what is stuck.

## Sitting state

**Sitting state**:
The one state a live sitting is in at a poll: running, held, stuck, waiting or unqueued. A sitting with none of these has shipped or is not on the board.
_Avoid_: status (status.json's word for the dispatcher's record)

**Running**:
A run of the sitting is live now.

**Stuck**:
The sitting's last ending did not go live and nothing runs or queues it again, or its queued node carries a stop. A stuck sitting that nothing holds is a root.

**Held**:
A stuck root keeps the sitting from launching, directly or through a chain of waits. Being held outranks being stuck.
_Avoid_: blocked (used for the root, not what it holds)

**Waiting**:
Queued and free to launch once its waits clear, including when the dispatcher holds it off a running run that touches the same paths.
_Avoid_: held (for a paths hold)

**Unqueued**:
The sitting's brief is on main and nothing queues it; it is Todd's to queue.

**Root**:
The stuck sitting, or the red deploy run, that a held sitting traces back to. A block on the board is one root and what it holds.

**Waits**:
Every sitting a sitting launches after: those on its brief's `After:` line, the `--after` run the dispatcher names, and the run holding it off shared paths.
