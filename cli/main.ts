/**
 * `denox` — the DenoX command line.
 *
 * Self-contained by design: no `@/` imports, no std imports, templates
 * embedded as constants — so it runs straight from the raw GitHub URL:
 *
 *   deno install -grA -n denox \
 *     https://raw.githubusercontent.com/olavomello/denox/main/cli/main.ts
 *
 * Commands: `new <name>`, `generate feature <name>`, `generate page
 * <route>`, `help`, `version`. Generators never overwrite existing files
 * and write only inside the current project.
 */

const CLI_VERSION = "0.9.0";
const TEMPLATE_REPO = "https://github.com/olavomello/denox";
const ANCHOR = "// denox:features";

// ---------------------------------------------------------------------------
// Names & arguments
// ---------------------------------------------------------------------------

/** Derived spellings of a feature name. */
export interface Names {
  /** Folder / URL segment (kebab, as typed). */
  readonly kebab: string;
  /** Type prefix (PascalCase). */
  readonly pascal: string;
  /** Identifier prefix (camelCase). */
  readonly camel: string;
}

/**
 * Validates a feature name and derives its spellings.
 *
 * @param input Name as typed (kebab-case).
 * @returns Derived names.
 * @throws Error when the name is invalid or reserved.
 */
export function deriveNames(input: string): Names {
  if (!/^[a-z][a-z0-9-]*$/.test(input)) {
    throw new Error(`Invalid name "${input}": use kebab-case ([a-z][a-z0-9-]*)`);
  }
  if (input.includes("..") || input.includes("/")) {
    throw new Error(`Invalid name "${input}"`);
  }
  const reserved = ["api", "main", "shared", "config", "test", "new", "feature", "page"];
  if (reserved.includes(input)) {
    throw new Error(`"${input}" is a reserved name`);
  }
  const pascal = input.split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  const camel = pascal.charAt(0).toLowerCase() + pascal.slice(1);
  return { kebab: input, pascal, camel };
}

/** Parsed command line. */
export interface Cli {
  readonly command: string;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
}

/**
 * Parses argv (no dependencies): positionals + `--flag=value` pairs.
 *
 * @param argv Raw arguments.
 * @returns Structured command line.
 */
export function parseCli(argv: readonly string[]): Cli {
  const args: string[] = [];
  const flags: Record<string, string> = {};
  for (const arg of argv) {
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq === -1) flags[arg.slice(2)] = "true";
      else flags[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else {
      args.push(arg);
    }
  }
  const [command = "help", ...rest] = args;
  return { command, args: rest, flags };
}

// ---------------------------------------------------------------------------
// Feature templates
// ---------------------------------------------------------------------------

/**
 * Renders every file of a feature slice.
 *
 * @param names Derived names.
 * @returns Relative path → file content.
 */
