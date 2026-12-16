import fs from "node:fs";
import { ElectronBlocker } from "@ghostery/adblocker-electron";

export let engine = ElectronBlocker.parse(
  [
    "doubleclick.net",
    "googlesyndication.com",
    "google-analytics.com",
    "googletagmanager.com",
    "adservice.google.com",
    "adnxs.com",
    "taboola.com",
    "outbrain.com",
    "amazon-adsystem.com",
    "adsrvr.org",
    "scorecardresearch.com",
    "hotjar.com",
    "criteo.com",
    "connect.facebook.net",
  ]
    .map((x) => "||" + x + "^")
    .join("\n"),
);

export async function update(cache: string, ready: () => void) {
  try {
    if (fs.existsSync(cache)) {
      engine = ElectronBlocker.deserialize(fs.readFileSync(cache));

      ready();
    }
    if (!fs.existsSync(cache) || Date.now() - fs.statSync(cache).mtimeMs > 86400000) {
      const full = await ElectronBlocker.fromPrebuiltFull(async (u) => {
        const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw Error(String(r.status));
        return r;
      });
      fs.writeFileSync(cache, full.serialize());
      engine = full;

      ready();
    }
  } catch (e) {
    console.warn(e instanceof Error ? e.message : e);
  }
}
