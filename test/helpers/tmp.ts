/**
 * Creates a temp directory under `test/.tmp/` (within the coverage task's
 * `--allow-write=src,test` allowlist), ensuring the parent exists first —
 * `test/.tmp/` is gitignored, so it is absent on a fresh CI checkout.
 *
 * @returns The path to a fresh temp directory.
 */
export async function makeTmpDir(): Promise<string> {
  await Deno.mkdir("test/.tmp", { recursive: true });
  return await Deno.makeTempDir({ dir: "test/.tmp" });
}
