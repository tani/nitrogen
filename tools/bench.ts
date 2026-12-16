import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { app, session } from "electron";
import type smoke from "../apps/desktop/smoke.ts";

const bench: typeof smoke = async (win, open) => {
  session
    .fromPartition("persist:work")
    .protocol.handle(
      "https",
      () =>
        new Response(
          "<title>Fixture</title><body>" + "<p>sample row 123</p>".repeat(300) + "</body>",
          { headers: { "Content-Type": "text/html" } },
        ),
    );
  async function sample(label: string) {
    await wait(2400);
    const metrics = app.getAppMetrics();
    let rss = 0,
      pss = 0;
    for (const { pid } of metrics) {
      const text = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8");
      const resident = text.match(/^Rss:\s+(\d+)/m);
      const proportional = text.match(/^Pss:\s+(\d+)/m);
      assert(resident && proportional, `Missing memory metrics for PID ${pid}`);
      rss += Number(resident[1]);
      pss += Number(proportional[1]);
    }
    console.log("BENCH", label, metrics.length, rss, pss);
  }
  await sample("home");
  for (let i = 0; i < 10; i++) {
    const t = open("https://site" + i + ".example/", "work");
    assert(t.v);
    await once(t.v.webContents, "did-finish-load");
    if (i < 3) await win.webContents.executeJavaScript(`host.run('policy',${t.id},'app')`);
    if (i === 2) await sample("three");
  }
  await sample("ten");
  if (process.argv.includes("--rest")) {
    await win.webContents.executeJavaScript("host.run('rest')");
    await sample("rest");
  }
};

export default bench;
