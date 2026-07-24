---
feature: denox-upgrade
status: approved
author: olavomello
reviewed_by: olavomello
date: 2026-07-15
---

# denox upgrade — Specification (1.1)

## Objective

Let a project scaffolded with `denox new` pull later framework fixes and improvements into its
**core** files, without touching the user's own code. Today `denox new` clones the template and cuts
the cord — the project is a frozen copy. `denox upgrade` restores a controlled update path:
overwrite core, preserve user code, and (opt-in) confirm before each overwrite.

## Scope

### In scope

**1. The core manifest — `.denox-core.json`**

A file shipped in the template listing the paths the framework owns:

```json
{
  "version": "1.0.0",
  "core": [
    "src/shared/",
    "src/middleware/",
    "src/config/",
    "src/app.ts",
    "src/main.ts",
    "src/api/auth/",
    "src/api/payments/",
    "src/api/users/",
    "src/api/products/",
    "src/api/contact/",
    "src/api/health/",
    "cli/",
    "scripts/",
    "migrations/",
    "deno.json"
  ]
}
```

Explicit paths, because core and user code share directories: `src/api/` holds both framework slices
(core) and `denox g feature` output (the user's). Convention-by-folder cannot express that; an
enumerated list can. Anything **not** listed is the user's and is never touched.

**2. `denox upgrade` — the command**

```bash
denox upgrade                 # overwrite core to the latest template, keep user code
denox upgrade --interactive   # ask before overwriting each changed core file
denox upgrade --dry-run       # list what would change, touch nothing
denox upgrade --ref=v1.2.0    # upgrade to a specific tag (default: latest release)
```

Behaviour:

- fetches the template at the target ref (shallow clone to a temp dir, the `denox new` mechanism);
- reads the **template's** `.denox-core.json` (the source of truth for what core is at that
  version);
- for each core path, compares template vs project and, when different:
  - default: overwrites, printing `updated <path>`;
  - `--interactive`: shows a short diff summary and asks (y/N) per file;
  - `--dry-run`: prints `would update <path>`, writes nothing;
- **never** touches a path outside the manifest (user code is invisible to the command);
- rewrites the project's `.denox-core.json` to the new version on success;
- leaves a one-line summary: N updated, M unchanged, K skipped.

**3. Safety rails**

- **Refuses on a dirty git tree** unless `--force`: uncommitted changes + overwrite = lost work, so
  the command checks `git status` first and tells the user to commit or stash. This is the primary
  guard.
- **Backup note**: the summary reminds the user the changes are staged in their working tree and
  reviewable via `git diff` before they commit.
- `deno.json` is core (tasks/imports evolve), but the command **merges** rather than overwrites it:
  framework-managed tasks are updated, user-added tasks/imports are preserved. (If merge proves
  fragile, fall back to a diff-and-warn for `deno.json` specifically.)

### Out of scope

Structural migrations (moving/renaming files the user may depend on — a later concern); three-way
merge of user-edited core files (the command overwrites; `--interactive` + the git-clean guard are
the safety model, not a merge engine); downgrade; updating the core library in place without a
template fetch (that is the "core as a JSR library" model — a separate, much larger effort,
explicitly not this); auto-upgrade on any schedule.

## Functional Requirements

- FR-1: `denox upgrade --dry-run` lists every core file that differs from the target template and
  writes nothing.
- FR-2: `denox upgrade` overwrites differing core files and leaves all non-manifest (user) files
  byte-identical.
- FR-3: `--interactive` prompts per changed core file; declining one leaves it untouched and
  continues.
- FR-4: the command refuses to run on a dirty git tree without `--force`, naming the guard.
- FR-5: after a successful run the project's `.denox-core.json` version matches the target
  template's.
- FR-6: a path outside the manifest is never read for overwrite nor modified, proven by a fixture
  with a user file colliding in a core dir.
- FR-7: `--ref` targets a specific tag; the default is the latest release.

## Non Functional Requirements

- NFR-1: the CLI stays self-contained (no `@/` imports, embedded logic) so it still runs from the
  raw URL / JSR.
- NFR-2: no dependency beyond git + Deno std already used by the CLI.
- NFR-3: read-only until the write phase; `--dry-run` and the git-clean check run before anything is
  touched.

## Security Considerations

The command fetches and overwrites source files, so trust in the template ref matters: it clones
from the pinned DenoX repo over HTTPS (or the `--url` the user already trusts for `new`), never an
arbitrary source, and the git-clean guard means every change is reviewable in `git diff` before the
user commits — nothing is silently applied. No secrets are read or written; `.env` is user-owned and
never in the manifest.

## Tests

Unit: manifest parsing, path classification (core vs user), the diff decision (identical → skip,
different → update). Integration (in-repo, like the existing CLI tests): scaffold a temp project,
modify a core file and a user file, run upgrade against a template fixture, assert core is restored
and the user file is byte-identical (FR-2/FR-6); `--dry-run` writes nothing (FR-1); the dirty-tree
refusal (FR-4). Estimated +8–10 tests.

## Documentation

`docs/cli.md` (the `upgrade` command + the overwrite/preserve model and the git-clean guard),
`docs/upgrading.md` (how to keep a project current, the `--interactive`/`--dry-run`/`--ref` flags,
what counts as core), the core manifest documented in `AGENTS.md` (adding a core module means adding
its path to `.denox-core.json` in the same patch — a new release-rite item), CHANGELOG, ROADMAP.
