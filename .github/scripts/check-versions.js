'use strict';

// Fails when a plugin's shipped files changed since a base commit and its version did not:
// Claude Code gives people who installed by URL no update until `version` changes.
//
// Run: node .github/scripts/check-versions.js [base]     (base defaults to origin/main)

const { execFileSync } = require('node:child_process');

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const isCommit = (ref) => {
  try { git('rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`); return true; } catch { return false; }
};

/** The plugin's version at a commit, or null when it has no manifest there. */
function versionAt(ref, plugin) {
  const file = `plugins/${plugin}/.claude-plugin/plugin.json`;
  if (!git('ls-tree', '--name-only', '--full-tree', ref, '--', file).trim()) return null;
  return JSON.parse(git('show', `${ref}:${file}`)).version;
}

const isShipped = (file) => !/^(tests?\/|(README|GLOSSARY)\.md$|\.gitignore$)/.test(file);

let base = process.argv[2] || 'origin/main';
if (!isCommit(base)) {
  // A force push can name a commit this clone doesn't have.
  console.log(`${base} is not a commit here; comparing with HEAD^`);
  base = 'HEAD^';
}

const changed = new Set();
for (const path of git('diff', '--name-only', '--no-renames', '-z', base, 'HEAD').split('\0')) {
  const [, plugin, file] = /^plugins\/([^/]+)\/(.+)$/s.exec(path) || [];
  if (plugin && isShipped(file)) changed.add(plugin);
}

let failed = false;
for (const plugin of changed) {
  const before = versionAt(base, plugin);
  const after = versionAt('HEAD', plugin);
  if (before === null || after === null) continue; // added or removed
  if (before === after) {
    failed = true;
    console.error(`${plugin}: files changed but version is still ${after}; bump plugins/${plugin}/.claude-plugin/plugin.json`);
  } else {
    console.log(`${plugin}: ${before} -> ${after}`);
  }
}
if (!failed) console.log('plugin versions ok');
process.exitCode = failed ? 1 : 0;
