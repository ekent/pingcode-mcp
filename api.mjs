import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";

const file = new URL("./local.json", import.meta.url);
const config = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const env = process.env;
const mode =
  env.PINGCODE_AUTH ||
  (env.PINGCODE_TOKEN
    ? "personal"
    : env.PINGCODE_CLIENT_ID || env.PINGCODE_CLIENT_SECRET
      ? "enterprise"
      : config.auth || "personal");
export const writesEnabled = env.PINGCODE_ALLOW_WRITE === "true";
if (!["personal", "enterprise"].includes(mode)) throw Error("未知鉴权方式");
const enterprise = mode === "enterprise";
function readKey() {
  if (!enterprise && env.PINGCODE_TOKEN) return env.PINGCODE_TOKEN.trim();
  if (enterprise && (env.PINGCODE_CLIENT_ID || env.PINGCODE_CLIENT_SECRET)) {
    if (!env.PINGCODE_CLIENT_ID || !env.PINGCODE_CLIENT_SECRET)
      throw Error("需要同时提供企业应用 ID 和密钥");
    return JSON.stringify({
      client_id: env.PINGCODE_CLIENT_ID,
      client_secret: env.PINGCODE_CLIENT_SECRET,
    });
  }
  if (process.platform !== "darwin")
    throw Error("请配置 PINGCODE_TOKEN 或企业应用凭据");
  try {
    return execFileSync(
      fileURLToPath(
        new URL(enterprise ? "./enterprise-key" : "./key", import.meta.url),
      ),
      enterprise ? ["--enterprise"] : [],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  } catch {
    throw Error("无法读取 PingCode 钥匙串凭据，请检查助手及授权");
  }
}
const root = "https://open.pingcode.com/v2/";
let current, pending;
async function issue() {
  if (!enterprise) return { token: readKey(), until: Infinity };
  try {
    const { client_id, client_secret } = JSON.parse(readKey());
    const params = new URLSearchParams({
      grant_type: "client_credentials",
      client_id,
      client_secret,
    });
    const r = await fetch(root + "auth/token?" + params, {
      redirect: "error",
      signal: AbortSignal.timeout(18000),
    });
    if (!r.ok) throw Error();
    const { access_token, expires_in } = await r.json();
    const seconds = Number(expires_in);
    // PingCode 返回秒级时间戳，同时兼容相对秒数。
    const until = seconds * 1000 + (seconds > 1e9 ? 0 : Date.now());
    if (!access_token || !(until > Date.now())) throw Error();
    return { token: access_token, until };
  } catch {
    throw Error("企业令牌申请失败，请检查网络、企业应用和钥匙串");
  }
}
async function credentials() {
  if (current && current.until > Date.now() + 86400000) return current;
  pending ??= issue()
    .then((value) => (current = value))
    .finally(() => {
      pending = undefined;
    });
  return pending;
}
export async function memberId() {
  if (!enterprise) return (await get("myself")).id;
  const id = env.PINGCODE_MEMBER_ID || config.memberId;
  if (!id) throw Error("企业模式查询本人工作项需要 PINGCODE_MEMBER_ID");
  return id;
}
export function get(path, params = {}) {
  return request(path, params);
}
export function patchState(id, stateId) {
  if (!writesEnabled) throw Error("工作项写入未启用");
  return request(
    "pjm/workitems/" + encodeURIComponent(id),
    {},
    { state_id: stateId },
  );
}
export async function postComment(workitemId, content, replyId) {
  if (!writesEnabled) throw Error("评论写入未启用");
  const data = await request(
    "comments",
    {},
    {
      principal_type: "workitem",
      principal_id: workitemId,
      content,
      reply_comment_id: replyId,
    },
    "POST",
  );
  if (!data?.id) throw Error("评论结果未知，请回查评论，不要重复提交");
  return { id: data.id, workitem_id: workitemId, reply_comment_id: replyId };
}
async function request(path, params, body, method = body ? "PATCH" : "GET") {
  const url = new URL(root + path);
  url.search = new URLSearchParams(params);
  for (let attempt = 0; attempt < 2; attempt++) {
    const auth = await credentials();
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: "Bearer " + auth.token,
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(18000),
    });
    if (res.status === 401 && enterprise && attempt === 0) {
      await res.body?.cancel();
      if (current === auth) current = undefined;
      continue;
    }
    if (!res.ok) throw Error("PingCode HTTP " + res.status);
    if (method !== "PATCH") return res.json();
    await res.body?.cancel();
    return;
  }
}
