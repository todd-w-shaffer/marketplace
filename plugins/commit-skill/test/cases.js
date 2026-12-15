'use strict';

// The subjects /ship's own docs commit can carry, shared by the ledger's suite
// and the gate's, so the two callers of lib/commit-format.js read one table.
// SHIP_DOCS rows are counted by the ledger as /ship's docs commit and admitted
// by the gate under a ship-docs token; NOT_SHIP_DOCS rows are neither.

const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');

const SHIP_DOCS = [
  'Update docs to reflect: add a.txt',
  // The typed subject /ship writes today.
  'docs(a): sync with add a.txt',
  'docs: sync with add a.txt',
  // Slips a model can make copying the code commit's prefix or the phrase.
  'docs!: sync with add a.txt',
  'docs(a)!: sync with add a.txt',
  'docs(a(b)): sync with add a.txt',
  'Docs: Sync With add a.txt',
  'docs(a):  sync  with add a.txt',
  'update docs to reflect: add a.txt',
];

const NOT_SHIP_DOCS = [
  'docs(readme): fix a typo',
  'Updates docs to reflect: add a.txt',
  'Add a thing',
];

// The docs subject /ship is told to write, read from its SKILL.md, so the
// template there and the matcher cannot drift apart unnoticed.
function shipDocsSubjects() {
  const skill = fs.readFileSync(path.join(__dirname, '..', 'skills', 'ship', 'SKILL.md'), 'utf8');
  // The subject is the message's first line, after step 6's
  // `commit-run --ship-docs` line in its code block.
  const template = /^commit-run --ship-docs .*<<'EOF'\n(.+)\n/m.exec(skill)?.[1];
  assert.ok(template, 'ship SKILL.md step 6 shows no docs commit subject');
  const filled = template.replace(/<[^>]+>$/, 'add a.txt');
  if (!filled.includes('(<scope>)')) return [filled];
  return [filled.replace('<scope>', 'a'), filled.replace('(<scope>)', '')];
}

// An unrecorded ship's marker, as an older ship-run or token-ledger wrote it
// and as many still sit on disk: the target by the unrecorded rule and its sha
// then as the base, with no pushed range. Written into lib/ship.js's marker
// file, which the caller has pointed at the sandbox.
function writeUnrecorded(repo, session) {
  const ship = require('../lib/ship');
  const { spawnSync } = require('child_process');
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  const ref = ship.unrecordedTargetRef(repo);
  const marker = {
    ref,
    base: ref ? git('rev-parse', ref) : null,
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    session,
    ts: new Date().toISOString(),
  };
  const file = ship.markersFile();
  let all = {};
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  all[repo] = marker;
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
  return marker;
}

module.exports = { SHIP_DOCS, NOT_SHIP_DOCS, shipDocsSubjects, writeUnrecorded };
