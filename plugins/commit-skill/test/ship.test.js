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
const { openMarker, writeUnrecorded } = require('./cases');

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
  /** The files of the open ships, one each. */
  const files = () => { try { return fs.readdirSync(path.join(sb.root, 'markers.d')); } catch { return []; } };
  return { sb, repo, markers, file, files };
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

// ---------- marker ----------

test('an open ship is this session\'s on this branch only, until it closes', (t) => {
  const { sb, repo } = setup(t);
  assert.equal(ship.shipOf(repo, 's1', 'main').marker(), null, 'none yet');
  const m = ship.shipOf(repo, 's1', 'main').begin(ship.findTarget('main', false, repo));
  assert.equal(m.ref, 'origin/main');
  assert.equal(m.base, sb.git(repo, 'rev-parse', 'origin/main'));
  assert.deepEqual(ship.shipOf(repo, 's1', 'main').marker(), m);
  assert.equal(ship.shipOf(repo, 's2', 'main').marker(), null, 'another session');
  assert.equal(ship.shipOf(repo, 's1', 'other').marker(), null, 'another branch');
  assert.deepEqual(openMarker(repo), m, 'on disk');
  ship.shipOf(repo, 's1', 'main').close();
  assert.equal(openMarker(repo), null);
});

test('opening and closing one repo\'s ship keeps every other repo\'s marker', (t) => {
  const { repo, markers, file, files } = setup(t);
  const old = { base: 'abc', branch: 'b', session: 'sX', ts: new Date().toISOString() };
  fs.writeFileSync(markers, JSON.stringify({ '/elsewhere': old }));
  ship.shipOf(repo, 's1', 'main').begin(ship.findTarget('main', false, repo));
  assert.equal(files().length, 1);
  assert.deepEqual(file(), { '/elsewhere': old }, 'the markers file gains nothing');
  ship.shipOf(repo, 's1', 'main').close();
  assert.deepEqual(files(), []);
  assert.deepEqual(file(), { '/elsewhere': old });
  assert.deepEqual(ship.shipOf('/elsewhere', 'sX', 'b', repo).marker(), old, 'a marker with no ref, from an older token-ledger, reads as written');
});

test('a recorded ship takes its base from the first landing and adds each landing\'s commits once', (t) => {
  const { repo } = setup(t);
  const target = ship.findTarget('main', false, repo);
  const m = ship.shipOf(repo, 's1', 'main').begin(target);
  assert.deepEqual(m.pushed, []);
  ship.shipOf(repo, 's1', 'main').land('b1', ['c1', 'c2']);
  ship.shipOf(repo, 's1', 'main').land('b2', ['c2', 'c3']);
  assert.equal(openMarker(repo).base, 'b1');
  assert.deepEqual(openMarker(repo).pushed, ['c1', 'c2', 'c3']);
});

test('a landing on an unrecorded ship, or on none, records nothing', (t) => {
  const { repo } = setup(t);
  assert.equal(ship.shipOf(repo, 's1', 'main').land('b1', ['c1']), null, 'no ship');
  const m = writeUnrecorded(repo, 's1');
  assert.equal(m.pushed, undefined);
  assert.equal(ship.shipOf(repo, 's1', 'main').land('b1', ['c1']), null);
  assert.deepEqual(openMarker(repo), m);
});

test('a missing or unreadable marker file is no open ship', (t) => {
  const { repo, markers } = setup(t);
  assert.equal(openMarker(repo), null);
  fs.writeFileSync(markers, '{ torn');
  assert.equal(openMarker(repo), null);
  ship.shipOf(repo, 's1', 'main').close(); // nothing to close, and no throw
});

