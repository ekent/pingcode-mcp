import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const token = execFileSync(
  fileURLToPath(new URL("./key", import.meta.url)),
  [],
  { encoding: "utf8" },
).trim();
export async function get(path, params = {}) {
  const url = new URL("https://open.pingcode.com/v2/" + path);
  url.search = new URLSearchParams(params);
  const res = await fetch(url, {
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) throw Error("PingCode HTTP " + res.status);
  return res.json();
}