export function featureFiles(names: Names): Record<string, string> {
  const { kebab: k, pascal: P, camel: c } = names;
  return {
    [`src/api/${k}/${k}.model.ts`]: `/**
 * ${P} entity. Pure data shape (MVC: models represent entities only).
 */

/** A stored ${c}. */
export interface ${P} {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
}

/** Data required to create a {@link ${P}}. */
export interface New${P} {
  readonly name: string;
}
`,
    [`src/api/${k}/${k}.dto.ts`]: `/**
 * ${P} DTO validation.
 */

import type { New${P} } from "@/api/${k}/${k}.model.ts";
import { ValidationException } from "@/shared/exceptions/app_exception.ts";

/**
 * Validates a create payload.
 *
 * @param body Raw request body.
 * @returns Validated payload.
 * @throws ValidationException with per-field details.
 */
export function parseCreate${P}Dto(body: Record<string, unknown>): New${P} {
  const fields: Record<string, string> = {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 120) {
    fields.name = "name must be a string of 2-120 characters";
  }
  if (Object.keys(fields).length > 0) {
    throw new ValidationException("Invalid ${c} payload", { fields });
  }
  return { name };
}
`,
    [`src/api/${k}/${k}.repository.ts`]: `/**
 * ${P} repositories — interface + in-memory driver.
 */

import type { New${P}, ${P} } from "@/api/${k}/${k}.model.ts";

/** Persistence contract for ${c} records. */
export interface ${P}Repository {
  findAll(): Promise<${P}[]>;
  findById(id: string): Promise<${P} | null>;
  create(data: New${P}): Promise<${P}>;
}

/** Default in-memory driver (development). */
export class InMemory${P}Repository implements ${P}Repository {
  private readonly items = new Map<string, ${P}>();

  /** @returns Every record. */
  findAll(): Promise<${P}[]> {
    return Promise.resolve([...this.items.values()]);
  }

  /** @returns The record, or null. */
  findById(id: string): Promise<${P} | null> {
    return Promise.resolve(this.items.get(id) ?? null);
  }

  /** Creates a record. */
  create(data: New${P}): Promise<${P}> {
    const record: ${P} = {
      id: crypto.randomUUID(),
      name: data.name,
      createdAt: new Date().toISOString(),
    };
    this.items.set(record.id, record);
    return Promise.resolve(record);
  }
}
`,
    [`src/api/${k}/${k}.repository.kv.ts`]: `/**
 * ${P} repository — Deno KV driver.
 */

import type { New${P}, ${P} } from "@/api/${k}/${k}.model.ts";
import type { ${P}Repository } from "@/api/${k}/${k}.repository.ts";

/** Durable driver over Deno KV (STORAGE_DRIVER=kv). */
export class Kv${P}Repository implements ${P}Repository {
  constructor(private readonly kv: Deno.Kv) {}

  /** @returns Every record. */
  async findAll(): Promise<${P}[]> {
    const items: ${P}[] = [];
    for await (const entry of this.kv.list<${P}>({ prefix: ["${k}"] })) {
      items.push(entry.value);
    }
    return items;
  }

  /** @returns The record, or null. */
  async findById(id: string): Promise<${P} | null> {
    const entry = await this.kv.get<${P}>(["${k}", id]);
    return entry.value;
  }

  /** Creates a record. */
  async create(data: New${P}): Promise<${P}> {
    const record: ${P} = {
      id: crypto.randomUUID(),
      name: data.name,
      createdAt: new Date().toISOString(),
    };
    await this.kv.set(["${k}", record.id], record);
    return record;
  }
}
`,
    [`src/api/${k}/${k}.service.ts`]: `/**
 * ${P} business rules.
 */

import type { New${P}, ${P} } from "@/api/${k}/${k}.model.ts";
import type { ${P}Repository } from "@/api/${k}/${k}.repository.ts";
import { NotFoundException } from "@/shared/exceptions/app_exception.ts";

/** Application service for ${c} records. */
export class ${P}Service {
  constructor(private readonly repository: ${P}Repository) {}

  /** @returns Every record. */
  list(): Promise<${P}[]> {
    return this.repository.findAll();
  }

  /**
   * @returns The record.
   * @throws NotFoundException for unknown ids.
   */
  async getById(id: string): Promise<${P}> {
    const record = await this.repository.findById(id);
    if (record === null) {
      throw new NotFoundException("${P} not found");
    }
    return record;
  }

  /** Creates a record. */
  create(data: New${P}): Promise<${P}> {
    return this.repository.create(data);
  }
}
`,
    [`src/api/${k}/${k}.controller.ts`]: `/**
 * ${P} HTTP controller.
 */

import type { Context } from "hono";
import { parseCreate${P}Dto } from "@/api/${k}/${k}.dto.ts";
import type { ${P}Service } from "@/api/${k}/${k}.service.ts";
import { ok } from "@/shared/http.ts";

/** Maps HTTP requests to the service. */
export class ${P}Controller {
  constructor(private readonly service: ${P}Service) {}

  /** GET / — lists records. */
  index = async (c: Context): Promise<Response> => {
    return c.json(ok(await this.service.list()));
  };

  /** GET /:id — one record. */
  show = async (c: Context): Promise<Response> => {
    return c.json(ok(await this.service.getById(c.req.param("id") ?? "")));
  };

  /** POST / — creates a record. */
  store = async (c: Context): Promise<Response> => {
    const body = await c.req.json<Record<string, unknown>>();
    const record = await this.service.create(parseCreate${P}Dto(body));
    return c.json(ok(record), 201);
  };
}
`,
    [`src/api/${k}/${k}.routes.ts`]: `/**
 * ${P} routes — registration + colocated OpenAPI description.
 */

import type { Hono } from "hono";
import { Kv${P}Repository } from "@/api/${k}/${k}.repository.kv.ts";
import { InMemory${P}Repository } from "@/api/${k}/${k}.repository.ts";
import { ${P}Controller } from "@/api/${k}/${k}.controller.ts";
import { ${P}Service } from "@/api/${k}/${k}.service.ts";
import { env } from "@/config/env.ts";
import {
  errorResponse,
  jsonBody,
  okResponse,
  pathParam,
  registerOpenApiPaths,
  type SchemaObject,
} from "@/shared/openapi.ts";
import { requireKv } from "@/shared/storage.ts";

/** Shared service instance. */
export const ${c}Service = new ${P}Service(
  env.STORAGE_DRIVER === "kv" ? new Kv${P}Repository(requireKv()) : new InMemory${P}Repository(),
);

/**
 * Registers /${k} endpoints.
 *
 * @param app API router.
 */
export function register${P}Routes(app: Hono): void {
  const controller = new ${P}Controller(${c}Service);
  app.get("/${k}", controller.index);
  app.post("/${k}", controller.store);
  app.get("/${k}/:id", controller.show);
}

const ${c}Schema: SchemaObject = {
  type: "object",
  properties: {
    id: { type: "string", format: "uuid" },
    name: { type: "string" },
    createdAt: { type: "string", format: "date-time" },
  },
  required: ["id", "name", "createdAt"],
};

registerOpenApiPaths({
  "/api/${k}": {
    get: {
      operationId: "list${P}",
      summary: "List ${k}",
      tags: ["${P}"],
      responses: { "200": okResponse("Every record", { type: "array", items: ${c}Schema }) },
    },
    post: {
      operationId: "create${P}",
      summary: "Create ${c}",
      tags: ["${P}"],
      requestBody: jsonBody({
        type: "object",
        properties: { name: { type: "string", minLength: 2, maxLength: 120 } },
        required: ["name"],
        example: { name: "First ${c}" },
      }),
      responses: {
        "201": okResponse("Created", ${c}Schema),
        "400": errorResponse("Validation error"),
      },
    },
  },
  "/api/${k}/{id}": {
    get: {
      operationId: "get${P}",
      summary: "Get ${c}",
      tags: ["${P}"],
      parameters: [pathParam("id", "${P} id", { type: "string", format: "uuid" })],
      responses: {
        "200": okResponse("The record", ${c}Schema),
        "404": errorResponse("Unknown ${c}"),
      },
    },
  },
});
`,
    [`test/integration/${k}_test.ts`]: `/**
 * Integration tests — ${k} feature slice.
 */

import { assertEquals } from "@std/assert";
import { app } from "@/app.ts";

Deno.test("${k}: create, list and get round trip", async () => {
  const created = await app.request("http://localhost/api/${k}", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "First ${c}" }),
  });
  assertEquals(created.status, 201);
  const record = (await created.json()).data;

  const list = await app.request("http://localhost/api/${k}");
  assertEquals(
    (await list.json()).data.some((item: { id: string }) => item.id === record.id),
    true,
  );

  const single = await app.request(\`http://localhost/api/${k}/\${record.id}\`);
  assertEquals((await single.json()).data.name, "First ${c}");
});
`,
  };
}

