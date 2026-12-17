import { url } from "@nitrogen-browser/shared";
import type { Flag, Tab } from "@nitrogen-browser/shared/model.ts";

export type PolicyTab = Pick<Tab, "u" | "c"> & Partial<Record<Flag, boolean>>;
export type SavedTab = Omit<PolicyTab, "persistent"> & { sleepEnabled: boolean };

export const host = (u: string) => new URL(u).hostname;
export function destination(t: PolicyTab, u: string) {
  const dest = URL.parse(u);
  if (!dest || !/^https?:$/.test(dest.protocol) || dest.username || dest.password) return "deny";
  return t.locked && host(t.u) !== dest.hostname ? "new" : "current";
}
export function target<T extends PolicyTab>(tabs: T[], c: string, u: string) {
  return tabs.find((t) => t.c === c && t.recycle && host(t.u) === host(u));
}
const flags: readonly (Flag | "app")[] = [
  "locked",
  "protected",
  "persistent",
  "recycle",
  "sleepEnabled",
  "app",
];
function isFlag(key: unknown): key is Flag | "app" {
  return flags.some((flag) => key === flag);
}

export function toggle(tabs: PolicyTab[], t: PolicyTab | undefined, key: unknown) {
  if (!t || !isFlag(key)) return;
  if (t.c === "private" && ["persistent", "app"].includes(key)) return;
  if (key === "app") {
    const enable = !(t.locked && t.protected && t.persistent);
    t.locked = t.protected = t.persistent = enable;
  } else if (key === "recycle" && !t.recycle) {
    for (const other of tabs)
      if (other.c === t.c && host(other.u) === host(t.u)) other.recycle = other === t;
  } else t[key] = !t[key];
}
export function snapshot(tabs: PolicyTab[]): SavedTab[] {
  return tabs
    .filter((t) => t.persistent && t.c !== "private")
    .map(({ u, c, locked, protected: guard, recycle, sleepEnabled }) => ({
      u,
      c,
      locked,
      protected: guard,
      recycle,
      sleepEnabled: sleepEnabled !== false,
    }));
}
export function restore(
  records: unknown,
  create: (u: string, c: "personal" | "work", flags: Record<Flag, boolean>) => void,
) {
  if (!Array.isArray(records)) return;
  for (const entry of records) {
    if (!entry || !["personal", "work"].includes(entry.c) || typeof entry.u !== "string") continue;
    let u;
    try {
      u = url(entry.u);
    } catch {
      continue;
    }
    create(u, entry.c, {
      locked: !!entry.locked,
      protected: !!entry.protected,
      recycle: !!entry.recycle,
      persistent: true,
      sleepEnabled: entry.sleepEnabled !== false,
    });
  }
}
