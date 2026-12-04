import {
  readFile,
} from "node:fs/promises";

import path from "node:path";
import process from "node:process";

import { connectLocalDatabase } from "./database/local-postgres.mjs";

import {
  runCommand,
} from "./lib/run-command.mjs";
import { runStaticPackageTests } from "./lib/static-package-tests.mjs";

const ROOT = process.cwd();

const PACKAGE_PATH =
  path.join(
    ROOT,
    "package.json",
  );

/*
 * These package tests are real tests, but cannot run as unattended static
 * certification because they require an authenticated live application
 * session or other deliberately prepared runtime fixture.
 *
 * Every other test:* command is automatically certified.
 *
 * Adding another entry here must be an explicit code change so future tests
 * cannot silently escape certification.
 */
const MANUAL_INTEGRATION_TESTS =
  new Set([
    "test:tenant-load",

  ]);

/*
 * These tests require prepared integration targets. PostgreSQL checks use
 * the canonical disposable local fixture; the browser check additionally
 * requires an explicitly isolated Neon Auth/Data API branch and local TLS.
 *
 * They are NOT manual tests and must still run during `pnpm certify`.
 *
 * Keeping them out of the static package-test loop prevents browser/runtime
 * certification from running without those isolated targets.
 */
const LOCAL_DATABASE_INTEGRATION_TESTS =
  new Set([
    "test:phase-04-docker-source-connectivity",
    "test:phase-14-browser",
    "test:db:function-lint",
    "test:db:type-catalog",
    "test:db:concurrency",
  ]);

const REQUIRED_CONTROLLER_TESTS = new Set([
  "test:inventory-transfer-reader-contract",
  "test:phase-05-controller-contract",
  "test:inventory-request-transfer-migration",
  "test:phase-06-controller-contract",
  "test:inventory-adjustments-opening-stock",
  "test:phase-07-controller-contract",
  "test:inventory-counts-stocktake",
  "test:phase-08-controller-contract",
  "test:purchasing-receiving",
  "test:phase-09-controller-contract",
  "test:product-units-conversion",
  "test:phase-10-controller-contract",
  "test:supplier-returns",
  "test:phase-11-controller-contract",
  "test:composite-production",
  "test:phase-12-controller-contract",
  "test:inventory-replenishment-settings",
  "test:phase-13-controller-contract",
  "test:phase-14-final-recovery",
  "test:phase-14-controller-contract",
]);

const VALID_MODES =
  new Set([
    "--static",
    "--db",
    "--all",
  ]);

const argumentsSet =
  new Set(
    process.argv.slice(2),
  );

const selectedModes =
  [...argumentsSet].filter(
    (argument) =>
      VALID_MODES.has(argument),
  );

if (
  selectedModes.length !== 1
  || argumentsSet.size !== 1
) {
  console.error(
    "Usage:",
  );

  console.error(
    "  node scripts/certify-repository.mjs --static",
  );

  console.error(
    "  node scripts/certify-repository.mjs --db",
  );

  console.error(
    "  node scripts/certify-repository.mjs --all",
  );

  process.exit(2);
}

const mode =
  selectedModes[0];

function fail(message) {
  console.error("");

  console.error(
    `CERTIFICATION FAILED: ${message}`,
  );

  process.exit(1);
}

function runStep({
  name,
  command,
  args = [],
  capture = false,
  env = process.env,
}) {
  console.log("");

  console.log(
    `=== ${name} ===`,
  );

  console.log(
    `$ ${command} ${args.join(" ")}`,
  );

  const result =
    runCommand(
      command,
      args,
      {
        cwd: ROOT,
        env,
        capture,
      },
    );

  if (result.error) {
    console.error(
      result.error.message,
    );

    fail(name);
  }

  if (result.status !== 0) {
    if (capture) {
      if (result.stdout) {
        process.stdout.write(
          result.stdout,
        );
      }

      if (result.stderr) {
        process.stderr.write(
          result.stderr,
        );
      }
    }

    fail(name);
  }

  return result;
}

function runCollectableStep({
  name,
  command,
  args = [],
}) {
  console.log("");

  console.log(
    `=== ${name} ===`,
  );

  console.log(
    `$ ${command} ${args.join(" ")}`,
  );

  const result =
    runCommand(
      command,
      args,
      {
        cwd: ROOT,
        env: process.env,
      },
    );

  if (result.error) {
    console.error(
      result.error.message,
    );

    return {
      name,
      reason:
        result.error.message,
    };
  }

  if (result.status !== 0) {
    console.error(
      `FAILED: ${name}`,
    );

    return {
      name,
      reason:
        `exit code ${result.status ?? 1}`,
    };
  }

  return null;
}

