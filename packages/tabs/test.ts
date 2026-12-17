import assert from "node:assert/strict";
import type { Flag } from "@nitrogen-browser/shared/model.ts";
import { container, stack } from "./index.ts";
import { destination, target, toggle, snapshot, restore, type PolicyTab } from "./policy.ts";
import { sweep, delay } from "./rest.ts";

assert.equal(stack("https://www.example.co.jp/x"), "example.co.jp");
assert.equal(stack("https://tani.github.io/a"), "tani.github.io");
const session = {
  fromPartition: (key: string) => ({
    key,
    setPermissionRequestHandler() {},
    setPermissionCheckHandler() {},
    on() {},
  }),
};
assert.equal(container(session, "private", () => {}).key, "temporary");
assert.equal(container(session, "work", () => {}).key, "persist:work");
const personal: PolicyTab = { u: "https://mail.google.com/mail/u/0/#inbox", c: "personal" };
const second = { ...personal },
  work: PolicyTab = { ...personal, c: "work" },
  temp: PolicyTab = { ...personal, c: "private" };
const list = [personal, second, work, temp];
for (const t of list) toggle(list, t, "app");
assert(!temp.persistent);
assert.equal(destination(work, "https://drive.google.com/"), "new");
assert.equal(destination(work, "https://mail.google.com.example.org/"), "new");
assert.equal(destination(work, "https://mail.google.com/mail/u/1/"), "current");
assert.equal(destination(temp, "https://drive.google.com/"), "current");
for (const u of [
  "file:///tmp/private",
  "javascript:alert(1)",
  "https://user:pass@example.org/",
  "bad",
])
  assert.equal(destination(work, u), "deny");
toggle(list, personal, "recycle");
assert.equal(target(list, "personal", work.u), personal);
assert.equal(target(list, "work", work.u), undefined);
assert.equal(target(list, "personal", "https://drive.google.com"), undefined);
toggle(list, second, "recycle");
assert(!personal.recycle);
const copies: PolicyTab[] = [];
restore(JSON.parse(JSON.stringify(snapshot(list))), (u, c, flags) =>
  copies.push({ u, c, ...flags }),
);
assert.equal(copies.length, 3);
assert(copies[1].recycle && copies[1].protected && copies[1].locked);
const fake = {
  sleepEnabled: true,
  owner: { contentView: { removeChildView() {} } },
  v: {
    webContents: {
      isDestroyed: () => false,
      isCurrentlyAudible: () => false,
      isBeingCaptured: () => false,
      isLoadingMainFrame: () => false,
      navigationHistory: { length: () => 1, getAllEntries: () => [], getActiveIndex: () => 0 },
      close() {},
    },
  },
};
assert(!sweep([{ ...fake, video: "pip", hiddenAt: 0 }], delay + 1));
assert(!sweep([fake], 0));
assert(!sweep([fake], delay - 1));
fake.sleepEnabled = false;
assert(!sweep([fake], delay + 1));
fake.sleepEnabled = true;
assert(!sweep([fake], delay + 10));
assert(sweep([fake], delay * 2 + 10));
assert.equal(fake.v, null);
const old: Record<Flag, boolean>[] = [];
restore([{ u: personal.u, c: "personal" }], (u, c, flags) => old.push(flags));
assert(old[0].sleepEnabled);
work.sleepEnabled = false;
restore(snapshot([work]), (u, c, flags) => assert.equal(flags.sleepEnabled, false));
