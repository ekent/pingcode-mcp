import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { get, memberId } from "./api.mjs";
const server = new McpServer({ name: "pingcode", version: "1.1.0" });
const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const page = {
  page_index: z.number().int().nonnegative().default(0),
  page_size: z.number().int().min(1).max(50).default(20),
};
function tool(name, description, inputSchema, fn) {
  server.registerTool(
    name,
    { description, inputSchema, annotations: { readOnlyHint: true } },
    async (args) => {
      const data = await fn(args);
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    },
  );
}
const person = (p) => p && { id: p.id, name: p.display_name || p.name };
const brief = (i) => ({
  id: i.id,
  key: i.whole_identifier,
  title: i.title,
  type: person(i.type),
  state: person(i.state),
  assignee: person(i.assignee),
  priority: person(i.priority),
  updated_at: i.updated_at,
  url: i.html_url,
});
tool("projects", "列出可访问的 PingCode 项目", page, async (args) => {
  const d = await get("pjm/projects", args);
  return {
    ...d,
    values: d.values.map(({ id, name, identifier }) => ({
      id,
      name,
      identifier,
    })),
  };
});
tool(
  "workitems",
  "按编号或标题、负责人、状态、类型等查询工作项。mine=true 只看分配给我的工作项。分页从 0 开始。",
  {
    ...page,
    keywords: z.string().optional(),
    mine: z.boolean().default(false),
    ...Object.fromEntries(
      [
        "project_id",
        "type_id",
        "state_id",
        "assignee_id",
        "sprint_id",
        "priority_id",
      ].map((k) => [k, id.optional()]),
    ),
  },
  async ({ mine, ...args }) => {
    if (!args.keywords?.trim()) delete args.keywords;
    if (mine) args.assignee_id = await memberId();
    const d = await get("pjm/workitems", args);
    return { ...d, values: d.values.map(brief) };
  },
);
tool(
  "workitem",
  "按完整编号如 DEMO-123 或工作项 id 获取详情、描述和属性。",
  { key: id },
  async ({ key }) => {
    if (/-\d+$/.test(key)) {
      const d = await get("pjm/workitems", { keywords: key });
      const match = d.values.find(
        (i) => i.whole_identifier?.toUpperCase() === key.toUpperCase(),
      );
      if (!match) throw Error("未找到匹配的工作项");
      key = match.id;
    }
    return get("pjm/workitems/" + key);
  },
);
for (const path of ["comments", "attachments"]) {
  tool(
    path,
    "按工作项 id 查询" + (path === "comments" ? "评论" : "附件列表"),
    { workitem_id: id, ...page },
    ({ workitem_id, ...args }) =>
      get(path, {
        ...args,
        principal_type: "workitem",
        principal_id: workitem_id,
      }),
  );
}
await server.connect(new StdioServerTransport());
