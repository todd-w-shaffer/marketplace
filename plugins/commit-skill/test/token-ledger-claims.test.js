'use strict';

// Drives which commits a bin/token-ledger ship claims: rebases, stacked
// branches, and /ship's docs commits.
//
// Run: node --test plugins/commit-skill/test/token-ledger-claims.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { SHIP_DOCS, shipDocsSubjects } = require('./cases');
const { run } = require('./gate-sandbox');
const { sandbox, last, worktree } = require('./token-ledger-sandbox');

// ---------- the rebase risk ----------
//
// An unrecorded ship's marker holds the target's sha from before the push. On a
// non-fast-forward rejection the ship runs `git pull --rebase` and pushes
// again, so base..HEAD then spans the commits the rebase pulled in.

function raceToMain(sb) {
  const a = sb.repo('work-a');
  const b = sb.repo('work-b');

  // Session A commits first but has not pushed.
  sb.tracked(a, 'sA', 'a.txt');
  sb.unrecorded(a, 'sA');

  // Session B ships its own commit in the meantime.
  const bSha = sb.tracked(b, 'sB', 'b.txt', { input_tokens: 3e6 });
  sb.unrecorded(b, 'sB');
  sb.git(b, 'push', '-q');
  sb.ledger(b, 'sB', 'ship');

  // A's push is rejected; /ship pulls with rebase and pushes once more.
  assert.notEqual(sb.gitStatus(a, 'push', '-q'), 0, 'first push is rejected');
  sb.git(a, 'pull', '-q', '--rebase');
  sb.git(a, 'push', '-q');
  sb.ledger(a, 'sA', 'ship');

  const ships = sb.rows().filter((r) => r.kind === 'ship');
  return { bSha, shipA: ships.find((r) => r.session === 'sA') };
}

test('rebase between an unrecorded ship opening and its push: the ship claims only its own commits', (t) => {
  const sb = sandbox(t);
  const { bSha, shipA } = raceToMain(sb);
  assert.ok(!shipA.commits.some((c) => c.sha === bSha));
  assert.equal(shipA.commits.length, 1);
  assert.equal(shipA.skipped, 1);
  assert.equal(shipA.cost.usd, 1);
});

// ---------- review findings ----------

test('a branch stacked on a shipped branch claims only its own commits', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  sb.git(dir, 'checkout', '-q', '-b', 'parent');
  sb.tracked(dir, 's1', 'p.txt', { input_tokens: 3e6 });
  sb.unrecorded(dir, 's1');
  sb.git(dir, 'push', '-q', '-u', 'origin', 'parent');
  sb.ledger(dir, 's1', 'ship');

  sb.git(dir, 'checkout', '-q', '-b', 'child');
  const c = sb.tracked(dir, 's1', 'c.txt');
  sb.unrecorded(dir, 's1');
  sb.git(dir, 'push', '-q', 'origin', 'HEAD:child');
  const out = sb.ledger(dir, 's1', 'ship');

  const ship = last(sb.rows(), 'ship');
  assert.deepEqual(ship.commits.map((x) => x.sha), [c]);
  assert.equal(ship.cost.usd, 1);
  assert.match(out, /^\*\*Ship cost:\*\* \$1\.00 across 1 commit /);
});

for (const subject of new Set([...shipDocsSubjects(), ...SHIP_DOCS])) {
  test(`/ship's own docs commit is not reported as untracked: "${subject}"`, (t) => {
    const sb = sandbox(t);
    const dir = sb.repo();

    sb.tracked(dir, 's1', 'a.txt');
    sb.unrecorded(dir, 's1');
    sb.git(dir, 'push', '-q');
    fs.writeFileSync(path.join(dir, 'README'), 'updated\n');
    sb.git(dir, 'commit', '-q', '-am', subject);
    sb.git(dir, 'push', '-q');
    const out = sb.ledger(dir, 's1', 'ship');

    assert.equal(out, '**Ship cost:** $1.00 across 1 commit (+ $0.00 ship overhead) · 100% lead · 0% subagent\n');
    const ship = last(sb.rows(), 'ship');
    assert.equal(ship.untracked, 0);
    assert.deepEqual(ship.commits.map((c) => Boolean(c.docs)), [false, true]);
    assert.match(sb.ledger(dir, 's1', 'report'), /\n1 ship · 1 commit · /);
  });
}

