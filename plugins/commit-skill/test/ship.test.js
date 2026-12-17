'use strict';

// lib/ship.js in-process, against a bare origin made in the sandbox: the target
// rules and the open ship's marker.
//
// Run: node --test plugins/commit-skill/test/ship.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { baseSandbox } = require('./gate-sandbox');
const ship = require('../lib/ship');
const { writeUnrecorded } = require('./cases');

function setup(t) {
  const sb = baseSandbox(t, { prefix: 'ship-' });
  const markers = path.join(sb.root, 'markers.json');
  const saved = process.env.TOKEN_LEDGER_MARKERS;
  process.env.TOKEN_LEDGER_MARKERS = markers;
  t.after(() => {
    if (saved === undefined) delete process.env.TOKEN_LEDGER_MARKERS;
    else process.env.TOKEN_LEDGER_MARKERS = saved;
  });
  const repo = sb.clone('work');
  const file = () => JSON.parse(fs.readFileSync(markers, 'utf8'));
  return { sb, repo, markers, file };
}

// ---------- target ----------

test('a branch with an upstream targets it', (t) => {
  const { repo } = setup(t);
  assert.deepEqual(ship.findTarget('main', false, repo), { kind: 'upstream', remote: 'origin', ref: 'origin/main', branch: 'main' });
  assert.deepEqual(ship.findTarget('main', true, repo).kind, 'upstream', '--to-default does not override an upstream');
});

test('a branch with no upstream publishes itself, or targets the default branch under toDefault', (t) => {
  const { sb, repo } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  assert.deepEqual(ship.findTarget('feature', false, repo), { kind: 'new', remote: 'origin', ref: 'origin/feature', branch: 'feature' });
  assert.deepEqual(ship.findTarget('feature', true, repo), { kind: 'default', remote: 'origin', ref: 'origin/main', branch: 'main' });
});

test('toDefault with no origin/HEAD falls back to origin/main, and with neither names set-head', (t) => {
  const { sb, repo } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  sb.git(repo, 'remote', 'set-head', 'origin', '-d');
  assert.equal(ship.findTarget('feature', true, repo).ref, 'origin/main');
  sb.git(repo, 'update-ref', '-d', 'refs/remotes/origin/main');
  assert.match(ship.findTarget('feature', true, repo).error, /git remote set-head origin -a/);
});

test('the unrecorded target is the upstream, else origin/HEAD, else origin/main', (t) => {
  const { sb, repo } = setup(t);
  assert.equal(ship.unrecordedTargetRef(repo), 'origin/main');
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  assert.equal(ship.unrecordedTargetRef(repo), 'origin/main', 'origin/HEAD');
  sb.git(repo, 'remote', 'set-head', 'origin', '-d');
  assert.equal(ship.unrecordedTargetRef(repo), 'origin/main', 'origin/main by name');
});

// ---------- marker ----------

test('an open ship is this session\'s on this branch only, until it closes', (t) => {
  const { sb, repo } = setup(t);
  assert.equal(ship.openShip(repo, 's1', 'main'), null, 'none yet');
  const m = ship.begin(repo, 's1', 'main', ship.findTarget('main', false, repo));
  assert.equal(m.ref, 'origin/main');
  assert.equal(m.base, sb.git(repo, 'rev-parse', 'origin/main'));
  assert.deepEqual(ship.openShip(repo, 's1', 'main'), m);
  assert.equal(ship.openShip(repo, 's2', 'main'), null, 'another session');
  assert.equal(ship.openShip(repo, 's1', 'other'), null, 'another branch');
  assert.deepEqual(ship.markerOf(repo), m, 'markerOf answers whoever opened it');
  ship.close(repo);
  assert.equal(ship.markerOf(repo), null);
});

