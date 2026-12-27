# Marketplace

A Claude Code plugin marketplace by Todd Shaffer. Users add this marketplace and install plugins from it.

## ABSOLUTE RULES

**NEVER delete files or directories without explicit permission.** No exceptions.

## Structure

```
.claude-plugin/marketplace.json   # the plugin list
plugins/<name>/                   # plugins that live in this repo
GLOSSARY-MAP.md                   # points to each plugin's GLOSSARY.md (terms used in code and commits)
docs/specs/                       # specs, e.g. for /savor
```

Small plugins live here under `plugins/<name>/`, listed with a relative source
(`"source": "./plugins/<name>"`). Larger plugins with their own code and tests (coolant) live in
their own repos and are listed by URL. No submodules.

commit-skill is skills plus Node scripts (`bin/`, `lib/`, `hooks/`). run-board is a TypeScript mod
(`hooks/register.tsx`), not a skill. clearmind and sittings are skills only.
Check the plugin's GLOSSARY.md before naming things in commit-skill or run-board.

```bash
node --test plugins/commit-skill/test/*.test.js
node --test plugins/sittings/test/*.test.js
claude plugin test plugins/run-board     # TypeScript mod; tests in plugins/run-board/tests/
node --test .github/scripts/check-versions.test.js
node .github/scripts/check-versions.js   # changed plugins have a new version; compares HEAD with origin/main
claude plugin validate --strict . && for p in plugins/*/; do claude plugin validate --strict "$p"; done   # a type error fails it
```

CI (`.github/workflows/ci.yml`) runs all of these on every push to `main`.

A push that changes a plugin's shipped files must change `version` in its `plugin.json`, once per push:
people who installed by URL get no update until it changes. Tests, `README.md` and `GLOSSARY.md` don't count.

Work goes straight to `main`; no PRs. Commit with `/commit`: subjects are `<type>(<scope>): <subject>`
with a Recipe and Changes body. Older commits in other styles predate the convention.

On the maintainer's machine the marketplace is registered as a local directory source, so
`claude plugin update` and `/reload-plugins` pick up this working copy, uncommitted edits included,
and commit-skill's `bin/` is on PATH from here. Anyone who installs by URL gets what's on GitHub.

## Usage

```bash
# Add marketplace
claude plugin marketplace add todd-w-shaffer/marketplace

# Install a plugin
claude plugin install coolant@todd-w-shaffer
```

The marketplace name is `todd-w-shaffer`. Install syntax is `pluginname@todd-w-shaffer`.

## Adding a new plugin

A skill plugin: add `plugins/<name>/.claude-plugin/plugin.json` and `plugins/<name>/skills/...`,
then an entry in `.claude-plugin/marketplace.json`:

```json
{ "name": "<name>", "description": "Short description", "source": "./plugins/<name>", "category": "<category>" }
```

A plugin in its own repo: list it by URL instead:

```json
{
  "name": "<name>",
  "description": "Short description",
  "source": { "source": "url", "url": "https://github.com/todd-w-shaffer/<repo>.git" },
  "category": "<category>"
}
```

Run `claude plugin validate --strict .` and `claude plugin validate --strict plugins/<name>` before committing.
Add a row to the "Available Plugins" table in `README.md`.