test('a /commit docs commit that says "sync with" is still paid for, not taken as /ship\'s', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  sb.spend('s1', { input_tokens: 1e6 });
  fs.writeFileSync(path.join(dir, 'README'), 'synced\n');
  sb.git(dir, 'add', 'README');
  sb.git(dir, 'commit', '-q', '-m', 'docs(readme): sync with upstream API');
  sb.ledger(dir, 's1', 'commit', '--sha', sb.git(dir, 'rev-parse', 'HEAD'));
  sb.unrecorded(dir, 's1');
  sb.git(dir, 'push', '-q');
  const out = sb.ledger(dir, 's1', 'ship');

  assert.match(out, /^\*\*Ship cost:\*\* \$1\.00 across 1 commit /);
  const ship = last(sb.rows(), 'ship');
  assert.equal(ship.untracked, 0);
  assert.deepEqual(ship.commits.map((c) => [c.matched, Boolean(c.docs)]), [[true, false]]);
});

test('a docs commit that is not /ship\'s sync is still untracked', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  sb.tracked(dir, 's1', 'a.txt');
  sb.unrecorded(dir, 's1');
  fs.writeFileSync(path.join(dir, 'README'), 'updated\n');
  sb.git(dir, 'commit', '-q', '-am', 'docs(readme): fix a typo');
  sb.git(dir, 'push', '-q');
  sb.ledger(dir, 's1', 'ship');

  const ship = last(sb.rows(), 'ship');
  assert.equal(ship.untracked, 1);
  assert.deepEqual(ship.commits.map((c) => Boolean(c.docs)), [false, false]);
});

test('patch ids survive color.ui=always in the user\'s git config', (t) => {
  const sb = sandbox(t);
  fs.writeFileSync(path.join(sb.env.HOME, '.gitconfig'), '[color]\n\tui = always\n');
  const dir = sb.repo();

  const sha = sb.tracked(dir, 's1', 'a.txt');
  const plain = run('sh', ['-c', `git -c color.ui=never show ${sha} | git patch-id --stable`],
    { cwd: dir, env: sb.env }).stdout.split(' ')[0];
  assert.match(plain, /^[0-9a-f]{40}$/);
  assert.equal(last(sb.rows(), 'commit').patch_id, plain);
});

test('a repo without origin/HEAD: a new branch ships from origin/main', (t) => {
  const sb = sandbox(t);
  const { wt } = worktree(sb);
  sb.git(wt, 'remote', 'set-head', 'origin', '-d');
  const base = sb.git(wt, 'rev-parse', 'origin/main');

  const sha = sb.tracked(wt, 's1', 'a.txt');
  sb.unrecorded(wt, 's1');
  sb.git(wt, 'push', '-q', '-u', 'origin', 'feature');
  sb.ledger(wt, 's1', 'ship');

  const ship = last(sb.rows(), 'ship');
  assert.equal(ship.range, `${base}..${sha}`);
  assert.deepEqual(ship.commits.map((c) => c.matched), [true]);
});

test('one ledger entry is claimed once per ship, even when a later commit repeats its patch', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  sb.tracked(dir, 's1', 'a.txt');
  sb.git(dir, 'revert', '--no-edit', 'HEAD');
  sb.commit(dir, 'a.txt'); // the same patch again, outside /commit
  sb.unrecorded(dir, 's1');
  sb.git(dir, 'push', '-q');
  sb.ledger(dir, 's1', 'ship');

  const ship = last(sb.rows(), 'ship');
  assert.deepEqual(ship.commits.map((c) => c.matched), [true, false, false]);
  assert.equal(ship.untracked, 2);
  assert.equal(ship.cost.usd, 1);
});
