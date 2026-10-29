import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(path, "utf8");

test("register opening exposes stable recovery reasons instead of a generic failure", () => {
  const operations = read("packages/contracts/src/pos-operations.ts");
  const control = read("packages/contracts/src/shift-control.ts");

  for (const code of [
    "SHIFT_OPEN_PERMISSION_REQUIRED",
    "SHIFT_OPEN_INPUT_INVALID",
    "DEVICE_ENROLLMENT_REQUIRED",
    "DEVICE_ASSIGNMENT_REQUIRED",
    "EMPLOYEE_STORE_ASSIGNMENT_REQUIRED",
    "REGISTER_UNAVAILABLE",
    "REGISTER_ALREADY_OPEN",
    "EMPLOYEE_SHIFT_ALREADY_OPEN",
    "SHIFT_OPEN_UNCONFIRMED",
  ]) {
    assert.match(operations, new RegExp(`"${code}"`));
    assert.match(control, new RegExp(`${code}:`));
  }

  assert.match(control, /nextAction/);
  assert.match(control, /retryable/);
  assert.match(control, /Refresh the current shift first/);
});

test("web and mobile present recovery guidance and refresh ambiguous shift state", () => {
  const web = read("src/features/pos/pos-terminal.tsx");
  const action = read("src/features/shifts/actions.ts");
  const mobile = read("apps/mobile/app/(app)/shift.tsx");

  assert.match(web, /openFailure\.nextAction/);
  assert.match(web, /Shift status needs confirmation/);
  assert.match(action, /SHIFT_OPEN_UNCONFIRMED/);
  assert.match(mobile, /openShiftFailure/);
  assert.match(mobile, /await reload\(core\.organization\.id\)/);
  assert.match(mobile, /Confirm shift status/);
});

test("mobile bootstrap preserves backend reason codes and offers account recovery", () => {
  const api = read("apps/mobile/src/lib/tindio-api.ts");
  const provider = read("apps/mobile/src/features/business/business-context-provider.tsx");
  const home = read("apps/mobile/app/(app)/index.tsx");

  assert.match(api, /responseFailureReason/);
  assert.match(api, /value\.reason/);
  assert.match(provider, /registerLoadFailureMessage/);
  assert.match(provider, /ORGANIZATION_FORBIDDEN/);
  assert.match(provider, /REQUEST_TIMEOUT/);
  assert.match(home, /Sign out and use another account/);
});
