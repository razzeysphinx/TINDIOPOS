import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL(
  "../../../database/migrations/0052_tso_offline_cash_replay.sql", import.meta.url,
), "utf8");

test("offline replay migration binds historical manifest and trusted evidence", () => {
  assert.match(source, /accepted_at < issuance\.issued_at or accepted_at >= issuance\.expires_at/);
  assert.match(source, /target_trusted_sequence < issuance\.trusted_time_minimum_sequence/);
  assert.match(source, /accepted_at >= issuance\.revoked_at/);
  assert.match(source, /recorded_sale\.cashier_employee_id is distinct from issuance\.employee_id/);
});

test("offline replay migration preserves FIFO, idempotency and review state", () => {
  assert.match(source, /target_device_sequence <> checkpoint \+ 1/);
  assert.match(source, /pos_offline_cash_replays_trusted_sequence_unique/);
  assert.match(source, /state = 'REVIEW_REQUIRED'/);
  assert.match(source, /state = 'APPLIED'/);
  assert.match(source, /to tindio_station_api/);
  assert.doesNotMatch(source, /grant execute[\s\S]*to tindio_authenticated/i);
});
