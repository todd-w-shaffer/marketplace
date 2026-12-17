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

// The markers file the caller pointed the sandbox at. Never the real one.
function markersFile() {
  const file = process.env.TOKEN_LEDGER_MARKERS;
  if (!file) throw new Error('TOKEN_LEDGER_MARKERS is unset: point it at the sandbox first');
  return file;
}

// The marker of the ship last opened in `repo`, whoever's, or null: from the
// ships' directory, else from the markers file older code wrote.
function openMarker(repo) {
  const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  const dir = markersFile().replace(/\.json$/, '.d');
  const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const own = names.map((f) => read(path.join(dir, f))).filter((m) => m && m.repo === repo);
  return own.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts)).at(-1) || (read(markersFile()) || {})[repo] || null;
}

// An unrecorded ship's marker, as an older ship-run or token-ledger wrote it
// and as many still sit on disk: the target by that code's rule and its sha
// then as the base, with no pushed range. Written into
// the markers file.
function writeUnrecorded(repo, session) {
  const { spawnSync } = require('child_process');
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  const ref = git('rev-parse', '--abbrev-ref', '@{u}') || git('rev-parse', '--abbrev-ref', 'origin/HEAD')
    || (git('rev-parse', '--verify', '--quiet', 'origin/main') && 'origin/main');
  const marker = {
    ref,
    base: ref ? git('rev-parse', ref) : null,
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    session,
    ts: new Date().toISOString(),
  };
  const file = markersFile();
  let all = {};
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  all[repo] = marker;
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
  return marker;
}

module.exports = { SHIP_DOCS, NOT_SHIP_DOCS, shipDocsSubjects, openMarker, writeUnrecorded };
