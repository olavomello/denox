/**
 * Integration tests — applyUpgrade against a local template fixture (no
 * network): core files are overwritten, user files are never touched.
 */

import { assertEquals } from "@std/assert";
import { applyUpgrade, type CoreManifest } from "../../cli/main.ts";

const manifest: CoreManifest = {
  version: "1.1.0",
  core: ["src/shared/", "src/api/auth/", "src/main.ts"],
};

/** Builds a template + project pair in temp dirs; returns their roots. */
async function fixture(): Promise<{ template: string; project: string }> {
  await Deno.mkdir("test/.tmp", { recursive: true });
  const template = await Deno.makeTempDir({ dir: "test/.tmp" });
  const project = await Deno.makeTempDir({ dir: "test/.tmp" });

  // Template (the new framework version).
  await Deno.mkdir(`${template}/src/shared`, { recursive: true });
  await Deno.writeTextFile(`${template}/src/shared/logger.ts`, "export const v = 2;");
  await Deno.writeTextFile(`${template}/src/main.ts`, "// main v2");
  await Deno.mkdir(`${template}/src/api/auth`, { recursive: true });
  await Deno.writeTextFile(`${template}/src/api/auth/auth.ts`, "// auth v2");
  await Deno.writeTextFile(`${template}/.denox-core.json`, JSON.stringify(manifest));

  // Project (an older scaffold with user edits).
  await Deno.mkdir(`${project}/src/shared`, { recursive: true });
  await Deno.writeTextFile(`${project}/src/shared/logger.ts`, "export const v = 1;"); // old core
  await Deno.writeTextFile(`${project}/src/main.ts`, "// main v2"); // already current
  await Deno.mkdir(`${project}/src/api/reviews`, { recursive: true });
  await Deno.writeTextFile(`${project}/src/api/reviews/reviews.ts`, "// USER CODE"); // user slice
  await Deno.mkdir(`${project}/src/config`, { recursive: true });
  await Deno.writeTextFile(`${project}/src/config/site.ts`, "// USER CONFIG"); // user file

  return { template, project };
}

async function cleanup(...dirs: string[]): Promise<void> {
  for (const dir of dirs) await Deno.remove(dir, { recursive: true }).catch(() => {});
}

Deno.test("applyUpgrade overwrites core, adds missing core, preserves user files (FR-2/FR-6)", async () => {
  const { template, project } = await fixture();
  try {
    const result = await applyUpgrade(template, project, manifest);

    // logger.ts differed → updated; auth.ts missing → added; main.ts identical → skipped.
    assertEquals(result.updated, 2);
    assertEquals(await Deno.readTextFile(`${project}/src/shared/logger.ts`), "export const v = 2;");
    assertEquals(await Deno.readTextFile(`${project}/src/api/auth/auth.ts`), "// auth v2");

    // User files are byte-identical — never touched.
    assertEquals(await Deno.readTextFile(`${project}/src/api/reviews/reviews.ts`), "// USER CODE");
    assertEquals(await Deno.readTextFile(`${project}/src/config/site.ts`), "// USER CONFIG");
  } finally {
    await cleanup(template, project);
  }
});

Deno.test("applyUpgrade --dry-run writes nothing (FR-1)", async () => {
  const { template, project } = await fixture();
  try {
    const result = await applyUpgrade(template, project, manifest, { dryRun: true });
    assertEquals(result.changes.length, 2); // planned
    assertEquals(result.updated, 0); // but nothing written
    // Old content still in place.
    assertEquals(await Deno.readTextFile(`${project}/src/shared/logger.ts`), "export const v = 1;");
  } finally {
    await cleanup(template, project);
  }
});

Deno.test("applyUpgrade confirm hook can skip a file (--interactive, FR-3)", async () => {
  const { template, project } = await fixture();
  try {
    // Decline logger, accept everything else.
    const result = await applyUpgrade(template, project, manifest, {
      confirm: (change) => !change.path.endsWith("logger.ts"),
    });
    assertEquals(result.skipped, 1);
    assertEquals(await Deno.readTextFile(`${project}/src/shared/logger.ts`), "export const v = 1;"); // kept
    assertEquals(await Deno.readTextFile(`${project}/src/api/auth/auth.ts`), "// auth v2"); // applied
  } finally {
    await cleanup(template, project);
  }
});