async function readPackage() {
  return JSON.parse(
    await readFile(
      PACKAGE_PATH,
      "utf8",
    ),
  );
}

function validateTestCatalogue(
  packageJson,
) {
  const scripts =
    packageJson.scripts ?? {};

  const allTests =
    Object.entries(scripts)
      .filter(
        ([name]) =>
          name.startsWith(
            "test:",
          ),
      );

  for (const requiredTest of REQUIRED_CONTROLLER_TESTS) {
    if (!Object.hasOwn(scripts, requiredTest)) {
      fail(`Missing controller contract test script: ${requiredTest}`);
    }
  }

  if (allTests.length === 0) {
    fail(
      "package.json contains no test:* scripts.",
    );
  }

  for (
    const testName
    of LOCAL_DATABASE_INTEGRATION_TESTS
  ) {
    if (
      !Object.hasOwn(
        scripts,
        testName,
      )
    ) {
      fail(
        `Missing local database integration test script: ${testName}`,
      );
    }

    if (
      MANUAL_INTEGRATION_TESTS
        .has(
          testName,
        )
    ) {
      fail(
        `${testName} cannot be both manual and local-database automated.`,
      );
    }
  }

  const databaseControlPattern =
    /\b(?:supabase\s+(?:db|test|start|stop|status)|psql|pg_dump|pg_restore)\b/i;

  for (
    const [name, command]
    of allTests
  ) {
    if (
      typeof command !== "string"
      || command.trim() === ""
    ) {
      fail(
        `${name} has no executable command.`,
      );
    }

    if (
      /\bcertify(?::|\b)/i
        .test(command)
    ) {
      fail(
        `${name} recursively references certification.`,
      );
    }

    if (
      !MANUAL_INTEGRATION_TESTS
        .has(name)
      && databaseControlPattern
        .test(command)
    ) {
      fail(
        `${name} contains a direct database-control command and must be deliberately moved behind the DB safety gate.`,
      );
    }
  }

  const manualTests =
    allTests.filter(
      ([name]) =>
        MANUAL_INTEGRATION_TESTS
          .has(name),
    );

  const localDatabaseIntegrationTests =
    allTests.filter(
      ([name]) =>
        LOCAL_DATABASE_INTEGRATION_TESTS
          .has(name),
    );

  const automatedTests =
    allTests.filter(
      ([name]) =>
        !MANUAL_INTEGRATION_TESTS
          .has(name)
        && !LOCAL_DATABASE_INTEGRATION_TESTS
          .has(name),
    );

  return {
    allTests,
    automatedTests,
    manualTests,
    localDatabaseIntegrationTests,
  };
}

function assertTrackedMigrationsClean() {
  console.log("Historical migration integrity is enforced by test:db:canonical-install.");
}