test('a marker file that holds no object is no open ship, and the next ship opens over it', (t) => {
  const { repo, markers } = setup(t);
  for (const text of ['null', '[]', '"x"']) {
    fs.writeFileSync(markers, text);
    assert.equal(openMarker(repo), null, text);
    ship.shipOf(repo, 's1', 'main').close();
    assert.equal(ship.shipOf(repo, 's1', 'main').land('b1', ['c1']), null, text);
    const m = ship.shipOf(repo, 's1', 'main').begin(ship.findTarget('main', false, repo));
    assert.deepEqual(ship.shipOf(repo, 's1', 'main').marker(), m, text);
    ship.shipOf(repo, 's1', 'main').close();
  }
});

test('a marker that cannot be written throws nothing, says so, and leaves the file as it was', (t) => {
  const { sb, repo } = setup(t);
  const dir = path.join(sb.root, 'locked');
  fs.mkdirSync(dir);
  process.env.TOKEN_LEDGER_MARKERS = path.join(dir, 'markers.json');
  const ships = path.join(dir, 'markers.d');
  const m = ship.shipOf(repo, 's1', 'main').begin(ship.findTarget('main', false, repo));
  const target = ship.findTarget('main', false, repo);
  const said = [];
  t.mock.method(process.stderr, 'write', (line) => { said.push(line); return true; });
  fs.chmodSync(ships, 0o555);
  try {
    assert.equal(ship.shipOf(repo, 's2', 'main').begin(target), null);
    assert.equal(ship.shipOf(repo, 's1', 'main').land('b1', ['c1']), null);
    ship.shipOf(repo, 's1', 'main').close();
  } finally {
    fs.chmodSync(ships, 0o755); // so the sandbox can delete it
    t.mock.restoreAll();
  }
  assert.equal(said.length, 3);
  for (const line of said) assert.match(line, /^ship marker not (written|removed): EACCES/);
  assert.deepEqual(openMarker(repo), m);
});

test('a failed rename leaves no temporary file', (t) => {
  const { sb, repo, files } = setup(t);
  const own = ship.shipOf(repo, 's1', 'main');
  own.begin(ship.findTarget('main', false, repo));
  const [name] = files();
  const file = path.join(sb.root, 'markers.d', name);
  fs.unlinkSync(file);
  fs.mkdirSync(file); // a directory cannot be renamed over
  t.mock.method(process.stderr, 'write', () => true);
  assert.equal(own.begin(ship.findTarget('main', false, repo)), null);
  t.mock.restoreAll();
  assert.deepEqual(files(), [name]);
});

// ---------- owners ----------

/** Two owners' ships of one checkout, A's landed and B's open: `[name, B's session, B's branch]`. */
const OTHERS = [['another session', 's2', 'main'], ['another branch', 's1', 'other']];

for (const [name, session, branch] of OTHERS) {
  test(`${name}'s ship in the same checkout is never read, changed or closed`, (t) => {
    const { repo, files } = setup(t);
    const target = ship.findTarget('main', false, repo);
    const a = ship.shipOf(repo, 's1', 'main');
    const b = ship.shipOf(repo, session, branch);
    a.begin(target);
    a.land('b1', ['c1']);
    const opened = a.marker();

    assert.equal(b.marker(), null);
    assert.equal(b.land('b2', ['c2']), null, 'no ship of its own to land on');
    b.close();
    assert.deepEqual(a.marker(), opened);

    b.begin(target);
    b.land('b2', ['c2']);
    assert.deepEqual(a.marker(), opened, 'opening beside it replaces nothing');
    assert.equal(files().length, 2);
    assert.deepEqual(a.range(), { before: 'b1', commits: ['c1'] });
    assert.deepEqual(b.range(), { before: 'b2', commits: ['c2'] });

    a.close();
    assert.equal(a.marker(), null);
    assert.deepEqual(b.marker().pushed, ['c2'], 'closing one leaves the other open');
  });

  test(`${name}'s ship from the markers file is never read, changed or closed`, (t) => {
    const { repo, markers, file } = setup(t);
    const theirs = { ref: 'origin/main', base: 'b1', branch: 'main', session: 's1', ts: new Date().toISOString(), pushed: ['c1'] };
    fs.writeFileSync(markers, JSON.stringify({ [repo]: theirs }));
    const b = ship.shipOf(repo, session, branch);
    assert.equal(b.marker(), null);
    b.begin(ship.findTarget('main', false, repo));
    b.land('b2', ['c2']);
    b.close();
    assert.deepEqual(file(), { [repo]: theirs });
  });
}

