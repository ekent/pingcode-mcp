#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { workitem, states, updateState } from "./states.mjs";
import {
  describe,
  cleanFile,
  readImage,
  download,
  downloadDir,
} from "./media.mjs";
import { get, memberId, writesEnabled, postComment } from "./api.mjs";
import { readFileSync } from "node:fs";
const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);
if (process.argv.includes("--version")) {
  console.log(version);
  process.exit(0);
}
if (process.argv.includes("--help")) {
  console.log(
    "pingcode-mcp [--version] [--help]\nMCP stdio server. Set PINGCODE_TOKEN or PINGCODE_CLIENT_ID + PINGCODE_CLIENT_SECRET. State updates and comments require PINGCODE_ALLOW_WRITE=true.\nhttps://github.com/ekent/pingcode-mcp",
  );
  process.exit(0);
}
const server = new McpServer({ name: "pingcode", version });
const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const page = {
  page_index: z.number().int().nonnegative().default(0),
  page_size: z.number().int().min(1).max(50).default(20),
};
function tool(name, description, inputSchema, fn, readOnlyHint = true) {
  server.registerTool(
    name,
    { description, inputSchema, annotations: { readOnlyHint } },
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
  "按完整编号如 DEMO-123 或工作项 id 获取详情和正文图片索引，使用 read_image 查看图片。",
  { key: id },
  async ({ key }) => describe(await workitem(key)),
);
tool(
  "workitem_states",
  "按编号或内部 ID 查询当前状态与该类型的状态列表，实际流转由 PingCode 校验。",
  { key: id },
  async ({ key }) => {
    const item = await workitem(key);
    return { item: brief(item), states: await states(item) };
  },
);
const stateName = z.string().trim().min(1);
if (writesEnabled)
  tool(
    "update_workitem_state",
    "修改单个工作项状态。先查当前状态，修复并自测通过后设为已修复，不得关闭。",
    {
      key: id,
      expected_state: stateName.describe("当前状态名称"),
      target_state: stateName.describe("目标状态名称"),
    },
    updateState,
    false,
  );
for (const path of ["comments", "attachments"]) {
  const comments = path === "comments";
  tool(
    path,
    comments
      ? "获取工作项评论及正文图片索引"
      : "列出工作项附件，传 comment_id 可查评论附件",
    {
      workitem_id: id,
      ...page,
      ...(!comments && { comment_id: id.optional() }),
    },
    async ({ workitem_id, ...args }) => {
      const data = await get(path, {
        ...args,
        principal_type: "workitem",
        principal_id: workitem_id,
      });
      return {
        ...data,
        values: data.values.map((v) =>
          comments ? describe(v, "content") : cleanFile(v),
        ),
      };
    },
  );
}
server.registerTool(
  "read_image",
  {
    description:
      "返回可直接查看的图片。正文用 index（从 1 开始），评论配图加 comment_id，图片附件用 attachment_id。",
    inputSchema: {
      key: id,
      index: z.number().int().positive().optional(),
      comment_id: id.optional(),
      attachment_id: id.optional(),
    },
    annotations: { readOnlyHint: true },
  },
  readImage,
);
if (downloadDir)
  tool(
    "download_attachment",
    "下载文件至本机配置的专用目录，不执行文件。",
    { key: id, attachment_id: id, comment_id: id.optional() },
    download,
    false,
  );
if (writesEnabled)
  tool(
    "add_comment",
    "仅用户明确要求时发表纯文本评论或回复，可能通知相关人员。结果不明确时请先查评论。",
    {
      key: id,
      content: z.string().trim().min(1).max(10000),
      reply_comment_id: id.optional(),
      confirm: z.literal(true),
    },
    async ({ key, content, reply_comment_id }) => {
      const item = await workitem(key);
      if (item.is_archived || item.is_deleted)
        throw Error("不能评论已归档或已删除的工作项");
      if (reply_comment_id) {
        const parent = await get("comments/" + reply_comment_id, {
          principal_type: "workitem",
          principal_id: item.id,
        });
        if (parent.id !== reply_comment_id || parent.is_deleted)
          throw Error("回复目标无效");
      }
      return postComment(item.id, content, reply_comment_id);
    },
    false,
  );
await server.connect(new StdioServerTransport());
