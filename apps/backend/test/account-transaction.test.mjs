import assert from "node:assert/strict";
import test from "node:test";
import { createAccountTransactionRunner } from "../dist/src/database/account-transaction.js";

function fixture({ fail = null, dirty = false, bypass = false, dirtyAfterCommit = false } = {}) {
  const calls = [], releases = [];
  let claims = null, active = false, role = "dedicated_login";
  const client = {
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql === fail) throw new Error("database failure");
      if (sql.includes(" AS clean")) return { rows: [{ clean: !dirty && claims === null && role === "dedicated_login" }] };
      if (sql === "BEGIN") active = true;
      if (sql.includes("set_config")) { assert.equal(active, true); claims = JSON.parse(values[0]); }
      if (sql === "SET LOCAL ROLE tindio_authenticated") role = "tindio_authenticated";
      if (sql.includes("rolbypassrls")) return { rows: [{ restricted: role === "tindio_authenticated" && !bypass }] };
      if (sql === "COMMIT" || sql === "ROLLBACK") { active = false; claims = null; role = "dedicated_login"; }
      if (sql === "COMMIT" && dirtyAfterCommit) claims = { sub: "stale" };
      if (sql === "SELECT fixture_subject") return { rows: [{ subject: claims?.sub ?? null }] };
      return { rows: [] };
    },
    release(discard) { releases.push(discard === true); },
  };
  const verifier = { provider: "neon", async verifyAccessToken(token) {
    calls.push({ sql: "VERIFY", token });
    if (token === "invalid") return { ok: false, error: { code: "INVALID_TOKEN", message: "Rejected", status: 401 } };
    const exp = token === "expired" ? 1 : Math.floor(Date.now() / 1000) + 3600;
    return { ok: true, value: { provider: "neon", subject: token, role: "authenticated", email: null,
      sessionId: null, expiresAt: new Date(exp * 1000).toISOString(), raw: { sub: token, role: "authenticated", exp } } };
  } };
  const pool = { async connect() { calls.push({ sql: "CONNECT" }); return client; } };
  return { calls, releases, verifier, pool, run: createAccountTransactionRunner({ pool, verifier }) };
}

test("two accounts reuse a clean connection with separately bound claims", async () => {
  const f = fixture();
  for (const subject of ["account-a", "account-b"]) {
    assert.equal(await f.run(subject, async db => (await db.query("SELECT fixture_subject")).rows[0].subject), subject);
  }
  assert.deepEqual(f.releases, [false, false]);
  assert.equal(f.calls[0].sql, "VERIFY");
  assert.equal(f.calls[1].sql, "CONNECT");
  assert.equal(f.calls.filter(c => c.sql === "COMMIT").length, 2);
  const bindings = f.calls.filter(c => c.sql.includes("set_config"));
  assert.deepEqual(bindings.map(c => JSON.parse(c.values[0]).sub), ["account-a", "account-b"]);
  assert.ok(bindings.every(c => !c.sql.includes("account-")));
  assert.ok(bindings.every(c => JSON.parse(c.values[0]).role === "authenticated"));
  assert.equal(f.calls.filter(c => c.sql === "SET LOCAL ROLE tindio_authenticated").length, 2);
});

test("invalid or expired identity never checks out a database connection", async () => {
  for (const token of ["invalid", "expired"]) {
    const f = fixture();
    await assert.rejects(() => f.run(token, async () => assert.fail("business work executed")));
    assert.deepEqual(f.calls.map(c => c.sql), ["VERIFY"]);
  }
});

test("failed business work rolls back once and permits a clean next account", async () => {
  const f = fixture(); const failure = new Error("business failure");
  await assert.rejects(() => f.run("account-a", async () => { throw failure; }), error => error === failure);
  assert.equal(f.calls.filter(c => c.sql === "ROLLBACK").length, 1);
  assert.deepEqual(f.releases, [false]);
  assert.equal(await f.run("account-b", async db => (await db.query("SELECT fixture_subject")).rows[0].subject), "account-b");
});

test("dirty checkout is discarded before claims or business work", async () => {
  const f = fixture({ dirty: true });
  await assert.rejects(() => f.run("account-a", async () => assert.fail("business work executed")));
  assert.deepEqual(f.releases, [true]);
  assert.ok(!f.calls.some(c => c.sql.includes("set_config")));
});

test("a privileged execution role blocks work", async () => {
  const f = fixture({ bypass: true });
  await assert.rejects(() => f.run("account-a", async () => assert.fail("business work executed")));
  assert.equal(f.calls.filter(c => c.sql === "ROLLBACK").length, 1);
});

test("rollback failure discards the client and preserves the business error", async () => {
  const f = fixture({ fail: "ROLLBACK" }); const failure = new Error("business failure");
  await assert.rejects(() => f.run("account-a", async () => { throw failure; }), error => error === failure);
  assert.deepEqual(f.releases, [true]);
});

test("commit uncertainty discards the client without retrying business work", async () => {
  const f = fixture({ fail: "COMMIT" }); let executions = 0;
  await assert.rejects(() => f.run("account-a", async () => { executions++; }));
  assert.equal(executions, 1);
  assert.deepEqual(f.releases, [true]);
});

test("failed role setup never executes business work", async () => {
  const f = fixture({ fail: "SET LOCAL ROLE tindio_authenticated" });
  await assert.rejects(() => f.run("account-a", async () => assert.fail("business work executed")));
  assert.equal(f.calls.filter(c => c.sql === "ROLLBACK").length, 1);
});

test("identity cleanup failure after commit discards the connection", async () => {
  const f = fixture({ dirtyAfterCommit: true });
  await assert.rejects(() => f.run("account-a", async () => "done"), /cleanup/);
  assert.deepEqual(f.releases, [true]);
  assert.equal(f.calls.filter(c => c.sql === "COMMIT").length, 1);
});

test("token expiry during checkout prevents business execution", async t => {
  let now = Date.now(); t.mock.method(Date, "now", () => now);
  const f = fixture(); const connect = f.pool.connect;
  f.pool.connect = async () => { const client = await connect(); now += 7200000; return client; };
  await assert.rejects(() => f.run("account-a", async () => assert.fail("business work executed")), /expired/);
  assert.equal(f.calls.filter(c => c.sql === "ROLLBACK").length, 1);
  assert.deepEqual(f.releases, [false]);
});

test("missing expiry and inconsistent verified claims fail before checkout", async () => {
  for (const patch of [{ exp: undefined }, { sub: "other-account" }, { role: "anon" }]) {
    const f = fixture(); const verify = f.verifier.verifyAccessToken;
    f.verifier.verifyAccessToken = async token => {
      const result = await verify(token); Object.assign(result.value.raw, patch); return result;
    };
    await assert.rejects(() => f.run("account-a", async () => assert.fail("business work executed")));
    assert.ok(!f.calls.some(c => c.sql === "CONNECT"));
  }
});

test("initialization and BEGIN failures discard the connection", async () => {
  for (const fail of ["BEGIN", "initialize"]) {
    const f = fixture({ fail: fail === "BEGIN" ? fail : null });
    if (fail === "initialize") {
      const connect = f.pool.connect;
      f.pool.connect = async () => { const client = await connect(); client.query = async () => { throw new Error("initialization failure"); }; return client; };
    }
    await assert.rejects(() => f.run("account-a", async () => assert.fail("business work executed")));
    assert.deepEqual(f.releases, [true]);
  }
});
