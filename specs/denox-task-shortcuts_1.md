---
feature: denox-task-shortcuts
status: approved
author: olavomello
reviewed_by: olavomello
date: 2026-07-15
---

# denox task shortcuts — Specification (1.1)

## Objective

Give the `denox` CLI a small set of named shortcuts for the tasks people run every day, so
`denox dev` runs `deno task dev` from inside a project. A curated list (not a generic passthrough)
keeps `--help` meaningful and the surface honest — only the commands worth a shortcut get one.

## Scope

### In scope

**Named shortcuts** — each proxies a `deno task`:

| Shortcut               | Runs                       |
| ---------------------- | -------------------------- |
| `denox dev`            | `deno task dev`            |
| `denox test`           | `deno task test`           |
| `denox migrate`        | `deno task migrate`        |
| `denox migrate:status` | `deno task migrate:status` |

- Extra args pass through: `denox test --filter payments` → `deno task test --filter payments`.
- Each runs `deno task <name>` in the current directory, inheriting stdio (the child's output is the
  user's output), and the CLI exits with the child's exit code.

**Guards (in order):**

1. **Must be in a project** — a `deno.json` in the current directory. If absent: a clear error ("run
   this from a DenoX project root") and exit 1.
2. **The task must exist** — read `deno.json`, and if the target task is not defined, error naming
   the missing task (and, when close, the available ones) and exit 1 rather than letting `deno task`
   emit a rawer message.

Only after both guards pass does the command spawn `deno task`.

### Out of scope

A generic `denox <anything>` passthrough (decided against: a fixed list keeps `--help` truthful);
shortcuts for rarely-run tasks (`fmt`, `lint`, `check`, `start`, `coverage`, `compile`, `insomnia` —
`deno task X` is already short and clear for those); reimplementing task logic in the CLI (shortcuts
only shell out to `deno task`); watch/reload flags beyond what the underlying task already does.

## Functional Requirements

- FR-1: `denox dev` / `test` / `migrate` / `migrate:status` run the matching `deno task` and exit
  with its code.
- FR-2: trailing args after the shortcut are forwarded verbatim to `deno task`.
- FR-3: run outside a project (no `deno.json`) → error + exit 1, nothing spawned.
- FR-4: a shortcut whose task is missing from `deno.json` → error naming it
  - exit 1, nothing spawned.
- FR-5: the shortcuts appear in `denox --help`.

## Non Functional Requirements

- NFR-1: the CLI stays self-contained (no `@/` imports) so it still runs from the raw URL / JSR.
- NFR-2: no new dependency — `Deno.Command` + reading `deno.json`, both already used.
- NFR-3: the guards (project + task existence) are pure/​testable in isolation from the spawn.

## Security Considerations

The shortcuts only invoke `deno task <fixed-name>` — the task name is from the curated list, never
interpolated from arbitrary user input, so there is no command-injection surface. Task definitions
themselves live in the user's own `deno.json`.

## Tests

Unit: the task-existence check (present → ok, absent → the error path), the project detection
(deno.json present/absent), and that only whitelisted shortcuts are recognized. Integration
(in-repo, like existing CLI tests): `denox test` from the repo root runs and returns the task's
code; running a shortcut from a directory without `deno.json` returns 1 without spawning. Estimated
+5–6 tests.

## Documentation

`docs/cli.md` (a "Task shortcuts" section listing the four and the args-passthrough), README Tasks
note that `denox dev`/`test`/`migrate` mirror the tasks, CHANGELOG.
