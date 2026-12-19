'use strict';

// The skills tell a session which commands to run, and a session in a
// worktree runs under Claude Code's isolation guard. The guard refuses a
// command that hides git inside `$(…)` or joins git to another step, so a
// skill step written in either shape costs a refused call every time it runs.
//
// Run: node --test plugins/commit-skill/test/skill-shell-shapes.test.js

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SKILLS = path.join(__dirname, '..', 'skills');
const skillFiles = fs.readdirSync(SKILLS).map((name) => path.join(SKILLS, name, 'SKILL.md')).filter((f) => fs.existsSync(f));

for (const file of skillFiles) {
  const name = path.relative(SKILLS, file);
  const text = fs.readFileSync(file, 'utf8');

  test(`${name} runs no git inside a command substitution`, () => {
    assert.deepEqual(text.match(/\$\(\s*git\b[^)]*\)/g) || [], []);
  });

  test(`${name} joins no git command to another step`, () => {
    // A backticked command that holds git and a separator, on either side.
    const joined = text.split('\n').filter((line) => /`[^`]*(\bgit\b[^`]*(&&|;|\|\|)|(&&|;|\|\|)[^`]*\bgit\b)[^`]*`/.test(line));
    assert.deepEqual(joined, []);
  });
}

test('the commit skill commits through commit-run alone', () => {
  const text = fs.readFileSync(path.join(SKILLS, 'commit', 'SKILL.md'), 'utf8');
  assert.match(text, /one Bash call to `commit-run`/);
  assert.match(text, /^commit-run \[--no-build \| --build '<cmd>'\] <path>\.\.\. <<'EOF'$/m);
  assert.match(text, /`commit-run` with `< <file>` in place of the heredoc/);
  assert.doesNotMatch(text, /not on PATH|fall back/i);
});

test('the ship skill pushes through ship-run and commits its docs through commit-run --ship-docs', () => {
  const text = fs.readFileSync(path.join(SKILLS, 'ship', 'SKILL.md'), 'utf8');
  assert.match(text, /one Bash call to `ship-run`/);
  assert.match(text, /`run_in_background: true`/);
  assert.match(text, /`ship-run --finish`/);
  // With no docs commit, --finish has nothing to push; a background run costs extra turns to wait and read.
  assert.match(text, /\*\*No docs commit:\*\* run it in the foreground, without `run_in_background`/);
  assert.match(text, /^commit-run --ship-docs <path>\.\.\. <<'EOF'$/m);
  // No raw git write; `git push` stays named in the "do not run" list.
  assert.doesNotMatch(text, /`git (add|commit|pull)\b/);
  // `token-ledger ship` stays named only in "do not run … yourself".
  assert.doesNotMatch(text, /token-ledger ship-begin/);
  assert.doesNotMatch(text, /not on PATH|[Ww]ithout `ship-run`/);
});