test('opening and closing one repo\'s ship keeps every other repo\'s marker', (t) => {
  const { repo, markers, file } = setup(t);
  const old = { base: 'abc', branch: 'b', session: 'sX', ts: '2026-09-23T12:44:09.616Z' };
  fs.writeFileSync(markers, JSON.stringify({ '/elsewhere': old }));
  ship.begin(repo, 's1', 'main', ship.findTarget('main', false, repo));
  assert.deepEqual(Object.keys(file()).sort(), ['/elsewhere', repo].sort());
  ship.close(repo);
  assert.deepEqual(file(), { '/elsewhere': old });
  assert.deepEqual(ship.markerOf('/elsewhere'), old, 'a marker with no ref, from an older token-ledger, reads as written');
});

test('a recorded ship takes its base from the first landing and adds each landing\'s commits once', (t) => {
  const { repo } = setup(t);
  const target = ship.findTarget('main', false, repo);
  const m = ship.begin(repo, 's1', 'main', target);
  assert.ok(ship.isRecorded(m));
  assert.deepEqual(m.pushed, []);
  ship.recordLanding(repo, 'b1', ['c1', 'c2']);
  ship.recordLanding(repo, 'b2', ['c2', 'c3']);
  assert.equal(ship.markerOf(repo).base, 'b1');
  assert.deepEqual(ship.markerOf(repo).pushed, ['c1', 'c2', 'c3']);
});

test('a landing on an unrecorded ship, or on none, records nothing', (t) => {
  const { repo } = setup(t);
  assert.equal(ship.recordLanding(repo, 'b1', ['c1']), null, 'no ship');
  const m = writeUnrecorded(repo, 's1');
  assert.equal(ship.isRecorded(m), false);
  assert.equal(ship.recordLanding(repo, 'b1', ['c1']), null);
  assert.deepEqual(ship.markerOf(repo), m);
});

test('a missing or unreadable marker file is no open ship', (t) => {
  const { repo, markers } = setup(t);
  assert.equal(ship.markerOf(repo), null);
  fs.writeFileSync(markers, '{ torn');
  assert.equal(ship.markerOf(repo), null);
  ship.close(repo); // nothing to close, and no throw
});

test('a marker file that holds no object is no open ship, and the next ship opens over it', (t) => {
  const { repo, markers } = setup(t);
  for (const text of ['null', '[]', '"x"']) {
    fs.writeFileSync(markers, text);
    assert.equal(ship.markerOf(repo), null, text);
    ship.close(repo);
    assert.equal(ship.recordLanding(repo, 'b1', ['c1']), null, text);
    const m = ship.begin(repo, 's1', 'main', ship.findTarget('main', false, repo));
    assert.deepEqual(ship.openShip(repo, 's1', 'main'), m, text);
  }
});

test('a marker that cannot be written throws nothing, says so, and leaves the file as it was', (t) => {
  const { sb, repo } = setup(t);
  const dir = path.join(sb.root, 'locked');
  fs.mkdirSync(dir);
  process.env.TOKEN_LEDGER_MARKERS = path.join(dir, 'markers.json');
  const m = ship.begin(repo, 's1', 'main', ship.findTarget('main', false, repo));
  const target = ship.findTarget('main', false, repo);
  const said = [];
  t.mock.method(process.stderr, 'write', (line) => { said.push(line); return true; });
  fs.chmodSync(dir, 0o555);
  try {
    assert.equal(ship.begin(repo, 's2', 'main', target), null);
    assert.equal(ship.recordLanding(repo, 'b1', ['c1']), null);
    ship.close(repo);
  } finally {
    fs.chmodSync(dir, 0o755); // so the sandbox can delete it
    t.mock.restoreAll();
  }
  assert.equal(said.length, 3);
  for (const line of said) assert.match(line, /^ship marker not written: EACCES/);
  assert.deepEqual(ship.markerOf(repo), m);
});

test('a failed rename leaves no temporary file', (t) => {
  const { repo, markers } = setup(t);
  fs.mkdirSync(markers); // a directory cannot be renamed over
  t.mock.method(process.stderr, 'write', () => true);
  assert.equal(ship.begin(repo, 's1', 'main', ship.findTarget('main', false, repo)), null);
  t.mock.restoreAll();
  assert.deepEqual(fs.readdirSync(path.dirname(markers)).filter((f) => f.endsWith('.tmp')), []);
});
