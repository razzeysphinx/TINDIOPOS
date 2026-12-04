import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runStaticPackageTests } from "./lib/static-package-tests.mjs";

const fixtures = [
  ["test:one", "pnpm backend:test && node --test scripts/one.mjs"],
  ["test:independent", "node scripts/independent.mjs"],
  ["test:two", "pnpm backend:test && node --test scripts/two.mjs"],
];

test("backend verification runs once while every dependent check still executes in order", () => {
  const calls = [];
  assert.deepEqual(runStaticPackageTests(fixtures, step => { calls.push(step); return null; }, {}), []);
  assert.deepEqual(calls.map(step => [step.command, ...step.args]), [
    ["pnpm", "run", "backend:test"],
    ["node", "--test", "scripts/one.mjs"],
    ["pnpm", "run", "test:independent"],
    ["node", "--test", "scripts/two.mjs"],
  ]);
});

test("a failed shared prerequisite blocks its dependents and preserves independent checks", () => {
  const calls = [];
  const failures = runStaticPackageTests(fixtures, step => {
    calls.push(step);
    return step.args.includes("backend:test") ? { name: step.name, reason: "backend failed" } : null;
  }, {});
  assert.equal(calls.filter(step => step.args.includes("backend:test")).length, 1);
  assert.ok(calls.some(step => step.args.includes("test:independent")));
  assert.equal(calls.filter(step => step.command === "node").length, 0);
  assert.deepEqual(failures.map(failure => failure.name), ["Package test test:one", "Package test test:two"]);
});

test("individual failures stay visible without stopping unrelated checks", () => {
  const failures = runStaticPackageTests(fixtures, step =>
    step.name.endsWith("test:one") ? { name: step.name, reason: "failed" } : null, {});
  assert.equal(failures.length, 1);
  assert.equal(failures[0].name, "Package test test:one");
});

test("custom lifecycle hooks and unfamiliar shell commands retain normal package execution", () => {
  const scripts = { "pretest:one": "node scripts/prepare.mjs" };
  const cases = [fixtures[0], ["test:quoted", 'pnpm backend:test && node --test "scripts/quoted.mjs"']];
  const calls = [];
  runStaticPackageTests(cases, step => { calls.push(step); return null; }, scripts);
  assert.deepEqual(calls.map(step => step.args), [["run", "test:one"], ["run", "test:quoted"]]);
});

test("the current catalogue retains every standalone check and consolidates 49 backend prerequisites", () => {
  const { scripts } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const tests = Object.entries(scripts).filter(([name, command]) => name.startsWith("test:") && command.startsWith("pnpm backend:test && "));
  const calls = [];
  runStaticPackageTests(tests, step => { calls.push(step); return null; }, scripts);
  assert.ok(tests.length >= 49);
  assert.equal(calls.filter(step => step.args.includes("backend:test")).length, 1);
  assert.equal(calls.filter(step => step.command === "node").length, tests.length);
  for (const [name, command] of tests) {
    assert.ok(calls.some(step => step.name === `Package test ${name}` && step.args.join(" ") === command.slice("pnpm backend:test && node ".length)));
  }
});
