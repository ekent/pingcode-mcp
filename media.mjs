import { get } from "./api.mjs";
import { workitem } from "./states.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";

const MiB = 1024 * 1024;
const configured = process.env.PINGCODE_DOWNLOAD_DIR;
export const downloadDir =
  configured && isAbsolute(configured) ? configured : undefined;
const principal = (id) => ({ principal_type: "workitem", principal_id: id });
function images(html) {
  if (typeof html !== "string") return [];
  const urls = [];
  for (const match of (html || "").matchAll(
    /<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["'][^>]*>/gi,
  )) {
    const src = match[1].split(/[?#]/)[0];
    if (/^https:\/\/atlas\.pingcode\.com\/files\/public\/[\w-]+$/.test(src))
      urls.push(src);
  }
  return urls;
}
export function describe(item, field = "description") {
  const { public_image_token, download_url, ...data } = item;
  if (data.attachments) data.attachments = data.attachments.map(cleanFile);
  if (data.reply_comment)
    data.reply_comment = describe(data.reply_comment, "content");
  return {
    ...data,
    inline_images: images(item[field]).map((_, i) => ({ index: i + 1 })),
  };
}
export function cleanFile({ download_url, ...file }) {
  return file;
}

async function fetchBytes(input, limit) {
  const signal = AbortSignal.timeout(30000);
  let url = new URL(input);
  for (let n = 0; n <= 3; n++) {
    const allowed =
      /^(?:atlas\.pingcode\.com|[\w-]+\.cos\.[\w-]+\.myqcloud\.com|(?:[\w-]+\.)?s3(?:\.[\w-]+)?\.amazonaws\.com)$/i;
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !allowed.test(url.hostname)
    )
      throw Error("不支持该文件来源");
    const r = await fetch(url, { redirect: "manual", signal }).catch(() => {
      throw Error("文件请求失败");
    });
    if (
      [301, 302, 303, 307, 308].includes(r.status) &&
      r.headers.has("location")
    ) {
      await r.body?.cancel();
      url = new URL(r.headers.get("location"), url);
      continue;
    }
    if (!r.ok || !r.body) throw Error("文件请求失败 HTTP " + r.status);
    const chunks = [];
    let size = 0;
    for await (const chunk of r.body) {
      size += chunk.length;
      if (size > limit) throw Error("文件超过 " + limit / MiB + " MiB 限制");
      chunks.push(chunk);
    }
    if (!size) throw Error("文件为空");
    return Buffer.concat(chunks);
  }
  throw Error("文件重定向次数过多");
}

function imageType(bytes) {
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a")
    return "image/png";
  if (bytes.subarray(0, 3).toString("hex") === "ffd8ff") return "image/jpeg";
  if (/^GIF8[79]a/.test(bytes.toString("ascii", 0, 6))) return "image/gif";
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
}

async function file(item, attachment_id, comment_id, limit) {
  const metadata = await get("attachments/" + attachment_id, {
    ...principal(item.id),
    ...(comment_id && { comment_id }),
  });
  if (
    metadata.id !== attachment_id ||
    metadata.type !== "file" ||
    !metadata.download_url
  )
    throw Error("需要有效的文件附件");
  const bytes = await fetchBytes(metadata.download_url, limit);
  if (metadata.size > 0 && Number(metadata.size) !== bytes.length)
    throw Error("附件大小与记录不符");
  return bytes;
}
export async function readImage({ key, index = 1, comment_id, attachment_id }) {
  const limit = 5 * MiB;
  const item = await workitem(
    key,
    attachment_id ? {} : { include_public_image_token: "description" },
  );
  let bytes;
  if (attachment_id) {
    bytes = await file(item, attachment_id, comment_id, limit);
  } else {
    const source = comment_id
      ? await get("comments/" + comment_id, principal(item.id))
      : item;
    const src = images(comment_id ? source.content : item.description)[
      index - 1
    ];
    if (!src) throw Error("找不到该图片，请核对 inline_images 或查询附件列表");
    const token = source.public_image_token || item.public_image_token;
    if (!token) throw Error("PingCode 未返回图片预览授权");
    const url = new URL(src);
    url.searchParams.set("token", token);
    bytes = await fetchBytes(url, limit);
  }
  const mimeType = imageType(bytes);
  if (!mimeType)
    throw Error("未获得可预览的 PNG、JPEG、GIF 或 WebP 图片，请核对图片权限");
  return {
    content: [{ type: "image", mimeType, data: bytes.toString("base64") }],
  };
}
export async function download({ key, attachment_id, comment_id }) {
  if (!downloadDir || !isAbsolute(downloadDir))
    throw Error("请配置绝对路径 PINGCODE_DOWNLOAD_DIR");
  const bytes = await file(
    await workitem(key),
    attachment_id,
    comment_id,
    25 * MiB,
  );
  const ext = imageType(bytes)?.split("/")[1] || "bin";
  await mkdir(downloadDir, { recursive: true, mode: 0o700 });
  const path = join(downloadDir, randomUUID() + "." + ext);
  await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
  return { path, size: bytes.length, attachment_id };
}