test('a ship older code opened in the markers file takes a landing and closes', (t) => {
  const { repo, markers, file, files } = setup(t);
  const old = { base: 'abc', branch: 'b', session: 'sX', ts: '2026-09-23T12:44:09.616Z' };
  const mine = { ref: 'origin/main', base: 'b0', branch: 'main', session: 's1', ts: new Date().toISOString(), pushed: [] };
  fs.writeFileSync(markers, JSON.stringify({ '/elsewhere': old, [repo]: mine }));
  const own = ship.shipOf(repo, 's1', 'main');
  assert.deepEqual(own.marker(), mine);
  own.land('b1', ['c1']);
  own.land('b2', ['c2']);
  assert.deepEqual(own.range(), { before: 'b1', commits: ['c1', 'c2'] });
  own.close();
  assert.equal(own.marker(), null);
  assert.deepEqual(files(), []);
  assert.deepEqual(file(), { '/elsewhere': old });
});

test('a ship opened by another process between a read and a write is kept', (t) => {
  const { repo } = setup(t);
  const target = ship.findTarget('main', false, repo);
  const a = ship.shipOf(repo, 's1', 'main');
  const b = ship.shipOf(repo, 's2', 'main');
  const rename = fs.renameSync;
  let raced = false;
  t.mock.method(fs, 'renameSync', (...args) => {
    if (!raced) { raced = true; b.begin(target); }
    return rename(...args);
  });
  a.begin(target);
  t.mock.restoreAll();
  assert.ok(raced);
  assert.ok(a.marker());
  assert.ok(b.marker());
});

test('with no session there is no ship to open, land on or close', (t) => {
  const { repo, files } = setup(t);
  const own = ship.shipOf(repo, undefined, 'main');
  assert.equal(own.begin(ship.findTarget('main', false, repo)), null);
  assert.equal(own.marker(), null);
  assert.equal(own.land('b1', ['c1']), null);
  own.close();
  assert.deepEqual(files(), []);
});

test('a damaged ship file is no open ship, and costs no other ship its marker', (t) => {
  const { sb, repo, files } = setup(t);
  const target = ship.findTarget('main', false, repo);
  const a = ship.shipOf(repo, 's1', 'main');
  a.begin(target);
  fs.writeFileSync(path.join(sb.root, 'markers.d', files()[0]), '{ torn');
  assert.equal(a.marker(), null);
  const b = ship.shipOf(repo, 's2', 'main');
  b.begin(target);
  assert.deepEqual(openMarker(repo), b.marker());
  assert.ok(a.begin(target), 'a later ship opens over it');
});

test('a ship with no recorded landing ranges from its base to HEAD, less what another open ship recorded', (t) => {
  const { sb, repo, markers } = setup(t);
  const target = ship.findTarget('main', false, repo);
  const base = sb.git(repo, 'rev-parse', 'HEAD');
  const commit = (name) => {
    sb.git(repo, 'commit', '-q', '--allow-empty', '-m', name);
    return sb.git(repo, 'rev-parse', 'HEAD');
  };
  const a = ship.shipOf(repo, 's1', 'main');
  a.begin(target);
  const c1 = commit('one');
  const c2 = commit('two');
  assert.deepEqual(a.range(), { before: base, commits: [c1, c2] });
  const b = ship.shipOf(repo, 's2', 'main');
  b.begin(target);
  b.land(base, [c2]);
  assert.deepEqual(a.range(), { before: base, commits: [c1] });
  b.close();
  const elsewhere = ship.shipOf('/elsewhere', 's2', 'main', repo);
  elsewhere.begin(target);
  elsewhere.land(base, [c2]);
  assert.deepEqual(a.range(), { before: base, commits: [c1, c2] }, 'only a ship of this repo');
  const old = { ref: 'origin/main', base, branch: 'main', session: 's3', ts: new Date().toISOString(), pushed: [c2] };
  fs.writeFileSync(markers, JSON.stringify({ [repo]: old }));
  assert.deepEqual(a.range(), { before: base, commits: [c1] }, 'a ship older code opened counts too');
});