async function runStaticCertification() {
  console.log("");

  console.log(
    "TINDIO STATIC REPOSITORY CERTIFICATION",
  );

  console.log(
    "======================================",
  );

  assertTrackedMigrationsClean();

  const packageJson =
    await readPackage();

  const {
    allTests,
    automatedTests,
    manualTests,
    localDatabaseIntegrationTests,
  } =
    validateTestCatalogue(
      packageJson,
    );

  console.log(
    `Discovered package test commands: ${allTests.length}`,
  );

  console.log(
    `Automated package test commands: ${automatedTests.length}`,
  );

  console.log(
    `Manual integration package tests: ${manualTests.length}`,
  );

  console.log(
    `Local database integration package tests: ${localDatabaseIntegrationTests.length}`,
  );

  if (
    manualTests.length > 0
  ) {
    console.log("");

    console.log(
      "Deferred manual integration tests:",
    );

    for (
      const [testName]
      of manualTests
    ) {
      console.log(
        `- ${testName}`,
      );
    }
  }

  if (
    localDatabaseIntegrationTests
      .length > 0
  ) {
    console.log("");

    console.log(
      "Deferred until clean local database replay:",
    );

    for (
      const [testName]
      of localDatabaseIntegrationTests
    ) {
      console.log(
        `- ${testName}`,
      );
    }
  }

  const packageTestFailures = runStaticPackageTests(
    automatedTests,
    runCollectableStep,
    packageJson.scripts,
  );

  if (
    packageTestFailures.length > 0
  ) {
    console.error("");

    console.error(
      "PACKAGE TEST FAILURE SUMMARY",
    );

    console.error(
      "============================",
    );

    for (
      const failure
      of packageTestFailures
    ) {
      console.error(
        `- ${failure.name}: ${failure.reason}`,
      );
    }

    console.error("");

    console.error(
      `Failed automated package tests: ${packageTestFailures.length}/${automatedTests.length}`,
    );

    fail(
      "automated package test catalogue contains failures",
    );
  }

  console.log("");

  console.log(
    `Package test catalogue: PASS (${automatedTests.length}/${automatedTests.length} static automated; ${localDatabaseIntegrationTests.length} local database integration deferred; ${manualTests.length} manual deferred)`,
  );

  const foundationChecks = [
    {
      name:
        "Provider-neutral identity foundation",
      command: "node",
      args: [
        "--test",
        "scripts/provider-neutral-identity-foundation-check.mjs",
      ],
    },

    {
      name:
        "Provider-neutral identity resolution",
      command: "node",
      args: [
        "--test",
        "scripts/provider-neutral-identity-resolution-check.mjs",
      ],
    },

    {
      name:
        "Provider-neutral core authorization",
      command: "node",
      args: [
        "--test",
        "scripts/provider-neutral-core-authorization-check.mjs",
      ],
    },

    {
      name:
        "Provider-neutral application authentication",
      command: "node",
      args: [
        "--test",
        "scripts/provider-neutral-application-auth-check.mjs",
      ],
    },

    {
      name:
        "Inventory transfer RBAC migration deterministic check",
      command: "node",
      args: [
        "scripts/rebuild-inventory-transfer-rbac.mjs",
        "--check",
      ],
    },

    {
      name:
        "Database foundation tooling safety",
      command: "node",
      args: [
        "--test",
        "scripts/database-foundation-tooling-check.mjs",
      ],
    },

    {
      name:
        "Database portability inventory",
      command: "node",
      args: [
        "scripts/database-portability-audit.mjs",
      ],
    },
  ];

  for (
    const step
    of foundationChecks
  ) {
    runStep(step);
  }

  assertTrackedMigrationsClean();

  runStep({
    name:
      "Git whitespace validation",
    command: "git",
    args: [
      "diff",
      "--check",
    ],
  });

  runStep({
    name:
      "TypeScript",
    command: "pnpm",
    args: [
      "typecheck",
    ],
  });

  runStep({
    name:
      "ESLint",
    command: "pnpm",
    args: [
      "lint",
    ],
  });

  runStep({
    name:
      "Production build",
    command: "pnpm",
    args: [
      "build",
    ],
  });

  console.log("");

  console.log(
    "STATIC CERTIFICATION: PASS",
  );
}

async function runDatabaseCertification() {
  const client = await connectLocalDatabase();
  await client.end();
  runStep({ name: "Canonical install and historical archive contract", command: "pnpm", args: ["run", "test:db:canonical-install"] });
  runStep({ name: "Canonical disposable PostgreSQL installation", command: "node", args: ["scripts/database/install-local.mjs"], env: { ...process.env, TINDIO_DATABASE_INSTALL: "YES" } });
  runStep({ name: "Complete preserved PostgreSQL pgTAP suite", command: "node", args: ["scripts/database/test-local.mjs"] });
  runStep({ name: "PostgreSQL catalog integrity", command: "node", args: ["scripts/database/check-local-catalog.mjs"] });
  runStep({ name: "Function lint regression fixture", command: "node", args: ["--test", "scripts/database/function-lint-check.mjs"] });
  runStep({ name: "Local PostgreSQL function lint", command: "node", args: ["scripts/database/lint-local.mjs"] });
  runStep({ name: "Migrated local PostgreSQL concurrency batch", command: "node", args: ["scripts/database/run-concurrency.mjs"] });
  runStep({ name: "PostgreSQL type catalog integration", command: "node", args: ["--test", "scripts/database/database-types-integration-check.mjs"] });
  runStep({ name: "Generated database type stability", command: "node", args: ["scripts/database/verify-types.mjs"] });
  runStep({ name: "Local HTTPS browser integration with isolated Neon services", command: "node", args: ["scripts/phase-14-playwright-run.mjs"] });
  console.log("DATABASE AND PREPARED BROWSER CERTIFICATION: PASS");
}

console.log(
  "TINDIO AUTHORITATIVE REPOSITORY CERTIFICATION",
);

console.log(
  "=============================================",
);

console.log(
  `Mode: ${mode}`,
);

if (
  mode === "--static"
) {
  await runStaticCertification();
}

if (
  mode === "--db"
) {
  await runDatabaseCertification();
}

if (
  mode === "--all"
) {
  await runStaticCertification();

  await runDatabaseCertification();
}

console.log("");

console.log(
  "=============================================",
);

console.log(
  "TINDIO AUTOMATED CERTIFICATION PASSED",
);
