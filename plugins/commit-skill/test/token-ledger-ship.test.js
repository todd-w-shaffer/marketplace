'use strict';

// Drives bin/token-ledger ship as ship-run does, and priceShip in-process.
//
// Run: node --test plugins/commit-skill/test/token-ledger-ship.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const ship = require('../lib/ship');
const { BIN, sandbox, last, worktree } = require('./token-ledger-sandbox');

// ---------- ship ----------

test('ship from a branch with an upstream, on an unrecorded ship', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const base = sb.git(dir, 'rev-parse', 'origin/main');

  sb.tracked(dir, 's1', 'a.txt');
  sb.tracked(dir, 's1', 'b.txt');
  sb.commit(dir, 'c.txt'); // outside /commit
  sb.unrecorded(dir, 's1');

  sb.git(dir, 'push', '-q');
  sb.spend('s1', { input_tokens: 2.5e5 });
  const out = sb.ledger(dir, 's1', 'ship');
  const head = sb.git(dir, 'rev-parse', 'HEAD');

  assert.equal(out,
    '**Ship cost:** $2.25 across 3 commits (+ $0.25 ship overhead) · 100% lead · 0% subagent\n'
    + '  1 commit not tracked (committed outside /commit)\n');
  const ship = last(sb.rows(), 'ship');
  assert.equal(ship.range, `${base}..${head}`);
  assert.deepEqual(ship.commits.map((c) => c.matched), [true, true, false]);
  assert.equal(ship.untracked, 1);
  assert.equal(ship.cost.usd, 2.25);
  assert.equal(sb.marker(dir), null, 'ship clears its marker');
});

test('ship from a worktree branch with no upstream, on an unrecorded ship: base is origin/HEAD', (t) => {
  const sb = sandbox(t);
  const { main, wt } = worktree(sb);
  const base = sb.git(wt, 'rev-parse', 'origin/main');

  const sha = sb.tracked(wt, 's1', 'a.txt');
  sb.unrecorded(wt, 's1');

  sb.git(wt, 'push', '-q', 'origin', 'HEAD:main');
  sb.ledger(wt, 's1', 'ship');

  const ship = last(sb.rows(), 'ship');
  assert.equal(ship.range, `${base}..${sha}`);
  assert.deepEqual(ship.commits.map((c) => [c.sha, c.matched]), [[sha, true]]);
  assert.equal(ship.repo, wt);
  assert.equal(ship.project, main);
  assert.equal(ship.branch, 'feature');
});

test('a push by hand with no open ship is refused, not guessed from the target\'s reflog', (t) => {
  const sb = sandbox(t);
  const { wt } = worktree(sb);
  sb.tracked(wt, 's1', 'a.txt');
  sb.git(wt, 'push', '-q', 'origin', 'HEAD:main');
  const r = sb.ledgerRun(wt, 's1', ['ship']);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /no ship base/);
  assert.equal(last(sb.rows(), 'ship'), undefined);
});

test('a bare ship refuses another session\'s open ship, and leaves it open', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  sb.tracked(dir, 's1', 'a.txt');
  sb.spend('s2', { input_tokens: 1e6 });
  sb.unrecorded(dir, 's1');
  sb.git(dir, 'push', '-q');
  const r = sb.ledgerRun(dir, 's2', ['ship']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no ship base/);
  assert.equal(sb.marker(dir).session, 's1');
});

test('a ship whose every commit is already paid for writes no entry, prints nothing and closes', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const base = sb.git(dir, 'rev-parse', 'HEAD');
  const a = sb.tracked(dir, 's1', 'a.txt');
  sb.git(dir, 'push', '-q');
  process.env.TOKEN_LEDGER_MARKERS = sb.env.TOKEN_LEDGER_MARKERS;
  const open = () => {
    const own = ship.shipOf(dir, 's1', 'main');
    own.begin(ship.findTarget('main', false, dir));
    own.land(base, [a]);
  };
  open();
  sb.ledger(dir, 's1', 'ship');
  open();
  const r = sb.ledgerRun(dir, 's1', ['ship']);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.equal(sb.rows().filter((x) => x.kind === 'ship').length, 1);
  assert.equal(sb.marker(dir), null);
});

test('ship --stdin prices exactly the range it is handed, and leaves the open ship to its caller', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const base = sb.git(dir, 'rev-parse', 'origin/main');
  const a = sb.tracked(dir, 's1', 'a.txt');
  const b = sb.commit(dir, 'b.txt');
  const c = sb.tracked(dir, 's1', 'c.txt', { input_tokens: 2e6 });
  sb.unrecorded(dir, 's1');
  sb.git(dir, 'push', '-q');
  const r = sb.ledgerRun(dir, 's1', ['ship', '--stdin'], { input: JSON.stringify({ before: base, commits: [a, c] }) });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^\*\*Ship cost:\*\* \$3\.00 across 2 commits /);
  const ship = last(sb.rows(), 'ship');
  assert.deepEqual(ship.commits.map((x) => x.sha), [a, c], `not ${b}, which the range left out`);
  assert.equal(ship.range, `${base}..${c}`);
  assert.equal(ship.untracked, 0);
  assert.ok(sb.marker(dir), 'the caller closes the ship');
});

