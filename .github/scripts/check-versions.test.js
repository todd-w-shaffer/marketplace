'use strict';

// Run: node --test .github/scripts/check-versions.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, 'check-versions.js');
const manifest = (version) => JSON.stringify({ name: 'a', version });

/** Commit `files` over a repo holding plugin `a` at 1.0.0, then run the check. */
function check(t, files, base = 'HEAD^') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-versions-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, stdio: 'pipe' });
  const commit = (tree) => {
    for (const [file, text] of Object.entries(tree)) {
      const full = path.join(dir, file);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text);
    }
    git('add', '-A');
    git('commit', '-qm', 'x');
  };
  git('init', '-q');
  commit({ 'plugins/a/.claude-plugin/plugin.json': manifest('1.0.0'), 'plugins/a/skills/a/SKILL.md': 'one' });
  commit(files);
  return spawnSync(process.execPath, [SCRIPT, base], { cwd: dir, encoding: 'utf8' });
}

test('a shipped change without a new version fails and names the plugin', (t) => {
  const r = check(t, { 'plugins/a/skills/a/SKILL.md': 'two' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^a: files changed but version is still 1\.0\.0/);
});

test('a shipped change with a new version passes', (t) => {
  const r = check(t, { 'plugins/a/skills/a/SKILL.md': 'two', 'plugins/a/.claude-plugin/plugin.json': manifest('1.0.1') });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /a: 1\.0\.0 -> 1\.0\.1/);
});

test('tests, the README, the glossary and files outside plugins need no new version', (t) => {
  const r = check(t, {
    'plugins/a/test/a.test.js': 'x', 'plugins/a/tests/b.test.ts': 'x',
    'plugins/a/README.md': 'x', 'plugins/a/GLOSSARY.md': 'x', 'README.md': 'x',
  });
  assert.equal(r.status, 0, r.stderr);
});

test('a new plugin passes', (t) => {
  const r = check(t, { 'plugins/b/.claude-plugin/plugin.json': manifest('1.0.0'), 'plugins/b/skills/b/SKILL.md': 'x' });
  assert.equal(r.status, 0, r.stderr);
});

test('a base this clone lacks falls back to the commit before HEAD', (t) => {
  const r = check(t, { 'plugins/a/skills/a/SKILL.md': 'two' }, '0'.repeat(40));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /comparing with HEAD\^/);
});
