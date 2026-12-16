import assert from "node:assert/strict";
import { nip19, nip44, type Event } from "nostr-tools";
import { wallet, type Snapshot } from "./index.ts";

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

// Older events lack the new sections. Explicit empty sections, in contrast, reset them.
assert.deepEqual(back, { books: d.books, scripts: [{ ...d.scripts[0], enabled: false }] });
const clear = { feeds: [], savedTabs: [], bindings: {} };
assert.deepEqual(w.unpack(copy(w.pack({ ...d, ...clear }))), { ...back, ...clear });

const tab = {
  u: "https://example.org/app?q=private#items",
  c: "work",
  locked: true,
  protected: true,
  recycle: true,
  sleepEnabled: false,
} as const;
const extra: Snapshot = {
  ...d,
  feeds: ["https://example.org/rss"],
  savedTabs: [tab, { ...tab, c: "private", u: "https://temporary.test/" }],
  bindings: { find: "F7", zoomIn: "", findEnter: "Shift+Enter", findBack: "Enter" },
};
const event = copy(w.pack(extra));
const decoded = nip19.decode(w.secret);
assert(decoded.type === "nsec");
const cipher = nip44.getConversationKey(decoded.data, w.pub);
const payload = JSON.parse(nip44.decrypt(event.content, cipher));
assert.deepEqual(payload.savedTabs, [tab]);
const restored = wallet(w.secret).unpack(event);
assert.deepEqual(restored, {
  ...back,
  feeds: extra.feeds,
  savedTabs: [tab],
  bindings: extra.bindings,
});

function receive(fields: object) {
  const content = nip44.encrypt(JSON.stringify({ ...d, ...fields }), cipher);
  return w.unpack(copy(w.sign({ kind: e.kind, created_at: e.created_at, tags: e.tags, content })));
}
assert.deepEqual(receive({ savedTabs: extra.savedTabs }).savedTabs, [tab]);
assert.deepEqual(
  receive({ feeds: ["https://example.org", "https://example.org/"] }).feeds,
  d.books,
);
assert.throws(() => receive({ feeds: ["file:///etc/passwd"] }));
assert.throws(() => receive({ savedTabs: [{ ...tab, u: "https://user:pwd@example.org/" }] }));
assert.throws(() => receive({ bindings: { find: "A" } }));
assert.throws(() => receive({ bindings: { find: "Cmd+Invalid" } }));
assert.throws(() => receive({ bindings: { find: "F8", address: "F8" } }));
assert.throws(() => receive({ bindings: { find: "Ctrl+Tab" } }));
