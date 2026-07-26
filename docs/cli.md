# CLI

`denox` scaffolds projects and generates code that follows every house convention — MVC slice,
tests, OpenAPI description, explicit registration.

## Install

```bash
deno install -grA -n denox https://raw.githubusercontent.com/olavomello/denox/main/cli/main.ts
```

Or run it without installing:

```bash
deno run -A https://raw.githubusercontent.com/olavomello/denox/main/cli/main.ts new my-shop
```

The CLI is a single self-contained file (no dependencies, nothing imported from `src/`), so the raw
URL is all it needs.

## `denox new <name>`

```bash
denox new my-shop --url=https://my-shop.deno.net
```

Shallow-clones the template, removes its git history and starts a fresh one, resets `VERSION` to
`0.1.0` and the changelog, and personalizes `denox.config.ts` and the README with your project name.
`--template=` points at a different repository (you trust what you point at).

The generated project passes `deno task ci` untouched.

## `denox generate feature <name>` (alias `g`)

```bash
denox g feature reviews
```

Writes a complete API slice — model, DTO, repository (interface + in-memory + Deno KV), service,
controller, routes with a **colocated OpenAPI description**, plus an integration test skeleton — and
wires it into `src/api/main.ts` at the `// denox:features` anchor.

Because the description ships with the slice, the parity test passes immediately; run
`deno task insomnia` to add the endpoints to the collection.

If you removed the anchor, the files are still generated and the two wiring lines are printed for
you to paste — the CLI never guesses at edited code. Existing features and invalid names abort with
an error; nothing is ever overwritten.

## `denox remove feature <name>` (alias `rm`)

```bash
denox rm feature reviews --dry-run   # see exactly what would go
denox rm feature reviews
```

The exact inverse of `generate feature`: **unwires the router first** (so an interrupted run never
leaves imports pointing at missing modules — the failure mode this command exists to prevent), then
deletes the slice and its test. `src/api/main.ts` is left byte-identical to what it was before
generation — no leftover import, no blank-line scar.

Framework slices (`health`, `auth`, `users`, `products`, `contact`, `payments`) are refused: they
are the scaffold's own surface, so removing them is a deliberate manual decision. Unknown features
error out, and `--dry-run` is the guard rail (the CLI never prompts).

Afterwards, run `deno task insomnia` — the collection still carries the removed endpoints until it
is regenerated.

## Task shortcuts

For the tasks you run daily, the CLI proxies `deno task` from inside a project:

```bash
denox dev                     # deno task dev
denox test                    # deno task test
denox test --filter payments  # args pass through verbatim
denox migrate                 # deno task migrate
denox migrate:status          # deno task migrate:status
```

These are a curated set (not every task) so `--help` stays meaningful; for anything else, use
`deno task <name>` directly. Two guards apply: the command must run from a project root (a
`deno.json` present), and the task must be defined there — otherwise it errors and exits without
spawning.

## `denox upgrade`

```bash
denox upgrade                 # pull framework core fixes into this project
denox upgrade --interactive   # confirm before overwriting each core file
denox upgrade --dry-run       # list what would change, touch nothing
denox upgrade --ref=v1.2.0    # upgrade to a specific tag (default: latest)
```

Pulls later framework fixes and improvements into a project's **core** files without touching your
own code. It fetches the template, reads the template's `.denox-core.json` — the list of paths the
framework owns — and, for each core file that differs, overwrites it (or, with `--interactive`, asks
first). Anything **not** in the manifest is yours and is never touched: the generated slices from
`denox g feature`, your config, your `.env`.

Core and user code share `src/api/` (the built-in slices are core; your generated ones are not),
which is why ownership is an explicit manifest rather than a folder rule.

**The guard:** `upgrade` refuses to run on a dirty git tree unless `--force` — overwriting on top of
uncommitted work loses it. Commit or stash first; then every change is reviewable in `git diff`
before you commit. Start with `--dry-run` to see the plan.

## `denox generate page <route>`

```bash
denox g page docs/faq
denox g page items/[id]
```

Creates the page file and regenerates the route table.

## Inside the repo

```bash
deno task cli g feature reviews
```
