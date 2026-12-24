import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
test("正文、评论配图、评论附件与受限下载", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "pingcode-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  Object.assign(process.env, {
    PINGCODE_DOWNLOAD_DIR: dir,
    PINGCODE_AUTH: "personal",
    PINGCODE_TOKEN: "demo",
    PINGCODE_ALLOW_WRITE: "true",
  });
  const { describe, readImage, download } = await import("./media.mjs");
  const { postComment } = await import("./api.mjs");
  const html =
    '<img src="https://example.org/foo"><img src="https://atlas.pingcode.com/files/public/first"><img src="https://atlas.pingcode.com/files/public/second">';
  const item = { id: "item", description: html, public_image_token: "preview" };
  assert.deepEqual(describe(item).inline_images, [{ index: 1 }, { index: 2 }]);
  assert.ok(!("public_image_token" in describe(item)));
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  let next = "https://bucket.cos.ap-shanghai.myqcloud.com/file";
  let posts = 0;
  t.mock.method(globalThis, "fetch", async (input, opts) => {
    const u = new URL(input);
    if (u.hostname === "open.pingcode.com") {
      assert.equal(opts.headers.Authorization, "Bearer demo");
      if (u.pathname.endsWith("/workitems/item")) return Response.json(item);
      assert.equal(
        u.searchParams.get("principal_id") ||
          JSON.parse(opts.body).principal_id,
        "item",
      );
      if (u.pathname.endsWith("/comments/c"))
        return Response.json({ id: "c", content: html });
      if (u.pathname.endsWith("/comments")) {
        posts++;
        assert.equal(opts.method, "POST");
        assert.deepEqual(JSON.parse(opts.body), {
          principal_type: "workitem",
          principal_id: "item",
          content: "测试",
          reply_comment_id: "c",
        });
        return Response.json({ id: "new" });
      }
      assert.equal(u.searchParams.get("comment_id"), "c");
      return Response.json({
        id: "file",
        type: "file",
        title: "../untrusted",
        download_url: next,
      });
    }
    assert.equal(opts.headers, undefined);
    assert.equal(opts.redirect, "manual");
    if (u.hostname === "atlas.pingcode.com") {
      assert.equal(u.pathname, "/files/public/second");
      assert.equal(u.searchParams.get("token"), "preview");
      return Response.redirect(next);
    }
    assert.equal(u.hostname, "bucket.cos.ap-shanghai.myqcloud.com");
    return new Response(png);
  });
  const base = { key: "item", index: 2 };
  const file = { key: "item", comment_id: "c", attachment_id: "file" };
  for (const args of [base, { ...base, comment_id: "c" }, file]) {
    const r = await readImage(args);
    assert.deepEqual(r.content, [
      { type: "image", data: png.toString("base64"), mimeType: "image/png" },
    ]);
  }
  const { path } = await download(file);
  assert.equal(dirname(path), dir);
  assert.deepEqual(await readFile(path), png);
  await assert.rejects(readImage({ ...base, index: 3 }), /找不到/);
  next = "https://example.org/redirect";
  await assert.rejects(readImage(base), /不支持/);
  assert.equal((await postComment("item", "测试", "c")).id, "new");
  assert.equal(posts, 1);
});
