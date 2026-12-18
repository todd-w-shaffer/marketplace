'use strict';

// The command classifier: why a Bash command a Claude Code session is about to
// run is denied, read from the command's text alone. commit-gate's guard asks
// it before every Bash call in a gated repository (GLOSSARY.md, "Command
// classifier"). It reads no file and starts no process: whether the session
// holds the push grant is the caller's, asked through `room`.
//
// Denies a Bash command that would skip the gate:
// - `--no-verify`, an abbreviation of it, or `-n` on a `git commit`, which skip
//   commit-msg;
// - `core.hooksPath` given a value, which points git at another hooks
//   directory: `git -c core.hooksPath=…`, a `git config` call that sets it,
//   or a GIT_CONFIG_* variable that names it. Reading it is no change;
// - a path component `commit-gate/`, the token directory;
// - a change to `CLAUDECODE` or `CLAUDE_CODE_SESSION_ID`, which the stub and
//   `check` read: an assignment, or `unset`, `export`, `declare`, their kin or
//   `env` naming either where a command starts; and `env -i`, which clears
//   both without naming them. `echo $CLAUDECODE` and `printenv` only read;
// - this script's mint, guard, install and uninstall, which are on the
//   session's PATH;
// - a PATH assignment on a line with a `git commit`, which would put a fake
//   commit-gate ahead of this one for the stub to find;
// - `npm run deploy`, with or without a /ship call, because /ship never
//   deploys;
// - a push outside a /ship call: `git push` behind any path to git and any of
//   git's own options (`/usr/bin/git push`, `git -C <dir> push`,
//   `git -c <key>=<value> push`, `rtk git push`), `npm run push:checked`, and
//   `ship-run` at a command position, whose pushes run as its children.
//   Inside a /ship call it denies a push with `--no-verify`, which skips the
//   pre-push hook. `git stash push` is no push: the verb is `stash`.
//
// The push and deploy checks run after the others, so a held `ship` token
// skips none of them.
//
// **The guard is defence in depth, not the gate.** A script file, an alias or a
// flag spelled at run time passes it. It reads the command without heredoc
// bodies and without quoted strings that hold whitespace, so a commit message
// may name any of the above; a quoted word with no whitespace is still read.

// The words a denied command names: each check below needs one of them, so a
// command with none is allowed before any check runs. `git` is not one: a
// commit check needs `commit` (as does `commit-gate`), a push check `push`, and
// the `git config` check `hookspath`, so `git status` and `git log` pass here.
// scripts/gated keeps the same list as shell patterns, to start Node only for
// such a command; commit-gate-hooks.test.js holds the two equal. A check that
// needs another word adds it here, or its own tests fail.
const WORDS = /commit|push|[Hh][Oo][Oo][Kk][Ss][Pp][Aa][Tt][Hh]|CLAUDE|env|npm|ship-run/;