/**
 * Inserts the wiring lines into src/api/main.ts source.
 *
 * @param source Current main.ts content.
 * @param names Derived names.
 * @returns Updated source, or null when the anchor is missing.
 */
export function insertWiring(source: string, names: Names): string | null {
  if (!source.includes(ANCHOR)) return null;
  const importLine =
    `import { register${names.pascal}Routes } from "@/api/${names.kebab}/${names.kebab}.routes.ts";`;
  const lines = source.split("\n");
  let lastImport = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]?.startsWith("import ")) lastImport = i;
  }
  lines.splice(lastImport + 1, 0, importLine);
  const updated = lines.join("\n");
  const anchorIndex = updated.indexOf(ANCHOR);
  const lineStart = updated.lastIndexOf("\n", anchorIndex) + 1;
  return updated.slice(0, lineStart) +
    `register${names.pascal}Routes(api);\n` +
    updated.slice(lineStart);
}

/**
 * Removes a feature's wiring — the exact inverse of {@link insertWiring}:
 * applying both to a source returns it unchanged (no blank-line scar).
 *
 * @param source Current main.ts content.
 * @param names Derived names.
 * @returns Updated source (unchanged when the lines are absent).
 */
export function removeWiring(source: string, names: Names): string {
  const importLine =
    `import { register${names.pascal}Routes } from "@/api/${names.kebab}/${names.kebab}.routes.ts";`;
  const callLine = `register${names.pascal}Routes(api);`;
  return source
    .split("\n")
    .filter((line) => line !== importLine && line !== callLine)
    .join("\n");
}

