'use strict';

// What the ship-run suites share: a clone of a bare origin, and ship-run run in it.

const fs = require('fs');
const path = require('path');
const { PATH_ENV, SESSION, run, sandbox, which } = require('./gate-sandbox');
const { openMarker } = require('./cases');

const BIN = path.join(__dirname, '..', 'bin', 'ship-run');
const REAL_GIT = which('git');

function setup(t, opts) {
  const sb = sandbox(t);
  const repo = sb.clone('work', opts);
  const env = {
    TOKEN_LEDGER_FILE: path.join(sb.root, 'ledger.jsonl'),
    TOKEN_LEDGER_MARKERS: path.join(sb.root, 'markers.json'),
    CLAUDE_CODE_SESSION_ID: SESSION,
    GIT_TERMINAL_PROMPT: '0',
    SHIP_RUN_BACKOFF_MS: '0',
    // npm in a fresh HOME checks for its own update and builds a cache: skip both, so a loaded run stays in time.
    npm_config_update_notifier: 'false',
    npm_config_cache: path.join(sb.root, 'npm-cache'),
  };
  const shipRun = (args = [], { bin = BIN, cwd = repo, session, env: extra = {} } = {}) => {
    if (session) extra = { ...extra, CLAUDE_CODE_SESSION_ID: session };
    const r = run(bin, args, { cwd, timeout: 30000, env: sb.envWith({ ...env, ...extra }) });
    let json = null;
    try { json = JSON.parse(r.stdout); } catch { /* usage errors print no JSON */ }
    return { ...r, json };
  };
  const write = (name, text = `${name}\n`, cwd = repo) => {
    fs.mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true });
    fs.writeFileSync(path.join(cwd, name), text);
  };
  const commit = (name, text, cwd = repo) => {
    write(name, text, cwd);
    sb.git(cwd, 'add', name);
    sb.git(cwd, 'commit', '-q', '-m', `add ${name}`);
    return sb.git(cwd, 'rev-parse', 'HEAD');
  };
  const remoteSha = (branch = 'main') => sb.git(path.join(sb.root, 'origin.git'), 'rev-parse', branch);
  /** The repo's open ship, read from this sandbox's markers. */
  const marker = () => {
    process.env.TOKEN_LEDGER_MARKERS = env.TOKEN_LEDGER_MARKERS;
    return openMarker(repo);
  };
  /** A teammate's push: another clone commits `name` and pushes it to main. */
  const teammate = (name, text) => {
    const other = path.join(sb.root, 'teammate');
    if (!fs.existsSync(other)) sb.clone('teammate');
    else sb.git(other, 'pull', '-q', '--rebase');
    commit(name, text, other);
    sb.git(other, 'push', '-q', 'origin', 'HEAD:main');
  };
  /** A package.json committed with `scripts`. */
  const pkg = (scripts) => commit('package.json', JSON.stringify({ name: 'x', scripts }));
  const hook = (body) => {
    const file = path.join(repo, '.git', 'hooks', 'pre-push');
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(file, 0o755);
  };
  /**
   * A `git` first on PATH, so npm's children inherit it too, that runs real git by absolute path. `onPush` is
   * shell run for the `push` subcommand, read after any `-c` pairs, with `$n` its 1-based count.
   */
  const gitShim = (onPush) => {
    const dir = path.join(sb.root, 'shim');
    fs.mkdirSync(dir, { recursive: true });
    const count = path.join(sb.root, 'push-count');
    fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh
sub=""; skip=0
for a in "$@"; do
  if [ $skip = 1 ]; then skip=0; continue; fi
  case "$a" in -c) skip=1 ;; -*) ;; *) sub="$a"; break ;; esac
done
if [ "$sub" = push ]; then
  n=$(( $(cat '${count}' 2>/dev/null || echo 0) + 1 )); echo $n > '${count}'
  ${onPush}
fi
exec '${REAL_GIT}' "$@"
`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    return { PATH: `${dir}:${PATH_ENV}` };
  };
  return { sb, repo, shipRun, write, commit, remoteSha, marker, teammate, pkg, hook, gitShim, env };
}

module.exports = { BIN, REAL_GIT, setup };
