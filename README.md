# PingCode MCP

[English](README.en.md) · [MIT](LICENSE) · [安全说明](SECURITY.md) · [PingCode API](https://open.pingcode.com/)

让 AI 助手在本机通过标准输入输出连接 PingCode 公有云。按负责人筛选工作项，查看正文截图、评论配图和文件附件，修复完成后可按团队流程更新状态。社区项目，默认只读。

> **试一试**　“列出分配给我的缺陷，按优先级排序。打开 DEMO-123，逐张查看正文和评论里的图片，结合附件整理复现步骤，先不要修改状态。”

## 快速接入

需要 Node.js 22+ 和支持 stdio 的 MCP 客户端。PingCode 头像菜单 → 访问令牌 → 新建，按需授予个人信息、项目和工作项读取权限。用客户端的密钥管理功能向子进程注入 `PINGCODE_TOKEN`，不要把凭据放进项目配置或聊天记录。

以下是支持 `mcpServers` 的客户端配置。使用 GitHub 上指定版本的源码包，无需全局安装。

```json
{
  "mcpServers": {
    "pingcode": {
      "command": "npx",
      "args": ["-y", "https://codeload.github.com/ekent/pingcode-mcp/tar.gz/refs/tags/v1.4.0"]
    }
  }
}
```

Windows 若无法直接启动 npx，可用下方源码方式。支持表单配置的客户端填同样的命令和参数即可。重启客户端，要求助手调用 `projects` 列出可见项目，验证凭据是否有效。

## 配置

| 环境变量 | 用途 |
| --- | --- |
| `PINGCODE_TOKEN` | 个人访问令牌，个人模式下直接使用 |
| `PINGCODE_CLIENT_ID` / `PINGCODE_CLIENT_SECRET` | 企业后台 → 应用 → 凭据管理 → Client Credentials，两项一起提供 |
| `PINGCODE_AUTH` | 可选，`personal` 或 `enterprise`。未指定时优先使用个人令牌，其次是企业凭据 |
| `PINGCODE_MEMBER_ID` | 企业模式使用 `mine=true` 时需要本人在 PingCode 的成员 ID |
| `PINGCODE_DOWNLOAD_DIR` | 可选，专用下载目录的绝对路径，设置后才注册本机下载工具 |
| `PINGCODE_ALLOW_WRITE` | 仅精确值 `true` 才注册状态更新和评论写入工具。升级旧版后也需显式开启 |

企业令牌只缓存在进程内，首次请求时申请，到期前 24 小时内的下一次请求自动更新。遇到 401 时重新申请并重试一次。不会后台轮询，也不会自动切换身份。macOS 用户可选用[钥匙串](docs/keychain.md)。

## 工具

| 工具 | 用法 |
| --- | --- |
| `projects` | 查看项目名称、标识及 ID |
| `workitems` | 按关键词、项目、负责人、状态、类型、优先级和迭代筛选，`mine=true` 优先于负责人参数 |
| `workitem` | 按完整编号或内部 ID 读取详情 |
| `comments` / `attachments` | 用详情里的 `id` 作为 `workitem_id` 查询评论或附件列表，不下载文件 |
| `read_image` | 读取正文、评论或图片附件，返回 MCP 图片内容 |
| `download_attachment` | 可选，保存工作项或评论的文件附件到本机 |
| `add_comment` | 可选，发文字评论或回复，可能通知相关人员 |
| `workitem_states` | 获取当前状态和工作项类型的状态方案，实际流转由 PingCode 校验 |
| `update_workitem_state` | 可选，仅修改一个工作项的状态 |

列表分页从 `page_index=0` 开始，`page_size` 默认 20，最大 50。

### 查看截图、下载附件、回复评论

正文图片不一定计入附件数量。先用 `workitem` 或 `comments` 看 `inline_images`，按索引逐张读取。以下每行是一组独立的工具参数，示例 ID 需替换为真实值。

```jsonl
{"key":"DEMO-123","index":1}
{"key":"DEMO-123","comment_id":"c1","index":2}
{"key":"DEMO-123","attachment_id":"a1"}
```

`read_image` 支持 PingCode Atlas 富文本图片和图片附件（PNG、JPEG、GIF、WebP，单张最多 5 MiB）。需要支持图片的客户端和预览权限。外部图床不自动加载。评论配图若未获预览授权，可用 `attachments` 传入 `workitem_id` 和 `comment_id` 检查是否有独立附件。

`download_attachment` 需要 `key` 和 `attachment_id`，评论附件还要传 `comment_id`。仅支持文件类型，单个最多 25 MiB。使用随机文件名，非图片保存为 .bin。仅接受受支持的 PingCode Atlas、腾讯云 COS 和 Amazon S3 地址。文件不会自动打开或执行。

`add_comment` 与状态更新共用写入开关，需工作项写入权限。仅当用户明确要求发布时传入 `key`、`content` 和 `confirm: true`。回复时增加 `reply_comment_id`。发送结果不明时先回查，避免重复评论。

### 示例：将修复完成的缺陷交给产品验收

授予工作项写入权限（`pcp:write:pjm:workitem`），设置 `PINGCODE_ALLOW_WRITE=true` 并重启。先用 `workitem_states` 查询当前状态，确认修复和自测完成后调用 `update_workitem_state`：

```json
{"key":"DEMO-123","expected_state":"处理中","target_state":"已修复"}
```

工具拒绝转入关闭类状态（包括类型为 closed 的“已拒绝”）。已达到目标时跳过写入。写前复核、写后回读，无法消除两次请求之间的并发窗口。结果不明确时先回查。

## 源码运行和贡献

```sh
git clone https://github.com/ekent/pingcode-mcp.git
cd pingcode-mcp
npm ci --ignore-scripts
npm test
node server.mjs --version
```

客户端命令用 `node`，参数为 `server.mjs` 的绝对路径。直接运行时会等待 MCP 请求。离线测试无需账号。可选的 `npm run test:live` 使用真实凭据，只查询数据，要求至少一个分配给自己的工作项。

欢迎提交 PR。请补充离线测试，并使用虚构示例，勿附带真实业务数据。
