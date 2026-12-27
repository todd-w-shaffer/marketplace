'use strict';

// Drives bin/ship-run's record of what landed: the open ship's marker, and
// what a rerun reports.
//
// Run: node --test plugins/commit-skill/test/ship-run-landing.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { setup } = require('./ship-run-sandbox');

test('a refused run then a landed one keeps the ship the first run opened', (t) => {
  const { shipRun, commit, hook, marker } = setup(t);
  commit('a.txt');
  hook('exit 1');
  assert.equal(shipRun().json.outcome, 'refused');
  const first = marker();
  assert.ok(first, 'the refused run opened no ship');
  hook('exit 0');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  // The same ship, now with its landing recorded.
  assert.deepEqual(marker(), { ...first, pushed: r.json.commits.map((c) => c.sha) });
});

test('a rerun after a landed push, the ship still open, answers landed', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const head = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(r.json.before, before);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
});

test('a landing records its base and commits, oldest first, in the open ship', (t) => {
  const { repo, sb, shipRun, commit, marker } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const a = commit('a.txt');
  const b = commit('b.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  assert.equal(marker().base, before);
  assert.deepEqual(marker().pushed, [a, b]);
  assert.equal(marker().ref, 'origin/main');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', 'a rerun reports the recorded landing');
  assert.deepEqual(r.json.commits, [{ sha: a, subject: 'add a.txt' }, { sha: b, subject: 'add b.txt' }]);
  assert.equal(r.json.before, before);
});

test('a rebased landing records git\'s pre-push sha as the base, and none of the commits the rebase pulled in', (t) => {
  const { sb, shipRun, commit, pkg, teammate, marker, remoteSha } = setup(t);
  pkg({ 'check:push': 'true' });
  commit('a.txt');
  teammate('t.txt');
  const theirs = remoteSha();
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(marker().base, theirs);
  assert.deepEqual(marker().pushed, r.json.commits.map((c) => c.sha));
  assert.equal(marker().pushed.length, 2, 'package.json and a.txt, rebased');
  assert.equal(sb.git(path.join(sb.root, 'teammate'), 'rev-parse', 'HEAD'), theirs);
});

test('a rerun diffs to the ship\'s last landed commit, not to one another session pushed since', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  const mine = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  commit('theirs.txt');
  sb.git(repo, 'push', '-q');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [mine]);
  assert.deepEqual(r.json.changed, [{ status: 'A', path: 'a.txt' }]);
});

test('with no ship open, a commit already on the target is nothing to push, not a landing', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  commit('a.txt');
  sb.git(repo, 'push', '-q'); // by hand
  const r = shipRun();
  assert.equal(r.json.outcome, 'nothing-to-push', r.stdout);
  assert.deepEqual(r.json.commits, []);
});

test('--finish with nothing new reports nothing to push, not the first call\'s landing again', (t) => {
  const { shipRun, commit } = setup(t);
  commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  const r = shipRun(['--finish']);
  assert.equal(r.json.outcome, 'nothing-to-push', r.stdout);
  assert.deepEqual(r.json.commits, []);
});

test('a rerun of a published branch answers landed, with no base', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const head = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.before, null);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
});

test('a rerun after ship-run was stopped between its push and its record answers landed', (t) => {
  const { repo, sb, shipRun, commit, hook, marker } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const head = commit('a.txt');
  hook('exit 1');
  assert.equal(shipRun().json.outcome, 'refused');
  sb.git(repo, 'push', '-q', '--no-verify'); // the push that landed; the ship holds no record of it
  assert.deepEqual(marker().pushed, []);
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.before, before);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
});

test('a rerun after another session pushed this one\'s refused commit claims none of that push', (t) => {
  const { shipRun, commit, hook } = setup(t);
  commit('a.txt');
  hook('exit 1');
  assert.equal(shipRun([], { session: 'sess-a' }).json.outcome, 'refused');
  commit('b.txt');
  hook('exit 0');
  assert.equal(shipRun([], { session: 'sess-b' }).json.commits.length, 2);
  const r = shipRun([], { session: 'sess-a' });
  assert.equal(r.json.outcome, 'nothing-to-push', r.stdout);
});

test('a marker file that cannot be written stops no push and loses no report', (t) => {
  const { sb, shipRun, commit, remoteSha } = setup(t);
  const dir = path.join(sb.root, 'locked');
  fs.mkdirSync(dir);
  const env = { TOKEN_LEDGER_MARKERS: path.join(dir, 'markers.json') };
  const head = commit('a.txt');
  fs.chmodSync(dir, 0o555);
  const r = shipRun([], { env });
  fs.chmodSync(dir, 0o755); // before any assertion, so the sandbox can delete it
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.match(r.stderr, /ship marker not written/);
  assert.equal(remoteSha(), head);
});

test('a marker file that turns unwritable during the push still reports the landing', (t) => {
  const { sb, shipRun, commit, remoteSha, gitShim } = setup(t);
  const dir = path.join(sb.root, 'locked');
  fs.mkdirSync(dir);
  const head = commit('a.txt');
  const env = { ...gitShim(`chmod -R a-w '${dir}'`), TOKEN_LEDGER_MARKERS: path.join(dir, 'markers.json') };
  const r = shipRun([], { env });
  for (const d of [dir, path.join(dir, 'markers.d')]) fs.chmodSync(d, 0o755);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /ship marker not written/);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
  assert.equal(remoteSha(), head);
});

test('a published branch records no base, and its own commits', (t) => {
  const { repo, sb, shipRun, commit, marker } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const head = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  assert.equal(marker().base, null);
  assert.deepEqual(marker().pushed, [head]);
  assert.equal(marker().ref, 'origin/feature');
});
