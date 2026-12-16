import assert from "node:assert/strict";
import type { Event } from "nostr-tools";
import { wallet } from "./index.ts";

const w = wallet(),
  d = {
    books: ["https://example.org/"],
    scripts: [{ name: "test", pattern: "*://*/*", code: "secret-code", enabled: true }],
  };
const e = w.pack(d);
assert(!e.content.includes("secret-code"));
const copy = (x: Event): Event => JSON.parse(JSON.stringify(x));
const back = wallet(w.secret).unpack(copy(e));
assert.deepEqual(back.books, d.books);
assert.equal(back.scripts[0].enabled, false);
assert.equal(back.scripts[0].code, "secret-code");
assert.throws(() => wallet().unpack(copy(e)));
assert.throws(() => w.unpack({ ...copy(e), content: "forged" }));
