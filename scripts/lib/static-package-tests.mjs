export function runStaticPackageTests(tests, run, scripts = {}) {
  const failures = [];
  let backendChecked = false;
  let backendFailure = null;
  for (const [testName, command] of tests) {
    const dependent = /^pnpm backend:test && node --test (scripts\/[\w/-]+\.mjs)$/.exec(command);
    const canConsolidate = dependent
      && !Object.hasOwn(scripts, `pre${testName}`)
      && !Object.hasOwn(scripts, `post${testName}`);
    if (canConsolidate && !backendChecked) {
      backendFailure = run({ name: "Shared backend verification", command: "pnpm", args: ["run", "backend:test"] });
      backendChecked = true;
    }
    if (canConsolidate && backendFailure) {
      failures.push({ name: `Package test ${testName}`, reason: `Blocked by backend verification: ${backendFailure.reason}` });
      continue;
    }
    const failure = run({
      name: `Package test ${testName}`,
      command: canConsolidate ? "node" : "pnpm",
      args: canConsolidate ? ["--test", dependent[1]] : ["run", testName],
    });
    if (failure) failures.push(failure);
  }
  return failures;
}
