import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";

for (const setting of [undefined, "false", "true"]) {
  test("MCP 注册工具 PINGCODE_ALLOW_WRITE=" + setting, async (t) => {
    const env = { PINGCODE_TOKEN: "demo", PINGCODE_AUTH: "personal" };
    if (setting !== undefined) env.PINGCODE_ALLOW_WRITE = setting;
    const client = new Client({ name: "offline", version: "1" });
    t.after(() => client.close());
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL("./server.mjs", import.meta.url))],
        env,
      }),
    );
    if (setting === "true") {
      const result = await client.callTool({
        name: "add_comment",
        arguments: { key: "DEMO-1", content: "demo", confirm: false },
      });
      assert.equal(result.isError, true);
    }
    const { tools } = await client.listTools();
    assert.equal(tools.filter((t) => t.annotations.readOnlyHint).length, 7);
    assert.deepEqual(
      tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name),
      setting === "true" ? ["update_workitem_state", "add_comment"] : [],
    );
  });
}
