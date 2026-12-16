import { app } from "electron";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";

const site = process.argv[2];
const created = once(app, "browser-window-created");
await import("../../dist/main.mjs");

async function scenario() {
  const [, win] = await created;
  await once(win.webContents, "did-finish-load");
  const run = (...args) =>
    win.webContents.executeJavaScript(`host.run(...${JSON.stringify(args)})`);
  const guest = () => win.current.v.webContents;
  const history = () =>
    guest()
      .navigationHistory.getAllEntries()
      .map((e) => new URL(e.url).pathname);
  const account = () => guest().executeJavaScript("document.body.dataset.cookie");
  async function navigate(path, ...command) {
    await run(...command);
    const wc = guest();
    const deadline = Date.now() + 3000;
    while (wc.isLoadingMainFrame() || wc.getURL() !== site + path) {
      if (Date.now() > deadline) throw Error(`Expected ${path}, got ${wc.getURL()}`);
      await wait(20);
    }
    return wc.getURL();
  }

  await navigate("/login/work", "new", site + "/login/work", "work");
  const work = win.current;
  await run("policy", work.id, "recycle");
  await navigate("/inbox", "go", site + "/inbox", "work");
  await navigate("/old", "go", site + "/old", "work");
  await navigate("/login/private", "new", site + "/login/private", "private");
  const temp = win.current;
  await navigate("/private", "go", site + "/private", "private");
  await run("rest");
  const asleep = [!work.v];
  await navigate("/old", "show", work.id);
  const selected = history(),
    accounts = [await account()];
  await navigate("/inbox", "back");
  await run("rest");
  await navigate("/private", "show", temp.id);
  accounts.push(await account());
  await run("rest");
  asleep.push(!work.v);
  await navigate("/new", "new", site + "/new", "work");
  const reused = history();
  accounts.push(await account());
  const back = await navigate("/inbox", "back");
  const forward = await navigate("/new", "forward");
  console.log(JSON.stringify({ asleep, selected, reused, accounts, back, forward }));
  app.quit();
}

scenario().catch((error) => {
  console.error(error);
  app.exit(1);
});
