import test from "node:test";
import assert from "node:assert/strict";
import cp from "node:child_process";
import { syncBuiltinESMExports } from "node:module";

test("企业令牌并发复用、临期更新及未授权重试", async (t) => {
  process.env.PINGCODE_AUTH = "enterprise";
  t.mock.method(cp, "execFileSync", () =>
    JSON.stringify({ client_id: "demo", client_secret: "demo" }),
  );
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  let count = 0,
    denied = 0;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (new URL(url).pathname === "/v2/auth/token") {
      count++;
      return Response.json({
        access_token: String(count),
        expires_in: Math.floor(now / 1000) + 2592000,
      });
    }
    assert.equal(options.headers.Authorization, "Bearer " + count);
    if (denied > 0) {
      denied--;
      return new Response(null, { status: 401 });
    }
    return Response.json({});
  });
  const { get } = await import("./api.mjs");
  const query = () => get("pjm/projects");
  await Promise.all([query(), query()]);
  assert.equal(count, 1);
  now += 29.5 * 86400000;
  await query();
  assert.equal(count, 2);
  denied = 1;
  await query();
  assert.equal(count, 3);
  denied = 2;
  await assert.rejects(query(), /401/);
  assert.equal(count, 4);
});
