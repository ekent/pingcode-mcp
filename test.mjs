import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const c = new Client({ name: "check", version: "1" });
await c.connect(
  new StdioClientTransport({
    command: process.execPath,
    env: {
      ...process.env,
      PINGCODE_ALLOW_WRITE: "false",
      PINGCODE_DOWNLOAD_DIR: "",
    },
    args: [fileURLToPath(new URL("./server.mjs", import.meta.url))],
  }),
);
async function call(name, args = {}) {
  const r = await c.callTool({ name, arguments: args });
  if (r.isError) throw Error(r.content[0].text.slice(0, 100));
  return JSON.parse(r.content[0].text);
}
try {
  const { tools } = await c.listTools();
  assert.ok(tools.some((t) => t.name === "workitem_states"));
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint));
  console.log(tools.map((t) => t.name));
  const d = await call("workitems", {
    mine: true,
    keywords: process.env.PINGCODE_TEST_KEY || "",
  });
  const i = process.env.PINGCODE_TEST_KEY
    ? d.values.find((x) => x.key === process.env.PINGCODE_TEST_KEY)
    : d.values[0];
  assert.ok(i?.key, "请指定分配给当前账号的有效工作项");
  const full = await call("workitem", { key: i.key });
  assert.equal(full.id, i.id);
  if (process.env.PINGCODE_TEST_IMAGES === "true") {
    assert.ok(full.inline_images.length);
    for (const { index } of full.inline_images) {
      const r = await c.callTool({
        name: "read_image",
        arguments: { key: full.id, index },
      });
      assert.equal(r.content[0].type, "image");
      console.log(
        index,
        r.content[0].mimeType,
        Buffer.from(r.content[0].data, "base64").length,
      );
    }
  }
  const options = await call("workitem_states", { key: i.key });
  assert.ok(options.states.some((s) => s.id === full.state.id));
  console.log(options.states.map((s) => [s.name, s.blocked]));
  for (const name of ["comments", "attachments", "projects"])
    console.log(
      name,
      (await call(name, name === "projects" ? {} : { workitem_id: i.id }))
        .total,
    );
  const items = await call("workitems", {
    mine: true,
    project_id: full.project.id,
    state_id: i.state.id,
    type_id: i.type.id,
  });
  assert.ok(items.values.some((x) => x.state.id === i.state.id));
  console.log("filtered", items.total);
} finally {
  await c.close();
}
