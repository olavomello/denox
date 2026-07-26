/**
 * Unit tests — CLI pure functions (names, parsing, templates, wiring).
 */

import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import {
  BUILTIN_FEATURES,
  type CoreManifest,
  deriveNames,
  featureFiles,
  insertWiring,
  isCorePath,
  isTaskShortcut,
  pageFile,
  parseCli,
  parseCoreManifest,
  planUpgrade,
  removeWiring,
  TASK_SHORTCUTS,
  taskExists,
} from "../../cli/main.ts";

Deno.test("deriveNames derives spellings and rejects bad input", () => {
  assertEquals(deriveNames("blog-posts"), {
    kebab: "blog-posts",
    pascal: "BlogPosts",
    camel: "blogPosts",
  });
  assertThrows(() => deriveNames("Reviews"), Error); // not kebab
  assertThrows(() => deriveNames("../escape"), Error); // traversal
  assertThrows(() => deriveNames("shared"), Error); // reserved
});

Deno.test("parseCli splits positionals from --flag=value", () => {
  const cli = parseCli(["new", "my-shop", "--url=https://x.dev", "--force"]);
  assertEquals(cli.command, "new");
  assertEquals(cli.args, ["my-shop"]);
  assertEquals(cli.flags.url, "https://x.dev");
  assertEquals(cli.flags.force, "true");
});

Deno.test("featureFiles renders the whole slice with no leftover placeholders", () => {
  const files = featureFiles(deriveNames("reviews"));
  const paths = Object.keys(files).sort();
  assertEquals(paths, [
    "src/api/reviews/reviews.controller.ts",
    "src/api/reviews/reviews.dto.ts",
    "src/api/reviews/reviews.model.ts",
    "src/api/reviews/reviews.repository.kv.ts",
    "src/api/reviews/reviews.repository.ts",
    "src/api/reviews/reviews.routes.ts",
    "src/api/reviews/reviews.service.ts",
    "test/integration/reviews_test.ts",
  ]);
  // No unresolved template placeholders (generated code may legitimately
  // contain runtime template literals like \`...\${record.id}\`).
  const all = Object.values(files).join("\n");
  assertEquals(/\$\{(kebab|pascal|camel|k|P|c)\}/.test(all), false);
  assertEquals(all.includes("undefined"), false);
  // The generated slice describes itself (0.8 parity test passes).
  assertStringIncludes(files["src/api/reviews/reviews.routes.ts"] ?? "", "registerOpenApiPaths");
});

Deno.test("insertWiring adds import + registration at the anchor, null without it", () => {
  const source = [
    'import { registerHealthRoutes } from "@/api/health/health.routes.ts";',
    "",
    "const api = new Hono();",
    "registerHealthRoutes(api);",
    "// denox:features",
    "",
    "export default api;",
  ].join("\n");
  const wired = insertWiring(source, deriveNames("reviews"));
  assertStringIncludes(wired ?? "", 'import { registerReviewsRoutes } from "@/api/reviews');
  assertStringIncludes(wired ?? "", "registerReviewsRoutes(api);\n// denox:features");
  assertEquals(insertWiring("no anchor here", deriveNames("reviews")), null);
});

Deno.test("pageFile builds nested and dynamic routes, rejects traversal", () => {
  const faq = pageFile("docs/faq");
  assertEquals(faq.path, "src/frontend/pages/docs/faq.ts");
  assertStringIncludes(faq.content, "<h1>Faq</h1>");
  assertEquals(pageFile("items/[id]").path, "src/frontend/pages/items/[id].ts");
  assertThrows(() => pageFile("../../etc/passwd"), Error);
});

Deno.test("removeWiring is the exact inverse of insertWiring (FR-5)", () => {
  const original = [
    'import { registerHealthRoutes } from "@/api/health/health.routes.ts";',
    "",
    "const api = new Hono();",
    "registerHealthRoutes(api);",
    "// denox:features",
    "",
    "export default api;",
  ].join("\n");
  const names = deriveNames("reviews");

  const wired = insertWiring(original, names) ?? "";
  assertStringIncludes(wired, "registerReviewsRoutes(api);");

  // Round trip: no import, no registration, no blank-line scar.
  assertEquals(removeWiring(wired, names), original);
  // Idempotent when the lines are already absent.
  assertEquals(removeWiring(original, names), original);
});

Deno.test("built-in slices are listed as unremovable", () => {
  assertEquals(BUILTIN_FEATURES.includes("payments"), true);
  assertEquals(BUILTIN_FEATURES.includes("auth"), true);
  assertEquals((BUILTIN_FEATURES as readonly string[]).includes("reviews"), false);
});

Deno.test("parseCoreManifest validates shape", () => {
  const m = parseCoreManifest('{"version":"1.0.0","core":["src/shared/"]}');
  assertEquals(m.version, "1.0.0");
  assertEquals(m.core, ["src/shared/"]);
  assertThrows(() => parseCoreManifest('{"version":"1.0.0"}'), Error);
  assertThrows(() => parseCoreManifest("not json"), Error);
});

Deno.test("isCorePath: subtree entries match trees, exact entries match files", () => {
  const manifest: CoreManifest = {
    version: "1.0.0",
    core: ["src/shared/", "src/api/auth/", "src/main.ts"],
  };
  assertEquals(isCorePath("src/shared/logger.ts", manifest), true);
  assertEquals(isCorePath("src/api/auth/auth.routes.ts", manifest), true);
  assertEquals(isCorePath("src/main.ts", manifest), true);
  // The generated slice shares src/api/ but is NOT core.
  assertEquals(isCorePath("src/api/reviews/reviews.routes.ts", manifest), false);
  assertEquals(isCorePath("src/config/site.ts", manifest), false);
  assertEquals(isCorePath("src\\shared\\logger.ts", manifest), true);
});

Deno.test("planUpgrade: differing -> update, missing -> add, identical -> skip", () => {
  const changes = planUpgrade([
    ["src/main.ts", "new", "old"],
    ["src/shared/a.ts", "same", "same"],
    ["src/shared/b.ts", "brand new", null],
  ]);
  assertEquals(changes, [
    { path: "src/main.ts", kind: "update" },
    { path: "src/shared/b.ts", kind: "add" },
  ]);
});

Deno.test("isTaskShortcut recognizes only the curated list", () => {
  assertEquals(isTaskShortcut("dev"), true);
  assertEquals(isTaskShortcut("test"), true);
  assertEquals(isTaskShortcut("migrate"), true);
  assertEquals(isTaskShortcut("migrate:status"), true);
  // Not shortcuts (deno task X is already clear for these).
  assertEquals(isTaskShortcut("fmt"), false);
  assertEquals(isTaskShortcut("new"), false);
  assertEquals(TASK_SHORTCUTS.length, 4);
});

Deno.test("taskExists reads the deno.json tasks map", () => {
  const json = '{"tasks":{"dev":"deno run x","test":"deno test"}}';
  assertEquals(taskExists(json, "dev"), true);
  assertEquals(taskExists(json, "test"), true);
  assertEquals(taskExists(json, "migrate"), false);
  assertEquals(taskExists({ tasks: { dev: "x" } }, "dev"), true);
  assertEquals(taskExists({}, "dev"), false);
});