test('no ship, or one with no base and no landing, has no range', (t) => {
  const { sb, repo } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const own = ship.shipOf(repo, 's1', 'feature');
  assert.equal(own.range(), null, 'no ship');
  own.begin(ship.findTarget('feature', false, repo)); // not published yet, so its target has no sha
  assert.equal(own.marker().base, null);
  assert.equal(own.range(), null, 'no base');
});

test('opening a ship drops those opened over 60 days ago, whoever\'s and wherever kept, and no others', (t) => {
  const { sb, repo, markers, file, files } = setup(t);
  const ago = (days) => new Date(Date.now() - days * 24 * 3600e3).toISOString();
  const dir = path.join(sb.root, 'markers.d');
  fs.mkdirSync(dir);
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text);
  put('old.json', JSON.stringify({ repo, session: 's8', branch: 'main', ts: ago(61), pushed: ['c1'] }));
  put('young.json', JSON.stringify({ repo, session: 's9', branch: 'main', ts: ago(59), pushed: ['c1'] }));
  put('undated.json', JSON.stringify({ repo, session: 's7', branch: 'main', pushed: [] }));
  put('torn.json', '{ torn');
  const young = { base: 'abc', branch: 'b', session: 'sX', ts: ago(59) };
  const undated = { base: 'abc', branch: 'b', session: 'sY' };
  fs.writeFileSync(markers, JSON.stringify({ '/old': { ...young, ts: ago(61) }, '/young': young, '/undated': undated }));

  ship.shipOf(repo, undefined, 'main').begin(ship.findTarget('main', false, repo));
  assert.equal(files().length, 4, 'no session opens no ship, and drops none');
  const own = ship.shipOf(repo, 's1', 'main');
  assert.ok(own.begin(ship.findTarget('main', false, repo)));
  assert.equal(files().length, 4);
  assert.ok(!files().includes('old.json'));
  for (const name of ['young.json', 'undated.json', 'torn.json']) assert.ok(files().includes(name), name);
  assert.deepEqual(file(), { '/young': young, '/undated': undated });
});

test('with nothing expired, opening a ship does not rewrite the markers file', (t) => {
  const { repo, markers } = setup(t);
  const text = '{"/elsewhere":{"session":"sX","branch":"b","ts":"' + new Date().toISOString() + '"}}';
  fs.writeFileSync(markers, text);
  ship.shipOf(repo, 's1', 'main').begin(ship.findTarget('main', false, repo));
  assert.equal(fs.readFileSync(markers, 'utf8'), text);
});

test('openRepos lists the worktrees a session has ships open in, old markers file included', (t) => {
  const { repo, markers } = setup(t);
  assert.deepEqual(ship.openRepos('s1'), []);
  fs.writeFileSync(markers, JSON.stringify({ '/old': { session: 's1', branch: 'b' }, '/theirs': { session: 's2', branch: 'b' } }));
  const own = ship.shipOf(repo, 's1', 'main');
  own.begin(ship.findTarget('main', false, repo));
  ship.shipOf('/other', 's2', 'main', repo).begin(ship.findTarget('main', false, repo));
  assert.deepEqual(ship.openRepos('s1').sort(), ['/old', repo].sort());
  own.close();
  assert.deepEqual(ship.openRepos('s1'), ['/old']);
});
