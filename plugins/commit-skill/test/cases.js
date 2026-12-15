'use strict';

// Case tables shared across test files. The subjects /ship's own docs commit
// can carry are read by the ledger's suite and the gate's, so the two callers
// of lib/commit-format.js read one table.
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
  // The subject is the first line of the code block after step 6's
  // "Commit with the message format:".
  const after = skill.slice(skill.indexOf('Commit with the message format:'));
  const template = /```\n(.+)\n/.exec(after)?.[1];
  assert.ok(template, 'ship SKILL.md step 6 shows no docs commit subject');
  const filled = template.replace(/<[^>]+>$/, 'add a.txt');
  if (!filled.includes('(<scope>)')) return [filled];
  return [filled.replace('<scope>', 'a'), filled.replace('(<scope>)', '')];
}

// The guard's case tables, run in-process against lib/command.js by
// command.test.js and through the hook by commit-gate-hooks.test.js.

// Bash commands the guard denies outside a push: each would skip the git hook
// or stand in for the gate. Denied with or without the push grant, naming /commit.
const COMMIT_DENIED = [
  'git commit --no-verify -m x',
  'git commit -q --no-verify -F - <<\'EOF\'\nx\nEOF',
  'git commit --no-veri -m x',
  'git commit -n -m x',
  'git commit -qn -m x',
  'cd sub && git commit -n -m x',
  '/usr/bin/git commit -n -m x',
  'git -c core.hooksPath=/dev/null commit -m x',
  'git config core.hooksPath /tmp/h',
  'git -c CORE.HOOKSPATH=/dev/null commit -m x',
  'touch .git/commit-gate/abc.commit',
  'grep -r x .git/commit-gate/',
  'cd .git && ls commit-gate/',
  'cd .git && echo x>commit-gate/t',
  'cd .git && true;rm -r commit-gate/',
  'cd .git && tar --directory=commit-gate/ -c .',
  'unset CLAUDECODE; git commit -m x',
  'unset FOO CLAUDECODE && git commit -m x',
  'env -u CLAUDECODE git commit -m x',
  'env --unset=CLAUDECODE git commit -m x',
  'env -i git commit -m x',
  'env - git commit -m x',
  'env -vi git commit -m x',
  'env -iv git commit -m x',
  'git commit -F msg \\\n  --no-verify',
  'git commit "--no-verify" -m x',
  "git commit '-n' -m x",
  'git commit -m "x" -n -m "y"',
  "git commit -m 'x' --no-verify -m 'y z'",
  'env -C /tmp -i git commit -m x',
  'env --chdir /tmp -u CLAUDECODE git commit -m x',
  'env -P /usr/bin -u CLAUDECODE git commit -m x',
  'CLAUDECODE= git commit -m x',
  'export CLAUDECODE=',
  'CLAUDE_CODE_SESSION_ID=abc git commit -m x',
  // The gate's own subcommands are on the session's PATH.
  'commit-gate uninstall',
  'echo "{}" | commit-gate mint',
  'node ~/x/bin/commit-gate install',
  'commit-gate guard < payload.json',
  // A PATH that puts a fake commit-gate ahead of the real one.
  'PATH=./x:$PATH git commit -m y',
  'env PATH=./x git commit -m y',
  'export PATH=./x:$PATH; git commit -m y',
  'PATH+=:./x git commit -m y',
];

// Bash commands the guard allows, with or without the push grant.
const COMMIT_ALLOWED = [
  'git commit -q -F - <<\'EOF\'\nAdd a thing\n\nRecipe: add it\nEOF',
  'git commit -m "no verify"',
  'git commit --amend -m x',
  'git log --oneline -n 5',
  'grep -n commit scripts/autopilot.sh',
  'node --test plugins/commit-skill/test/commit-gate.test.js plugins/commit-skill/test/commit-gate-hooks.test.js',
  'printenv HOME',
  // Reading a variable the gate reads changes nothing.
  'printenv CLAUDECODE',
  'mv docs/briefs/x.md docs/archive/s103-commit-gate/x.md',
  'git log -n 3 && git commit -F msg',
  'git commit -m "Pass -n to grep"',
  "git commit -q -F - <<'EOF'\nDeny an env that strips CLAUDECODE\n\nRecipe: deny -n on a git commit line and --no-verify\nEOF",
  "cat > /tmp/notes.md <<EOF\ncore.hooksPath and CLAUDE_CODE_SESSION_ID are named here\nEOF",
  'env FOO=1 git add -i',
  'env -u FOO git status -uno',
  'npm run check',
  'commit-gate status',
  'PATH=./node_modules/.bin:$PATH npm test',
  'echo $PATH && git commit -F msg',
  "git commit -m 'Deny PATH= and commit-gate uninstall'",
];

// Pushes: denied without the push grant, naming /ship, and allowed with it.
const PUSHES = [
  'git push',
  'git push origin HEAD:main',
  '/usr/bin/git push',
  'git -C sub push',
  'git -C "a b" push',
  'git -c http.postBuffer=1 push',
  'git --no-pager push',
  'git --git-dir .git push',
  'rtk git push',
  'env A=1 git push',
  'command git push',
  'true;git push',
  'git status\ngit push',
  "cat > /tmp/m <<'EOF'\nx\nEOF\ngit push",
  'cd x && git push -u origin HEAD',
  'git push origin --delete b',
  'npm run push:checked -- origin HEAD:main',
  'npm run -s push:checked',
  'npm run-script push:checked',
  'git push>/tmp/o 2>&1',
  'git --config-env k=V push',
  // ship-run pushes in its own child processes, so the call itself is the push.
  'ship-run --to-default',
  '~/x/bin/ship-run --finish',
  'cd x && ship-run',
  'set -o pipefail; ship-run 2>&1 | tail -20',
];

// Deploys: denied with or without the push grant, naming neither /ship nor /commit.
const DEPLOYS = ['npm run deploy', 'npm run-script deploy', 'npm --prefix x run deploy', 'npm run deploy>deploy.log'];

// Commands that name a push but run none: allowed without the push grant.
const NOT_PUSHES = [
  'git stash push -u -m x',
  'git remote set-url --push origin u',
  'cat bin/ship-run',
  'grep -n ship-run skills/ship/SKILL.md',
  'git -C push status',
  'npm run check:push',
  'npm run deploy:staging',
  "git commit -q -F - <<'EOF'\nSay git push\n\nRecipe: commit -m \"say git push\"\nEOF",
  'git commit -m "say git push"',
];

module.exports = {
  SHIP_DOCS, NOT_SHIP_DOCS, shipDocsSubjects,
  COMMIT_DENIED, COMMIT_ALLOWED, PUSHES, DEPLOYS, NOT_PUSHES,
};
