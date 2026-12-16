import assert from "node:assert/strict";
import test from "node:test";
import { read } from "./index.ts";

test("feed", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("<rss/>"));
  assert.equal(await read("example.org"), "<rss/>");
  await assert.rejects(read("file:///foo"));
});