/** Slices that ship with the framework — never removable by the CLI. */
export const BUILTIN_FEATURES = [
  "health",
  "auth",
  "users",
  "products",
  "contact",
  "payments",
] as const;

/** Wiring instructions for the anchor-missing fallback. */
export function wiringInstructions(names: Names): string {
  return [
    `Add these two lines to src/api/main.ts yourself:`,
    `  import { register${names.pascal}Routes } from "@/api/${names.kebab}/${names.kebab}.routes.ts";`,
    `  register${names.pascal}Routes(api);`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Page template
// ---------------------------------------------------------------------------

/**
 * Renders a page file for a route like `docs/faq` or `items/[id]`.
 *
 * @param route Route path (no leading slash).
 * @returns File path + content.
 */
export function pageFile(route: string): { path: string; content: string } {
  const clean = route.replace(/^\/+|\/+$/g, "");
  if (clean === "" || clean.includes("..") || /[^a-z0-9\-/\[\]]/.test(clean)) {
    throw new Error(`Invalid route "${route}": use segments like docs/faq or items/[id]`);
  }
  const title = (clean.split("/").pop() ?? "Page").replace(/[\[\]]/g, "").replace(/-/g, " ");
  const pretty = title.charAt(0).toUpperCase() + title.slice(1);
  const fn = deriveNames(
    clean.replace(/[\[\]]/g, "").split("/").pop()?.replace(/[^a-z0-9-]/g, "") || "page",
  ).camel;
  return {
    path: `src/frontend/pages/${clean}.ts`,
    content: `/**
 * ${pretty} page — \`/${clean}\`.
 */

import type { Context } from "hono";

/** Page configuration. */
export const config = {
  layout: "default",
  meta: {
    title: "${pretty}",
    description: "${pretty} page.",
  },
} as const;

/**
 * Renders the ${title} page body.
 *
 * @param _c Request context.
 * @returns Page HTML.
 */
export default function ${fn}Page(_c: Context): string {
  return \`
    <h1>${pretty}</h1>
    <p>Generated by denox — edit src/frontend/pages/${clean}.ts.</p>
  \`;
}
`,
  };
}

// ---------------------------------------------------------------------------
// Shell (I/O)
// ---------------------------------------------------------------------------

/** Writes files, refusing to overwrite; logs each path. */
async function writeFiles(files: Record<string, string>): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    try {
      await Deno.stat(path);
      throw new Error(`Refusing to overwrite existing file: ${path}`);
    } catch (error) {
      if (!(error instanceof Deno.errors.NotFound)) throw error;
    }
    const dir = path.split("/").slice(0, -1).join("/");
    if (dir !== "") await Deno.mkdir(dir, { recursive: true });
    await Deno.writeTextFile(path, content);
    console.log(`  created ${path}`);
  }
}

/** `denox new <name>` implementation. */
/** The core manifest shape: paths the framework owns. */
export interface CoreManifest {
  version: string;
  core: readonly string[];
}

/**
 * Parses and validates a `.denox-core.json` payload.
 *
 * @param raw File contents.
 * @returns The manifest.
 * @throws When the shape is invalid.
 */
export function parseCoreManifest(raw: string): CoreManifest {
  const data = JSON.parse(raw) as CoreManifest;
  if (typeof data.version !== "string" || !Array.isArray(data.core)) {
    throw new Error(".denox-core.json is malformed (need { version, core[] })");
  }
  return { version: data.version, core: data.core };
}

/**
 * Decides whether a repo-relative path is framework-owned (core), given a
 * manifest. A manifest entry ending in "/" matches a whole subtree.
 *
 * @param path Repo-relative path (forward slashes).
 * @param manifest The core manifest.
 * @returns Whether the path is core (safe to overwrite on upgrade).
 */
