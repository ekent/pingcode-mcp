# PingCode MCP

通过标准输入输出为本机 MCP 客户端提供五个只读工具。支持 macOS、Node.js 22 及以上版本和 Swift 编译器。

## 首次安装

在仓库目录运行以下命令。已有可用的钥匙串助手时可跳过编译，重新编译后 macOS 可能要求重新授权。

```sh
npm ci --ignore-scripts
npm run build
```

在 PingCode 头像菜单的「访问令牌」中新建个人令牌。建议只开通个人信息、项目和工作项读取权限。在 zsh 中执行以下命令，按提示输入令牌。令牌保存在当前用户的 macOS 钥匙串中，服务名为 T3-PingCode-Local。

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

## 验证

运行 `npm test` 通过 MCP 客户端查询真实数据。默认选择分配给当前账号的首个工作项，也可以用 `PINGCODE_TEST_KEY=DEMO-123 npm test` 指定当前账号负责的工作项。测试需要至少一个可查询的工作项。