test('ship --stdin for a published branch records no range text', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const a = sb.tracked(dir, 's1', 'a.txt');
  sb.ledgerRun(dir, 's1', ['ship', '--stdin'], { input: JSON.stringify({ before: null, commits: [a] }) });
  const ship = last(sb.rows(), 'ship');
  assert.equal(ship.range, null);
  assert.deepEqual(ship.commits.map((x) => [x.sha, x.matched]), [[a, true]]);
});

test('ship --stdin refuses a range that is not {before, commits} and writes nothing', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  sb.tracked(dir, 's1', 'a.txt');
  for (const input of ['nope', JSON.stringify({ before: 'HEAD', commits: [] }), JSON.stringify({ before: null, commits: ['main'] })]) {
    const r = sb.ledgerRun(dir, 's1', ['ship', '--stdin'], { input });
    assert.equal(r.status, 1, input);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /ship --stdin/);
  }
  assert.equal(sb.rows().filter((x) => x.kind === 'ship').length, 0);
});

test('a bare ship on a ship ship-run recorded prices the recorded range and closes it', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const base = sb.git(dir, 'rev-parse', 'origin/main');
  const a = sb.tracked(dir, 's1', 'a.txt');
  process.env.TOKEN_LEDGER_MARKERS = sb.env.TOKEN_LEDGER_MARKERS;
  const own = ship.shipOf(dir, 's1', 'main');
  own.begin(ship.findTarget('main', false, dir));
  sb.git(dir, 'push', '-q');
  own.land(base, [a]);
  sb.commit(dir, 'later.txt'); // on HEAD, but never pushed by this ship
  sb.ledger(dir, 's1', 'ship');
  assert.deepEqual(last(sb.rows(), 'ship').commits.map((x) => x.sha), [a]);
  assert.equal(sb.marker(dir), null);
});

// ---------- priceShip, in-process ----------

const { priceShip } = require(BIN);

const entry = (sha, patch_id, usd, extra = {}) => ({
  kind: 'commit', sha, patch_id, cost: { usd, lead_usd: usd, sub_usd: 0, partial: false }, ...extra,
});
const shipped = (project, commits) => ({ kind: 'ship', project, commits });

test('priceShip matches by patch-id, then by sha, and leaves the rest untracked', () => {
  const rows = [entry('a1', 'pA', 1), entry('b1', null, 2), entry('zz', 'pZ', 9)];
  const p = priceShip(rows, [
    { sha: 'a2', patchId: 'pA', subject: 'add a' }, // rebased: same patch, new sha
    { sha: 'b1', patchId: 'pB', subject: 'add b' },
    { sha: 'c1', patchId: 'pC', subject: 'add c' },
  ], '/p');
  assert.deepEqual(p.commits.map((c) => [c.sha, c.matched, c.usd]), [['a2', true, 1], ['b1', true, 2], ['c1', false, null]]);
  assert.deepEqual([p.usd, p.leadUsd, p.subUsd, p.untracked, p.skipped, p.partial], [3, 3, 0, 1, 0, false]);
});

test('priceShip skips a commit an earlier ship paid for: by sha anywhere, by patch-id in this project only', () => {
  const rows = [
    entry('a1', 'pA', 1), entry('b1', 'pB', 2), entry('c1', 'pC', 4),
    shipped('/p', [{ sha: 'a1', patch_id: 'pA' }]),
    shipped('/other', [{ sha: 'x', patch_id: 'pB' }, { sha: 'c1', patch_id: 'pC' }]),
  ];
  const p = priceShip(rows, [
    { sha: 'a9', patchId: 'pA', subject: 'a' },
    { sha: 'b1', patchId: 'pB', subject: 'b' },
    { sha: 'c1', patchId: 'pC', subject: 'c' },
  ], '/p');
  assert.deepEqual(p.commits.map((c) => c.sha), ['b1']);
  assert.equal(p.skipped, 2);
  assert.equal(p.usd, 2);
});

test('priceShip pays each entry once, and takes an unmatched sync-with subject as /ship\'s docs commit', () => {
  const rows = [entry('a1', 'pA', 1, { cost: { usd: 1, lead_usd: 0.5, sub_usd: 0.5, partial: true } })];
  const p = priceShip(rows, [
    { sha: 'a1', patchId: 'pA', subject: 'add a' },
    { sha: 'a3', patchId: 'pA', subject: 'add a again' },
    { sha: 'd1', patchId: 'pD', subject: 'docs(x): sync with add a' },
  ], '/p');
  assert.deepEqual(p.commits.map((c) => [c.sha, c.matched, Boolean(c.docs)]), [['a1', true, false], ['a3', false, false], ['d1', false, true]]);
  assert.deepEqual([p.usd, p.leadUsd, p.subUsd, p.untracked, p.partial], [1, 0.5, 0.5, 1, true]);
});
