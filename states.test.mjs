import test from "node:test";
import assert from "node:assert/strict";
import cp from "node:child_process";
import { syncBuiltinESMExports } from "node:module";

test("工作项状态修改只发送状态字段，并回读核验", async (t) => {
  process.env.PINGCODE_AUTH = "personal";
  t.mock.method(cp, "execFileSync", () => "demo");
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  const { updateState } = await import("./states.mjs");
  const values = ["新提交", "已修复", "关闭", "已拒绝", "处理中"].map(
    (name, i) => ({
      name,
      id: String(i),
      type: i === 3 ? "closed" : "in_progress",
    }),
  );
  const item = {
    id: "abc",
    whole_identifier: "DEMO-1",
    state: values[0],
    project: { id: "p" },
    type: { id: "t" },
  };
  const writes = [];
  let apply = true,
    conflict = false,
    reads = 0;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const path = url.pathname;
    if (opts.method === "PATCH") {
      writes.push([path, JSON.parse(opts.body)]);
      if (apply) item.state = values[1];
      return new Response(null, { status: 204 });
    }
    if (path === "/v2/pjm/workitems") return Response.json({ values: [item] });
    if (path.endsWith("/workitem_states")) {
      const page_index = Number(url.searchParams.get("page_index"));
      return Response.json({
        page_index,
        total: values.length,
        values: page_index ? values.slice(1) : values.slice(0, 1),
      });
    }
    assert.equal(path, "/v2/pjm/workitems/abc");
    if (conflict && ++reads === 2) item.state = values[4];
    return Response.json(item);
  });
  const update = (target_state, expected_state = "新提交") =>
    updateState({ key: "DEMO-1", expected_state, target_state });
  for (const name of ["关闭", "已拒绝"])
    await assert.rejects(update(name), /禁止/);
  await assert.rejects(update("不存在"), /目标状态/);
  await assert.rejects(update("已修复", "处理中"), /预期/);
  conflict = true;
  await assert.rejects(update("已修复"), /预期/);
  conflict = false;
  item.state = values[0];
  assert.equal(writes.length, 0);
  assert.equal((await update("已修复")).changed, true);
  assert.equal((await update("已修复")).changed, false);
  assert.deepEqual(writes, [["/v2/pjm/workitems/abc", { state_id: "1" }]]);
  apply = false;
  item.state = values[0];
  await assert.rejects(update("已修复"), /未确认/);
});
