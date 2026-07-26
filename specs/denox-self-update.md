---
feature: denox-self-update
status: approved
author: olavomello
reviewed_by: olavomello
date: 2026-07-15
---

# denox self-update — Specification (1.1)

## Objective

Stop users from hitting a stale CLI (and the lock-integrity error that follows a code change)
without having to look up the reinstall command. On each run the CLI checks whether a newer version
is published; if so it says so and offers to update itself (y/N), running the correct reinstall
command — `--reload --no-lock`, from a lock-safe context — so the update never trips over a
project's `deno.lock`.

## Background — the bug this closes

Two things bit a real user:

1. `CLI_VERSION` is baked into `cli/main.ts` and had gone stale (0.9.0 while the framework was past
   1.0), so there was no signal to update.
2. The docs told users to run `deno run <raw-url> new …` **from inside a project**, which writes the
   remote CLI's hash into that project's `deno.lock`. A later `deno install`/`run` of the same URL
   from inside the project then fails an integrity check when the code has changed, even with
   `--reload`, because the project lock still pins the old hash.

This feature addresses (1) directly and (2) both by fixing the docs and by having the self-update
run from a lock-safe context.

## Scope

### In scope

**1. Version check on every run**

- Before dispatching a command, the CLI fetches the published version (`VERSION` on the repo's
  default branch, over the raw URL it already trusts) and compares it to its own `CLI_VERSION`.
- Network failure, timeout, or a non-parseable response is **non-fatal**: the check is skipped
  silently and the command runs as normal. A version check must never block the actual work or add a
  visible error.
- A short timeout (≈2s) bounds the per-run cost; the requested behaviour is to check every run, so
  there is no cache, but the timeout keeps a slow or offline network from hanging the CLI.

**2. Prompt to update (y/N)**

- When the remote version is newer, print a one-line notice
  (`denox X.Y.Z is available (you have A.B.C)`) and ask `Update now? (y/N)`.
- **y** → run the reinstall in a lock-safe way (below), then continue with the user's original
  command on success, or report the failure and continue on the old version if it fails.
- **N / empty / non-interactive stdin** → continue with the current version; print the exact manual
  command once so it is copy-pasteable.
- `--no-update-check` skips the check entirely (for scripts/CI); a `denox` invocation that is itself
  the update must not recurse.

**3. Lock-safe reinstall**

- The update runs: `deno install -grA -n denox --reload --no-lock <raw-url>` — `--reload` refetches
  the changed source, `--no-lock` ignores any project `deno.lock` so a poisoned lock cannot block
  the update (the exact failure the user hit).
- The command is fixed (never interpolated from untrusted input); only the raw URL — the same
  constant the CLI already uses — is substituted.

**4. Keep `CLI_VERSION` honest**

- `CLI_VERSION` is bumped to the current framework version and added to the release rite
  (AGENTS.md): closing a version updates `CLI_VERSION` in the same patch, so the "newer available"
  signal is truthful.

**5. Docs fix (the lock-poisoning root cause)**

- `docs/cli.md` / README install instructions use the installed `denox` command, and where the raw
  URL is shown, advise running it **outside a project** or with `--no-lock`. Add an "Installing &
  updating the CLI" note: update with `--reload --no-lock`, and that self-update does this
  automatically.

### Out of scope

Silent auto-update with no prompt (rejected: a CLI changing under the user mid-flow, or pulling a
broken `main`, is worse than a one-line prompt); caching the check across runs (the chosen behaviour
is every run, bounded by the timeout); updating to a pinned older version (that is
`denox upgrade --ref` for project core, a different axis); a package-manager distribution
(JSR/homebrew) — a separate, larger effort.

## Functional Requirements

- FR-1: on a run where remote `VERSION` > `CLI_VERSION`, the CLI prints the availability notice and
  prompts `Update now? (y/N)`.
- FR-2: answering `y` runs `deno install … --reload --no-lock <url>` and, on success, proceeds with
  the original command.
- FR-3: answering `N`, an empty line, or a non-interactive stdin proceeds on the current version and
  prints the manual command once.
- FR-4: any failure of the version check (network/timeout/parse) is silent and the command runs
  normally.
- FR-5: `--no-update-check` skips the check; the self-update invocation does not itself trigger a
  nested check.
- FR-6: when versions match, there is no notice and no measurable behaviour change beyond the
  bounded check.

## Non Functional Requirements

- NFR-1: the CLI stays self-contained (no `@/` imports) so it still runs from the raw URL / JSR.
- NFR-2: the version check adds at most ~2s worst case (timeout) and 0 on the happy path beyond one
  small GET; failures never surface.
- NFR-3: version parse/compare and the "should prompt" decision are pure and unit-tested without
  network; the fetch and the spawn are the only side-effecting parts.

## Security Considerations

The self-update shells out to a fixed `deno install` command against the same raw URL the CLI
already trusts — no part of the command is built from network or user input, so there is no
injection surface. `--no-lock` only affects this one install (it does not alter the user's project
lock). Because the update fetches and runs new code, it happens **only after an explicit y**, never
silently — the prompt is the consent boundary. The version check is a plain GET of `VERSION`; a
hostile response can at worst cause a skipped check (failures are swallowed), never code execution.

## Tests

Unit: semver-ish compare (newer / same / older / malformed), the "should-prompt" decision from a
(local, remote) pair, and that a non-interactive stdin resolves to "don't update". Integration
(in-repo, CLI style): with the check stubbed to report a newer version and stdin "n", the original
command still runs and exits 0; with `--no-update-check`, no prompt appears. The network fetch
itself is not hit in tests (injected). Estimated +6–8 tests.

## Documentation

`docs/cli.md` — an "Installing & updating the CLI" section (install outside a project or with
`--no-lock`; the CLI auto-offers updates; manual command is `deno install … --reload --no-lock`),
and fix the `deno run <url>` example that poisons the lock. README install block aligned. AGENTS.md
— `CLI_VERSION` bump added to the version-closing rite. CHANGELOG.
