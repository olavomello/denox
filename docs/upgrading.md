# Keeping a project up to date

A project scaffolded with `denox new` is a copy of the framework, but it stays connected:
`denox upgrade` pulls later core fixes in without touching your code.

## How it works

1. `.denox-core.json` at the project root lists the paths the framework owns (`src/shared/`,
   `src/middleware/`, the built-in slices, `cli/`, `scripts/`, `migrations/`, …).
2. `denox upgrade` fetches the template, and for each core file that differs, overwrites it. Files
   **outside** the manifest — your generated slices, your config, your `.env` — are never read or
   changed.
3. The project's manifest version is bumped to match.

## The workflow

```bash
git status                    # make sure the tree is clean
denox upgrade --dry-run       # see exactly what would change
denox upgrade                 # apply (or --interactive to confirm each file)
git diff                      # review
deno task ci                  # verify
git commit -am "chore: upgrade DenoX core"
```

## Flags

- `--dry-run` — list the changes, write nothing.
- `--interactive` — confirm (y/N) before each core file is overwritten.
- `--ref=<tag>` — upgrade to a specific version (default: latest release).
- `--force` — run even on a dirty git tree (you lose the review safety net).

## What counts as core

Anything listed in the template's `.denox-core.json`. If you have edited a core file and want to
keep your changes, use `--interactive` and decline that file — or move your customization into a
non-core file.

## Projects created before this feature

Add a `.denox-core.json` to the project root (copy it from the template) and `denox upgrade` will
work from then on.
