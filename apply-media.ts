import { basename } from "node:path";
import { applyMediaToFolder } from "./src/media";

const [folder, flag, ...extra] = process.argv.slice(2);
if (!folder || folder.startsWith("--") || (flag !== undefined && flag !== "--check") || extra.length) {
  console.error("usage: npm run media:apply -- <output-folder> [--check]");
  process.exitCode = 2;
} else {
  try {
    const check = flag === "--check";
    const { summaryPath, placed, unplaced, changed } = applyMediaToFolder(folder, { check });
    const suffix = check ? " (check only, nothing written)" : changed ? "" : " (already up to date)";
    console.log(`${basename(summaryPath)}: ${placed.length} placed, ${unplaced.length} in gallery${suffix}`);
    for (const { id, heading } of placed) console.log(`  ${id} -> ${heading}`);
    for (const id of unplaced) console.log(`  ${id} -> In pictures`);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
