'use strict';

// Drives bin/ship-run against a bare origin made in the sandbox: the target,
// the push, the outcome decided by fetch, and the refusals.
//
// Run: node --test plugins/commit-skill/test/ship-run.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { run } = require('./gate-sandbox');
const { setup } = require('./ship-run-sandbox');

test('lands a clean branch and reports its commits, push lines and untracked files', (t) => {
  const { repo, sb, shipRun, write, commit, remoteSha } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const a = commit('a.txt');
  const b = commit('b.txt');
  write('scratch.txt');
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(r.json.target, 'origin/main');
  assert.equal(r.json.before, before);
  assert.deepEqual(r.json.commits, [{ sha: a, subject: 'add a.txt' }, { sha: b, subject: 'add b.txt' }]);
  assert.deepEqual(r.json.untracked, ['scratch.txt']);
  assert.deepEqual(r.json.changed, [{ status: 'A', path: 'a.txt' }, { status: 'A', path: 'b.txt' }]);
  assert.deepEqual(r.json.retries, { rebase: 0, transport: 0 });
  assert.match(r.json.push_lines[0], /^ {3}[0-9a-f]+\.\.[0-9a-f]+ {2}HEAD -> main$/);
  assert.equal(r.json.output_tail, undefined);
  assert.equal(remoteSha(), b);
});

test('an empty range is nothing to push', (t) => {
  const { shipRun } = setup(t);
  const r = shipRun();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.outcome, 'nothing-to-push');
});

test('a tracked change refuses before any fetch', (t) => {
  const { repo, sb, shipRun, write, commit, teammate } = setup(t);
  commit('a.txt');
  teammate('t.txt');
  const seen = sb.git(repo, 'rev-parse', 'origin/main');
  write('README', 'changed\n');
  const r = shipRun();
  assert.equal(r.status, 2);
  assert.deepEqual(r.json, { outcome: 'dirty', files: ['README'], next: 'run /commit first' });
  assert.equal(sb.git(repo, 'rev-parse', 'origin/main'), seen, 'ship-run fetched');
});

test('a rebase left in progress refuses', (t) => {
  const { repo, shipRun, commit } = setup(t);
  commit('a.txt');
  fs.mkdirSync(path.join(repo, '.git', 'rebase-merge'));
  const r = shipRun();
  assert.equal(r.status, 2);
  assert.equal(r.json.outcome, 'dirty');
});

test('a rebase stopped on a conflict names the rebase, not /commit', (t) => {
  const { repo, sb, shipRun, commit, teammate } = setup(t);
  commit('f.txt', 'mine\n');
  teammate('f.txt', 'theirs\n');
  sb.git(repo, 'fetch', '-q');
  assert.notEqual(run('git', ['rebase', 'origin/main'], { cwd: repo, env: sb.env }).status, 0);
  const r = shipRun();
  assert.equal(r.status, 2);
  assert.equal(r.json.outcome, 'dirty');
  assert.match(r.json.next, /rebase is in progress/);
});

test('a pre-push hook refusal is refused, with its words', (t) => {
  const { shipRun, commit, hook, remoteSha } = setup(t);
  const seed = remoteSha();
  commit('a.txt');
  hook('echo "suite: 3 tests failed" >&2; exit 1');
  const r = shipRun();
  assert.equal(r.status, 1);
  assert.equal(r.json.outcome, 'refused');
  assert.match(r.json.output_tail, /suite: 3 tests failed/);
  assert.equal(remoteSha(), seed);
});

test('a hook that prints a transport word in its own output is refused, not retried', (t) => {
  const { shipRun, commit, hook } = setup(t);
  commit('a.txt');
  hook('echo "test said: RPC failed in fixture" >&2; exit 1');
  const r = shipRun();
  assert.equal(r.status, 1);
  assert.equal(r.json.outcome, 'refused');
  assert.equal(r.json.retries.transport, 0);
});

test('a push that exits 0 but moves nothing is refused: the fetch decides', (t) => {
  const { shipRun, commit, gitShim } = setup(t);
  commit('a.txt');
  const r = shipRun([], { env: gitShim('exit 0') });
  assert.equal(r.status, 1, r.stdout);
  assert.equal(r.json.outcome, 'refused');
});

test('--to-default targets the remote default branch from a branch with no upstream', (t) => {
  const { repo, sb, shipRun, commit, remoteSha } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'work');
  const head = commit('a.txt');
  const r = shipRun(['--to-default']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.target, 'origin/main');
  assert.equal(remoteSha(), head);
});

test('a branch with no upstream and no --to-default publishes itself', (t) => {
  const { repo, sb, shipRun, commit, remoteSha } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const head = commit('a.txt');
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.target, 'origin/feature');
  assert.equal(r.json.before, null);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
  assert.equal(remoteSha('feature'), head);
  assert.equal(sb.git(repo, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/feature');
});

test('--to-default with no default branch to find exits 2 naming set-head', (t) => {
  const { repo, sb, shipRun, commit } = setup(t, { branch: 'trunk' });
  // git 2.48 and later recreate origin/HEAD on fetch unless told not to.
  sb.git(repo, 'config', 'remote.origin.followRemoteHEAD', 'never');
  sb.git(repo, 'remote', 'set-head', 'origin', '-d');
  sb.git(repo, 'checkout', '-q', '-b', 'work');
  commit('a.txt');
  const r = shipRun(['--to-default']);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /git remote set-head origin -a/);
});
