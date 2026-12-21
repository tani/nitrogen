import assert from "node:assert/strict";
import { read } from "./index.ts";

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    return new URL(request.url).pathname === "/feed"
      ? new Response("<rss/>")
      : new Response(null, { status: 404 });
  },
});
try {
  assert.equal(await read(`${server.url.origin}/feed`), "<rss/>");
  await assert.rejects(read(server.url.origin), /HTTP 404/);
  await assert.rejects(read("file:///foo"));
} finally {
  await server.stop(true);
}
