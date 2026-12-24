# macOS 钥匙串配置（源码安装）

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