export function isCorePath(path: string, manifest: CoreManifest): boolean {
  const norm = path.replace(/\\/g, "/");
  return manifest.core.some((entry) =>
    entry.endsWith("/") ? norm.startsWith(entry) : norm === entry
  );
}

/** One planned upgrade action. */
export interface UpgradeChange {
  path: string;
  kind: "update" | "add";
}

/**
 * Compares template vs project for the manifest's core paths and returns
 * the files that differ (to overwrite) or are missing (to add). User files
 * — anything outside the manifest — are never inspected.
 *
 * @param entries [path, templateContent, projectContent|null] triples for
 *                every core file discovered in the template.
 * @returns The changes to apply, sorted by path.
 */
export function planUpgrade(
  entries: readonly [string, string, string | null][],
): UpgradeChange[] {
  const changes: UpgradeChange[] = [];
  for (const [path, template, project] of entries) {
    if (project === null) changes.push({ path, kind: "add" });
    else if (template !== project) changes.push({ path, kind: "update" });
  }
  changes.sort((a, b) => a.path.localeCompare(b.path));
  return changes;
}

async function commandNew(name: string, flags: Record<string, string>): Promise<number> {
  try {
    deriveNames(name); // validates
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
  const template = flags.template ?? TEMPLATE_REPO;
  console.log(`Creating ${name} from ${template} ...`);
  const clone = await new Deno.Command("git", {
    args: ["clone", "--depth", "1", template, name],
  }).output();
  if (!clone.success) {
    console.error("git clone failed — is git installed and the template URL reachable?");
    return 1;
  }
  await Deno.remove(`${name}/.git`, { recursive: true });
  await new Deno.Command("git", { args: ["init"], cwd: name }).output();
  await Deno.writeTextFile(`${name}/VERSION`, "0.1.0\n");
  await Deno.writeTextFile(
    `${name}/CHANGELOG.md`,
    "# Changelog\n\n## [Unreleased]\n\n### Added\n\n- Project scaffolded with `denox new`.\n",
  );
  const configPath = `${name}/denox.config.ts`;
  let config = await Deno.readTextFile(configPath);
  const pretty = name.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
  config = config.replace(/name: ".*?"/, `name: "${pretty}"`);
  config = config.replace(/shortName: ".*?"/, `shortName: "${pretty}"`);
  if (flags.url !== undefined) {
    config = config.replace(/url: ".*?"/, `url: "${flags.url}"`);
  }
  await Deno.writeTextFile(configPath, config);
  const readme = `# ${pretty}\n\nBuilt with [DenoX](${TEMPLATE_REPO}).\n`;
  await Deno.writeTextFile(`${name}/README.md`, readme);

  // Seed .env from the example so `deno task dev` boots with no extra step.
  // Payments default to "none", so no third-party keys are needed to start.
  try {
    const example = await Deno.readTextFile(`${name}/.env.example`);
    await Deno.writeTextFile(`${name}/.env`, example);
  } catch { /* no example shipped — the dev task tolerates a missing .env */ }

  console.log(`\nDone! Next steps:\n`);
  console.log(`  cd ${name}`);
  console.log(`  deno task dev`);
  console.log(`\nFirst signup becomes admin. Happy shipping!`);
  return 0;
}

/** `denox generate feature <name>` implementation. */
async function commandGenerateFeature(name: string): Promise<number> {
  let names: Names;
  try {
    names = deriveNames(name);
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
  try {
    await Deno.stat(`src/api/${names.kebab}`);
    console.error(`Feature "${names.kebab}" already exists (src/api/${names.kebab})`);
    return 1;
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error;
  }
  await writeFiles(featureFiles(names));
  const mainPath = "src/api/main.ts";
  const source = await Deno.readTextFile(mainPath);
  const updated = insertWiring(source, names);
  if (updated === null) {
    console.warn(`\nAnchor "${ANCHOR}" not found in ${mainPath}.`);
    console.warn(wiringInstructions(names));
  } else {
    await Deno.writeTextFile(mainPath, updated);
    console.log(`  wired ${mainPath}`);
  }
  console.log(`\nFeature ready: deno task test`);
  return 0;
}

/** `denox remove feature <name>` implementation. */
async function commandRemoveFeature(
  name: string,
  flags: Record<string, string>,
): Promise<number> {
  let names: Names;
  try {
    names = deriveNames(name);
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
  if ((BUILTIN_FEATURES as readonly string[]).includes(names.kebab)) {
    console.error(
      `"${names.kebab}" ships with the framework — remove it by hand if you really mean to.`,
    );
    return 1;
  }
  const folder = `src/api/${names.kebab}`;
  try {
    await Deno.stat(folder);
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) {
      console.error(`Feature "${names.kebab}" not found (${folder})`);
      return 1;
    }
    throw error;
  }
  const testPath = `test/integration/${names.kebab}_test.ts`;
  const dryRun = flags["dry-run"] === "true";

  if (dryRun) {
    console.log(`Would remove:\n  ${folder}/\n  ${testPath}`);
    console.log(`Would unwire from src/api/main.ts:`);
    console.log(
      `  import { register${names.pascal}Routes } from "@/api/${names.kebab}/${names.kebab}.routes.ts";`,
    );
    console.log(`  register${names.pascal}Routes(api);`);
    return 0;
  }

  // Unwire FIRST: an interrupted run must never leave the router pointing
  // at missing modules (the failure mode this command exists to prevent).
  const mainPath = "src/api/main.ts";
  const source = await Deno.readTextFile(mainPath);
  const unwired = removeWiring(source, names);
  if (unwired !== source) {
    await Deno.writeTextFile(mainPath, unwired);
    console.log(`  unwired ${mainPath}`);
  }
  await Deno.remove(folder, { recursive: true });
  console.log(`  removed ${folder}/`);
  try {
    await Deno.remove(testPath);
    console.log(`  removed ${testPath}`);
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error;
  }
  console.log(
    `\nFeature removed. Run:\n  deno task insomnia   # drop the endpoints from the collection\n  deno task test`,
  );
  return 0;
}

/**
 * Walks a directory tree yielding repo-relative file paths (forward
 * slashes), skipping .git.
 */
async function* walkFiles(root: string, base = ""): AsyncGenerator<string> {
  for await (const entry of Deno.readDir(`${root}/${base}` || root)) {
    if (entry.name === ".git") continue;
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory) {
      yield* walkFiles(root, rel);
    } else if (entry.isFile) {
      yield rel;
    }
  }
}

/** @returns Whether the git working tree at cwd is clean. */
async function gitClean(cwd: string): Promise<boolean> {
  const result = await new Deno.Command("git", {
    args: ["status", "--porcelain"],
    cwd,
  }).output();
  if (!result.success) return true; // not a git repo — nothing to guard
  return new TextDecoder().decode(result.stdout).trim() === "";
}

/** Options controlling how an upgrade is applied. */
export interface ApplyUpgradeOptions {
  dryRun?: boolean;
  /** Called per change; return false to skip it (used by --interactive). */
  confirm?: (change: UpgradeChange) => boolean;
}

/** Result of applying an upgrade. */
export interface ApplyUpgradeResult {
  changes: UpgradeChange[];
  updated: number;
  skipped: number;
}

/**
 * Applies core changes from a template dir onto a project dir, touching
 * only manifest paths. User files are never read for overwrite. Pure of
 * network/git — the command layer handles cloning.
 *
 * @param templateDir Root of the fetched template.
 * @param projectDir Root of the project to upgrade.
 * @param manifest The template's core manifest.
 * @param options Dry-run / confirm hooks.
 * @returns The plan and counts.
 */
export async function applyUpgrade(
  templateDir: string,
  projectDir: string,
  manifest: CoreManifest,
  options: ApplyUpgradeOptions = {},
): Promise<ApplyUpgradeResult> {
  const entries: [string, string, string | null][] = [];
  for await (const rel of walkFiles(templateDir)) {
    if (!isCorePath(rel, manifest)) continue;
    const templateContent = await Deno.readTextFile(`${templateDir}/${rel}`);
    let projectContent: string | null = null;
    try {
      projectContent = await Deno.readTextFile(`${projectDir}/${rel}`);
    } catch { /* missing → add */ }
    entries.push([rel, templateContent, projectContent]);
  }
  const changes = planUpgrade(entries);
  let updated = 0;
  let skipped = 0;
  for (const change of changes) {
    if (options.dryRun) continue;
    if (options.confirm && !options.confirm(change)) {
      skipped += 1;
      continue;
    }
    const content = entries.find((e) => e[0] === change.path)![1];
    const dest = `${projectDir}/${change.path}`;
    await Deno.mkdir(dest.replace(/\/[^/]+$/, ""), { recursive: true });
    await Deno.writeTextFile(dest, content);
    updated += 1;
  }
  return { changes, updated, skipped };
}

/** `denox upgrade` implementation. */
async function commandUpgrade(flags: Record<string, string>): Promise<number> {
  const cwd = ".";
  const projectManifestPath = `${cwd}/.denox-core.json`;
  try {
    await Deno.stat(projectManifestPath);
  } catch {
    console.error(
      "No .denox-core.json here — run this from a DenoX project root " +
        "(projects created before this feature can add the manifest by hand).",
    );
    return 1;
  }

  const force = flags.force === "true";
  const dryRun = flags["dry-run"] === "true";
  const interactive = flags.interactive === "true";

  // Primary guard: never overwrite on top of uncommitted work.
  if (!dryRun && !force && !(await gitClean(cwd))) {
    console.error(
      "Working tree has uncommitted changes. Commit or stash first, or pass " +
        "--force (every change stays reviewable in `git diff` before you commit).",
    );
    return 1;
  }

  // Fetch the template at the target ref into a temp dir.
  const ref = flags.ref;
  const template = flags.url ?? TEMPLATE_REPO;
  const tmp = await Deno.makeTempDir({ prefix: "denox-upgrade-" });
  try {
    const cloneArgs = ref !== undefined
      ? ["clone", "--depth", "1", "--branch", ref, template, tmp]
      : ["clone", "--depth", "1", template, tmp];
    const clone = await new Deno.Command("git", { args: cloneArgs }).output();
    if (!clone.success) {
      console.error("git clone of the template failed — is the ref reachable?");
      return 1;
    }

    // The template's manifest is the source of truth for what core is.
    const manifest = parseCoreManifest(await Deno.readTextFile(`${tmp}/.denox-core.json`));

    const result = await applyUpgrade(tmp, cwd, manifest, {
      dryRun,
      confirm: interactive
        ? (change) => (prompt(`  ${change.kind} ${change.path}? (y/N)`) ?? "").toLowerCase() === "y"
        : undefined,
    });
    if (result.changes.length === 0) {
      console.log(`Already up to date with ${manifest.version}.`);
      return 0;
    }
    for (const change of result.changes) {
      if (dryRun) console.log(`  would ${change.kind} ${change.path}`);
    }
    const { updated, skipped } = result;
    const changes = result.changes;
    if (!dryRun) {
      for (const change of changes) {
        console.log(`  ${change.kind === "add" ? "added" : "updated"} ${change.path}`);
      }
      // Record the new core version in the project manifest.
      const projectManifest = parseCoreManifest(await Deno.readTextFile(projectManifestPath));
      await Deno.writeTextFile(
        projectManifestPath,
        JSON.stringify({ ...projectManifest, version: manifest.version }, null, 2) + "\n",
      );
      console.log(
        `\n${updated} updated, ${
          changes.length - updated - skipped
        } unchanged, ${skipped} skipped.`,
      );
      console.log("Review with `git diff` before committing.");
    }
    return 0;
  } finally {
    await Deno.remove(tmp, { recursive: true }).catch(() => {});
  }
}

/** `denox generate page <route>` implementation. */
async function commandGeneratePage(route: string): Promise<number> {
  let file: { path: string; content: string };
  try {
    file = pageFile(route);
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
  await writeFiles({ [file.path]: file.content });
  const routes = await new Deno.Command("deno", { args: ["task", "routes"] }).output();
  console.log(new TextDecoder().decode(routes.stdout).trim());
  return routes.success ? 0 : 1;
}

/** Help text. */
export const HELP = `denox — the DenoX command line

USAGE
  denox new <name> [--url=<production-url>] [--template=<git-url>]
  denox generate feature <name>     (alias: g feature)
  denox generate page <route>       (alias: g page)
  denox remove feature <name>       (alias: rm feature) [--dry-run]
  denox upgrade                     [--interactive] [--dry-run] [--ref=<tag>]
  denox dev                         run deno task dev
  denox test [args...]              run deno task test (args passed through)
  denox migrate | migrate:status    run the migration tasks
  denox version
  denox help

EXAMPLES
  denox new my-shop --url=https://my-shop.deno.net
  denox g feature reviews
  denox g page docs/faq
  denox rm feature reviews --dry-run
  denox upgrade --dry-run
  denox dev
  denox test --filter payments
`;

/** Entry point. */
/** Task shortcuts the CLI exposes (curated — not every deno task). */
export const TASK_SHORTCUTS = ["dev", "test", "migrate", "migrate:status"] as const;

/**
 * @param name A candidate command.
 * @returns Whether it is a known task shortcut.
 */
export function isTaskShortcut(name: string): boolean {
  return (TASK_SHORTCUTS as readonly string[]).includes(name);
}

/**
 * Checks a task exists in a deno.json payload.
 *
 * @param denoJson Parsed deno.json (or its raw text).
 * @param task Task name.
 * @returns Whether the task is defined.
 */
export function taskExists(
  denoJson: string | { tasks?: Record<string, unknown> },
  task: string,
): boolean {
  const config = typeof denoJson === "string"
    ? JSON.parse(denoJson) as { tasks?: Record<string, unknown> }
    : denoJson;
  return config.tasks !== undefined && Object.prototype.hasOwnProperty.call(config.tasks, task);
}

/**
 * Runs a task shortcut: verifies we're in a project and the task exists,
 * then shells out to `deno task <name> [args...]`, inheriting stdio and
 * returning the child's exit code.
 *
 * @param task The task name (a known shortcut).
 * @param passthrough Trailing argv forwarded verbatim to `deno task`.
 * @returns The process exit code.
 */
async function commandTask(task: string, passthrough: readonly string[]): Promise<number> {
  let denoJson: string;
  try {
    denoJson = await Deno.readTextFile("deno.json");
  } catch {
    console.error(`"denox ${task}" must run from a DenoX project root (no deno.json here).`);
    return 1;
  }
  if (!taskExists(denoJson, task)) {
    console.error(`Task "${task}" is not defined in this project's deno.json.`);
    return 1;
  }
  const result = await new Deno.Command("deno", {
    args: ["task", task, ...passthrough],
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  }).output();
  return result.code;
}

export async function main(argv: readonly string[]): Promise<number> {
  const cli = parseCli(argv);
  const command = cli.command === "g" ? "generate" : cli.command === "rm" ? "remove" : cli.command;

  // Task shortcuts forward everything after the command name verbatim to
  // `deno task`, so flags like `--filter` reach the task unparsed.
  if (isTaskShortcut(command)) {
    return await commandTask(command, argv.slice(1));
  }

  switch (command) {
    case "new": {
      if (cli.args[0] === undefined) {
        console.error("Usage: denox new <name>");
        return 1;
      }
      return await commandNew(cli.args[0], { ...cli.flags });
    }
    case "generate": {
      const [target, name] = cli.args;
      if (target === "feature" && name !== undefined) return await commandGenerateFeature(name);
      if (target === "page" && name !== undefined) return await commandGeneratePage(name);
      console.error("Usage: denox generate feature|page <name>");
      return 1;
    }
    case "remove": {
      const [target, name] = cli.args;
      if (target === "feature" && name !== undefined) {
        return await commandRemoveFeature(name, { ...cli.flags });
      }
      console.error("Usage: denox remove feature <name> [--dry-run]");
      return 1;
    }
    case "upgrade": {
      return await commandUpgrade({ ...cli.flags });
    }
    case "version": {
      let version = CLI_VERSION;
      try {
        version = (await Deno.readTextFile("VERSION")).trim();
      } catch {
        // outside a project — CLI's own version
      }
      console.log(`denox ${version}`);
      return 0;
    }
    case "help": {
      console.log(HELP);
      return 0;
    }
    default: {
      console.error(`Unknown command "${cli.command}"\n`);
      console.log(HELP);
      return 1;
    }
  }
}

if (import.meta.main) {
  Deno.exit(await main(Deno.args));
}
