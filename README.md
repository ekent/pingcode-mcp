# PingCode MCP

通过标准输入输出为本机 MCP 客户端提供六个查询工具和一个状态更新工具。支持 macOS、Node.js 22 及以上版本和 Swift 编译器。

## 首次安装

在仓库目录运行以下命令。已有可用的钥匙串助手时可跳过编译，重新编译后 macOS 可能要求重新授权。

```sh
npm ci --ignore-scripts
npm run build
```

在 PingCode 头像菜单的「访问令牌」中新建个人令牌。查询需要个人信息、项目和工作项读取权限，修改状态还需要工作项写入权限。在 zsh 中执行以下命令，按提示输入令牌。令牌保存在当前用户的 macOS 钥匙串中，服务名为 T3-PingCode-Local。

```zsh
read -rs 'pat?PingCode 令牌：'
printf '%s' "$pat" | ./key add
unset pat
```

已有同名凭据时无需重复添加。更换令牌时先在 PingCode 撤销旧令牌，再用「钥匙串访问」删除对应旧条目。不要单独运行钥匙串助手，它会将令牌输出到标准输出。

## 接入客户端

用 `node -p process.execPath` 获取 Node 绝对路径作为 MCP 的 command，将本仓库的 server.mjs 绝对路径作为 args 的唯一元素。无需在客户端填写令牌。可用 `npm start` 手动启动服务，进程会等待客户端请求。

| 工具 | 用途 |
| --- | --- |
| projects | 列出可访问项目 |
| workitems | 按关键词、项目、负责人、状态、类型、迭代或优先级筛选，mine 为 true 时只查分配给自己的工作项 |
| workitem | 按完整编号或内部 ID 查询详情 |
| comments | 按工作项内部 ID 获取评论 |
| attachments | 按工作项内部 ID 获取附件列表 |
| workitem_states | 查询当前状态及该项目和类型的状态方案 |
| update_workitem_state | 校验预期状态后修改单个工作项状态 |

## 状态流转

先调用 `workitem_states` 查看当前状态。列表来自状态方案，具体流转仍需通过 PingCode 校验。仅查询时不要调用写入工具。修复并自测通过后，按实际原状态调用 `update_workitem_state`，例如：

```json
{"key":"DEMO-123","expected_state":"处理中","target_state":"已修复"}
```

只提交状态字段。目标已达成时跳过写入。工具禁止转入关闭类状态（含已拒绝），关闭由产品验收后执行。写前再次读取工作项以检查变化，检查和写入之间仍有并发窗口。回读未确认或网络异常时先核对实际状态。

## 验证

运行 `npm test` 通过 MCP 客户端查询真实数据。默认选择分配给当前账号的首个工作项，也可以用 `PINGCODE_TEST_KEY=DEMO-123 npm test` 指定当前账号负责的工作项。测试需要至少一个可查询的工作项。

## 企业应用模式

在管理后台的「应用 → 凭据管理」创建 Client Credentials 应用。查询时按需分配读取权限，修改状态另需工作项写入权限（`pcp:write:pjm:workitem`）。企业凭据独立保存在 macOS 钥匙串的 T3-PingCode-Enterprise 条目。首次配置时运行以下 zsh 命令，已有凭据时跳过。

```zsh
npm run build:enterprise
read -r 'cid?Client ID：'
read -rs 'secret?Client Secret：'
printf '%s\n%s' "$cid" "$secret" | node -e 'const [client_id,client_secret]=require("fs").readFileSync(0,"utf8").split("\n");process.stdout.write(JSON.stringify({client_id,client_secret}))' | ./enterprise-key --enterprise add
unset cid secret
```

在工具目录创建已被 Git 忽略的 local.json，内容为 `{"auth":"enterprise","memberId":"替换为本人在 PingCode 的成员 ID"}`。成员 ID 用于 mine 筛选。若已有个人令牌，可在本机运行以下命令核对 ID。

```sh
PINGCODE_AUTH=personal node --input-type=module -e 'import {memberId} from "./api.mjs"; console.log(await memberId())'
```

客户端环境变量 PINGCODE_AUTH 优先于本地配置。enterprise 使用企业凭据，personal 显式切换回个人令牌。修改后重启 MCP 进程。企业模式首次查询时获取令牌，缓存在进程内，剩余有效期不足一天时在下次请求前更新。收到 HTTP 401 后重新申请并重试一次。企业应用被删除或密钥被重置时需要人工更新凭据，不会自动切换身份。

运行 `node --test auth.test.mjs states.test.mjs` 离线验证续期和状态修改逻辑。运行 `npm test` 验证真实查询。
