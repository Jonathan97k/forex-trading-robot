import { spawnSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const testRoot = path.resolve("tests");

function collectTests(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectTests(target);
    return entry.isFile() && entry.name.endsWith(".test.ts") ? [target] : [];
  });
}

const testFiles = collectTests(testRoot).sort();
if (testFiles.length === 0) {
  console.error("No TypeScript test files found under tests/.");
  process.exit(1);
}

const tsxCli = require.resolve("tsx/cli");
const result = spawnSync(process.execPath, [tsxCli, "--test", ...testFiles], { stdio: "inherit" });
if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
