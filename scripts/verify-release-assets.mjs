// Full releases include the unsigned iPad app alongside the server binaries.
import { lstat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const releaseTargets = ["linux-amd64", "linux-arm64", "darwin-arm64", "windows-amd64"];
export const releaseBinaries = releaseTargets.map(target =>
  `tessera-${target}${target.startsWith("windows-") ? ".exe" : ""}`);
export const releaseApps = ["tessera-ipados.ipa"];

export async function verifyReleaseAssets(directory, { serverOnly = false } = {}) {
  const files = serverOnly ? releaseBinaries : [...releaseBinaries, ...releaseApps];
  for (const name of files) {
    let info;
    try { info = await lstat(path.join(directory, name)); }
    catch (error) {
      if (error.code === "ENOENT") throw new Error(`Missing release binary: ${name}`);
      throw error;
    }
    if (!info.isFile() || info.size === 0) throw new Error(`Invalid or empty release binary: ${name}`);
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [directory, option] = process.argv.slice(2);
  if (!directory || (option && option !== "--server-only") || process.argv.length > 4) {
    throw new Error("Usage: node scripts/verify-release-assets.mjs <artifact-directory> [--server-only]");
  }
  const files = await verifyReleaseAssets(path.resolve(directory), { serverOnly: option === "--server-only" });
  console.log(`Verified ${files.length} Tessera release files.`);
}
