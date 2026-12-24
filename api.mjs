import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";

const file = new URL("./local.json", import.meta.url);
const config = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const mode = process.env.PINGCODE_AUTH || config.auth || "personal";
if (!["personal", "enterprise"].includes(mode)) throw Error("未知鉴权方式");
const enterprise = mode === "enterprise";
function readKey() {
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
  if (!config.memberId) throw Error("企业模式需要在 local.json 设置 memberId");
  return config.memberId;
}
export function get(path, params = {}) {
  return request(path, params);
}
export function patchState(id, stateId) {
  return request(
    "pjm/workitems/" + encodeURIComponent(id),
    {},
    { state_id: stateId },
  );
}
async function request(path, params, body) {
  const url = new URL(root + path);
  url.search = new URLSearchParams(params);
  for (let attempt = 0; attempt < 2; attempt++) {
    const auth = await credentials();
    const res = await fetch(url, {
      method: body ? "PATCH" : "GET",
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
    if (!body) return res.json();
    await res.body?.cancel();
    return;
  }
}
