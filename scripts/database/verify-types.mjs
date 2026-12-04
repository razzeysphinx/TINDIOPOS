import { fileURLToPath } from "node:url";
import { verifyGeneratedTextContract } from "../lib/certification-contract.mjs";
import { runCommand } from "../lib/run-command.mjs";

try {
  await verifyGeneratedTextContract({
    filePath: fileURLToPath(new URL("../../src/lib/database/database.types.ts", import.meta.url)),
    label: "Generated database type contract",
    generate: () => runCommand("node", ["scripts/generate-local-database-types.mjs"], {
      cwd: process.cwd(), env: process.env, capture: true,
    }),
  });
  console.log("Generated database type contract: STABLE (original file bytes restored).");
} catch (error) {
  if (error.commandResult?.stdout) process.stdout.write(error.commandResult.stdout);
  if (error.commandResult?.stderr) process.stderr.write(error.commandResult.stderr);
  console.error(error.message);
  process.exitCode = 1;
}
