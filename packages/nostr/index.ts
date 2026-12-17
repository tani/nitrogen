import * as n from "nostr-tools";
import { url } from "@nitrogen-browser/shared";
import type { State } from "@nitrogen-browser/shared/model.ts";
import { checkedBindings } from "@nitrogen-browser/shared/commands.ts";
import { restore, type SavedTab } from "@nitrogen-browser/tabs/policy.ts";

const tag = "sumi/v1";

// Missing sections in a v1 event mean "leave the local setting alone", not "reset".
export interface Snapshot extends Pick<State, "books" | "scripts" | "bindings"> {
  feeds?: string[];
  savedTabs?: SavedTab[];
}

// Whitelist fields in both directions: never serialize local script IDs, private tabs or page state.
function snapshot(data: Snapshot): Snapshot {
  const result: Snapshot = {
    books: data.books.map(url),
    scripts: data.scripts.map((s) => ({
      name: String(s.name),
      pattern: String(s.pattern),
      code: String(s.code),
      enabled: false,
    })),
  };
  if (data.feeds !== undefined) result.feeds = [...new Set(data.feeds.map(url))];
  if (data.savedTabs !== undefined) {
    const saved: SavedTab[] = [];
    const records = data.savedTabs.filter((t) => t.c !== "private");
    restore(records, (u, c, { locked, protected: guard, recycle, sleepEnabled }) => {
      saved.push({ u, c, locked, protected: guard, recycle, sleepEnabled });
    });
    if (saved.length !== records.length) throw Error("復元タブのデータが不正です。");
    result.savedTabs = saved;
  }
  if (data.bindings !== undefined)
    result.bindings = checkedBindings(data.bindings, process.platform === "darwin");
  return result;
}

export interface Wallet {
  secret: n.nip19.NSec;
  pub: string;
  filter: n.Filter;
  sign(event: n.EventTemplate): n.VerifiedEvent;
  pack(data: Snapshot): n.VerifiedEvent;
  unpack(event: n.Event): Snapshot;
}

export function wallet(key?: string): Wallet {
  const decoded = key ? n.nip19.decode(key) : undefined;
  if (decoded && decoded.type !== "nsec") throw Error("nsec only");
  const sk = decoded?.data ?? n.generateSecretKey();
  const pub = n.getPublicKey(sk),
    k = n.nip44.getConversationKey(sk, pub);
  const filter = { authors: [pub], kinds: [30078], "#d": [tag], limit: 1 };
  return {
    secret: n.nip19.nsecEncode(sk),
    pub,
    filter,
    sign: (e) => n.finalizeEvent(e, sk),
    pack: (data) =>
      n.finalizeEvent(
        {
          kind: 30078,
          created_at: Math.floor(Date.now() / 1000),
          tags: [["d", tag]],
          content: n.nip44.encrypt(JSON.stringify(snapshot(data)), k),
        },
        sk,
      ),
    unpack: (e) => {
      if (
        !n.verifyEvent(e) ||
        e.pubkey !== pub ||
        e.kind !== 30078 ||
        e.tags.find((t) => t[0] == "d")?.[1] !== tag
      )
        throw Error("Invalid snapshot");
      return snapshot(JSON.parse(n.nip44.decrypt(e.content, k)));
    },
  };
}

export function sync(w: Wallet, relay: string, data: Snapshot): Promise<string>;
export function sync(w: Wallet, relay: string, data: null): Promise<Snapshot>;
export async function sync(w: Wallet, relay: string, data: Snapshot | null) {
  if (new URL(relay).protocol !== "wss:") throw Error("wss:// only");
  const r = await n.Relay.connect(relay);
  let timer: NodeJS.Timeout | undefined;
  try {
    if (data) return await r.publish(w.pack(data));
    const { promise, resolve, reject } = Promise.withResolvers<n.Event | undefined>();
    let last: n.Event | undefined;
    timer = setTimeout(() => reject(Error("Timeout")), 12000);
    r.subscribe([w.filter], {
      onevent(e) {
        if (!last || last.created_at < e.created_at) last = e;
      },
      oneose() {
        resolve(last);
      },
    });
    const event = await promise;
    if (!event) throw Error("保存データなし");
    return w.unpack(event);
  } finally {
    clearTimeout(timer);
    r.close();
  }
}