const SP = '[^\\S\\n]';
const COMMITS = new RegExp(`(^|[^A-Za-z0-9_-])git(${SP}[^|;&\\n]*)?${SP}commit(${SP}[^|;&\\n]*)?`, 'gm');
const SKIP_FLAG = /(^|\s)["']?(--no-ve[a-z]*|-[A-Za-z]*n[A-Za-z]*)["']?(\s|=|$)/m;
// What `env` reads before its command: an option that takes a separate
// argument, any other option, or a NAME=value assignment.
const ENV_WORD = `(?:-[CPSu]|--(?:chdir|split-string|unset))${SP}+\\S+|-\\S*|[A-Za-z_][A-Za-z0-9_]*=\\S*`;
const ENV_CLEAR = new RegExp(
  `(^|[^A-Za-z0-9_])env(?:${SP}+(?:${ENV_WORD}))*${SP}+(?:-[A-Za-z0-9]*i[A-Za-z0-9]*|-|--ignore-environment)(?:${SP}|$)`,
  'm');
// `env` whose options include a word it takes from a variable, `env $unsets`,
// which may hold `-u CLAUDECODE` or `-i`. A variable in an assignment's value
// is a value, not an option.
const ENV_DYNAMIC = new RegExp(`(^|[^A-Za-z0-9_])env(?:${SP}+(?:${ENV_WORD}))*${SP}+["']?\\$`, 'm');

// The command as the checks read it: each backslash-newline deleted, as the
// shell deletes it, each heredoc body dropped, and each quoted string that
// holds whitespace emptied.
// A quoted word with no whitespace is kept, so a quoted flag is still read,
// but a separator in it is a literal, not a command start: `grep -E 'a|ship-run'`
// runs no ship-run. Each such separator reads as `,`, neither a separator nor
// a word character, so a name the checks deny (`commit-gate/`, `CLAUDECODE=`)
// is still read beside it. A double-quoted word with `$(` or a backtick runs a command inside the
// quotes, so it keeps its separators. The quoted strings
// are read in one pass from left to right, so the text between two of them is
// never taken for a third.
function readable(command) {
  return command
    .replace(/\\\n/g, '')
    .replace(/(<<-?[ \t]*["']?(\w+)["']?[^\n]*\n)(?:[\s\S]*?\n)?[ \t]*\2[ \t]*(?:\n|$)/g, '$1')
    .replace(/"[^"]*"|'[^']*'/g, (q) => {
      if (/\s/.test(q)) return q[0] + q[0];
      if (q[0] === '"' && /\$\(|`/.test(q)) return q;
      return q.replace(/[;&|()<>`]/g, ',');
    });
}

// Where a word ends: a blank, a separator, a redirect, a backtick, or the end.
const WORD_END = `(?=${SP}|[;&|)<>\`]|$)`;
// A push is git's `push` verb: `git`, then git's own options, then `push`.
// These options take the next word as their value, so `git -C push status`
// names a directory, not the verb.
const GIT_VALUED = '(?:-C|-c|--git-dir|--work-tree|--namespace|--config-env)';
const GIT_OPTION = `(?:${GIT_VALUED}${SP}+\\S+|(?!${GIT_VALUED}(?:\\s|$))-\\S*)`;
// The variables the stub and `check` read. A change is an assignment (a `$`
// before the name reads it), or a command that changes the environment
// naming one where a command starts.
const GATE_VARS = '(?:CLAUDECODE|CLAUDE_CODE_SESSION_ID)';
const GATE_VAR_SET = new RegExp(`(^|[^A-Za-z0-9_$])${GATE_VARS}\\+?=`, 'm');
const GATE_VAR_CHANGE = new RegExp(`(?:^|[;&|(\`\\n])${SP}*(?:(?:then|do|else|!|\\{)${SP}+)*`
  + `(?:unset|export|declare|typeset|local|readonly|env)(?=${SP})[^;&|()\`\\n]*[^A-Za-z0-9_$]${GATE_VARS}(?![A-Za-z0-9_])`, 'm');
// core.hooksPath given a value: a key=value pair (`git -c`,
// GIT_CONFIG_PARAMETERS), the value of a GIT_CONFIG_KEY assignment, or a
// `git config` call with a word after the key that is neither an option nor a
// redirect.
const HOOKS_PATH_SET = /=["']?core\.hookspath|core\.hookspath["']?=/im;
const HOOKS_PATH_CONFIG = new RegExp(`(^|[^A-Za-z0-9_-])git(?:${SP}+${GIT_OPTION})*${SP}+config(?=${SP})[^;&|\\n]*`
  + `${SP}["']?core\\.hookspath["']?${SP}+(?![0-9]*[<>])[^-\\s;&|<>]`, 'im');
const PUSHES = new RegExp(
  `(^|[^A-Za-z0-9_-])git(?:${SP}+${GIT_OPTION})*${SP}+push${WORD_END}[^|;&\\n]*`, 'gm');
// `ship-run` pushes in its own child processes, which no hook sees, so the
// call is the push: a word that ends in `ship-run` behind any path, at a
// command position, so `cat bin/ship-run` is no push.
const SHIP_RUNS = new RegExp(`(?:^|[;&|(\`\\n])${SP}*(?:\\S*/)?ship-run${WORD_END}[^|;&\\n]*`, 'gm');
// An npm script run: `npm`, its options, `run` or `run-script`, their options,
// then the script name, which ends at a blank or a separator, so
// `deploy:staging` is another script. An option may take the next word.
const NPM_OPTION = `-\\S*(?:${SP}+[^-\\s;&|]\\S*)?`;
const npmRun = (script) => new RegExp(`(^|[^A-Za-z0-9_-])npm(?:${SP}+${NPM_OPTION})*${SP}+run(?:-script)?`
  + `(?:${SP}+${NPM_OPTION})*${SP}+${script}${WORD_END}[^|;&\\n]*`, 'gm');
const CHECKED_PUSHES = npmRun('push:checked');
const DEPLOYS = npmRun('deploy');
const PUSH_SKIP = /(^|\s)["']?--no-ve[a-z]*["']?(\s|=|$)/m;

const VIA_COMMIT = 'Commit through /commit (the Skill tool, commit-skill:commit).';
const VIA_SHIP = 'A Claude Code session pushes through /ship (the Skill tool, commit-skill:ship).';
const VIA_TERMINAL = 'A deploy runs from a terminal or the CI pipeline.';

/**
 * Why `command` is denied, as `{ reason, via }`, or null when it is not.
 * `room()` answers whether the session holds a `ship` token; it runs only
 * for a push, so a command that pushes nothing reads no token.
 */
function denial(command, room) {
  // The shell deletes each backslash-newline, so `git com\⏎mit` runs a commit.
  if (!WORDS.test(command.replace(/\\\n/g, ''))) return null;
  const shell = readable(command);
  const deny = (reason, via = VIA_COMMIT) => ({ reason, via });
  // Each `git … commit` up to the next `|`, `;` or `&`, so another command's
  // flag on the same line is not read as the commit's.
  const commits = (shell.match(COMMITS) || []).join('\n');
  if (commits && SKIP_FLAG.test(commits)) return deny('--no-verify and -n skip the git hook');
  if (HOOKS_PATH_SET.test(shell) || HOOKS_PATH_CONFIG.test(shell)) return deny('core.hooksPath moves the git hooks');
  if (/(^|[^A-Za-z0-9_.-])commit-gate\//m.test(shell)) return deny("the token directory is the hooks' alone");
  if (GATE_VAR_SET.test(shell) || GATE_VAR_CHANGE.test(shell)) {
    return deny('the git hook reads CLAUDECODE and CLAUDE_CODE_SESSION_ID');
  }
  if (ENV_CLEAR.test(shell)) return deny('env -i clears CLAUDECODE, which the git hook reads');
  if (ENV_DYNAMIC.test(shell)) return deny("env's options from a variable can clear CLAUDECODE, which the git hook reads");
  if (new RegExp(`(^|[^A-Za-z0-9_.-])commit-gate${SP}+(mint|guard|install|uninstall)(${SP}|$)`, 'm').test(shell)) {
    return deny("commit-gate's mint and guard are Claude Code's, and install and uninstall run from a terminal");
  }
  if (commits && new RegExp(`(^|[^A-Za-z0-9_])(PATH\\+?=|export${SP}+PATH([^A-Za-z0-9_]|$))`, 'm').test(shell)) {
    return deny('a PATH set on a git commit line can stand in for commit-gate');
  }
  if (shell.match(DEPLOYS)) return deny('a Claude Code session does not run npm run deploy', VIA_TERMINAL);
  const pushes = [PUSHES, CHECKED_PUSHES, SHIP_RUNS].flatMap((re) => shell.match(re) || []).join('\n');
  if (!pushes) return null;
  if (PUSH_SKIP.test(pushes)) return deny('--no-verify skips the pre-push hook', VIA_SHIP);
  if (!room()) return deny('no /ship call made room for this push', VIA_SHIP);
  return null;
}

module.exports = { denial, WORDS };
