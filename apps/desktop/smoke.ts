import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { Request, type ElectronBlocker } from "@ghostery/adblocker-electron";
import type { LiveTab, ShellWindow } from "@nitrogen-browser/tabs";
import { session } from "electron";
import * as scripts from "./smoke/scripts.ts";
import * as tabChecks from "./smoke/tabs.ts";
import type { Library } from "./types.ts";

export interface SmokeContext {
  win: ShellWindow;
  open: (url: string, container: LiveTab["c"]) => LiveTab;
  tabs: LiveTab[];
  db: Library;
  js: (code: string) => Promise<unknown>;
  pause: () => Promise<void>;
}

const pause = () => wait(220);

export default async function smoke(
  win: ShellWindow,
  open: SmokeContext["open"],
  tabs: LiveTab[],
  db: Library,
  engine: ElectronBlocker,
) {
  const js: SmokeContext["js"] = (code) => win.webContents.executeJavaScript(code);
  const ctx = { win, open, tabs, db, js, pause };
  await shell(js);
  await scripts.editor(ctx);
  adBlocker(engine);
  const [personal, work] = await testPages(ctx);
  await tabChecks.contextMenu(ctx, personal);
  const { mail, other } = await tabChecks.navigation(ctx, personal, work);
  const { extra, wc } = await tabChecks.windows(ctx, mail, work);
  await tabChecks.rest(ctx, mail, work, other, extra, wc);
  console.log("UI smoke OK");
}

async function shell(js: SmokeContext["js"]) {
  await wait(350);
  assert(await js("document.querySelector('nav').textContent.includes('履歴')"));
  assert(
    await js(
      "document.querySelector('header canvas').width > 0 && document.activeElement.matches('#address input')",
    ),
  );
  for (const checked of [false, true]) {
    await js("document.querySelector('footer [role=switch]').click()");
    await pause();
    assert.equal(await js("document.querySelector('footer [role=switch]').checked"), checked);
  }
  await js("document.querySelector('nav button').click()");
  await js("new Promise(resolve => requestAnimationFrame(()=>resolve(true)))");
  assert(
    await js(
      "!document.querySelector('header canvas') && document.querySelector('main h1').textContent === 'ブックマーク'",
    ),
  );
  await js("document.querySelector('[aria-label=\"新しいタブ\"]').click()");
  await wait(150);
  assert(
    await js(
      "document.activeElement.matches('#address input') && document.querySelector('header button[type=submit]').form.id === 'address'",
    ),
  );
  console.log("Start page OK");
  await js(`document.querySelector('nav button:nth-child(2)').click()`);
  await js(
    `const field=document.querySelector('input[name=url]'); field.value='https://example.org/feed'; field.form.requestSubmit()`,
  );
  await wait(350);
  assert.equal(await js("document.querySelector('#items button').textContent"), "Demo");
}

function adBlocker(engine: ElectronBlocker) {
  assert(
    engine.match(
      Request.fromRawDetails({
        url: "https://doubleclick.net/ads.js",
        sourceUrl: "https://example.org",
        type: "script",
      }),
    ).match,
  );
}

function servePages() {
  for (const c of ["personal", "work"])
    session.fromPartition("persist:" + c).protocol.handle("https", (req) =>
      req.url.endsWith(".svg")
        ? new Response(
            '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8" fill="' +
              (req.url.endsWith("blue.svg") ? "blue" : "red") +
              '"/></svg>',
            { headers: { "Content-Type": "image/svg+xml" } },
          )
        : new Response(
            req.url.endsWith("/empty")
              ? "<body>local</body>"
              : '<html><link rel="icon" href="/red.svg"><body>local</body></html>',
            {
              headers: { "Content-Type": "text/html" },
            },
          ),
    );
}

async function testPages(ctx: SmokeContext) {
  const { js, open } = ctx;
  const server = createServer((req, res) => {
    res.end(req.url === "/lib" ? "const libValue=42" : req.url === "/resource" ? "文字" : "ok");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert(address && typeof address !== "string");
    const origin = `http://127.0.0.1:${address.port}`;
    await scripts.install(js, origin);
    servePages();
    const a = open("https://example.org", "personal"),
      b = open("https://example.org", "work");
    await wait(750);
    await scripts.verify(ctx, a, b);
    if (process.env.NITROGEN_BROWSER_TEST_TRANSLATE === "1") await translation(js, b);
    await tabChecks.favicon(ctx, a, b);
    assert(b.v);
    const bounds = b.v.getBounds();
    await js(`document.querySelector('[aria-label="サイドバーを隠す"]').click()`);
    await pause();
    assert.equal(b.v.getBounds().x, 0);
    assert.equal(b.v.getBounds().width, ctx.win.getContentSize()[0]);
    await js(`document.querySelector('[aria-label="サイドバーを表示"]').click()`);
    await pause();
    assert.deepEqual(b.v.getBounds(), bounds);
    await scripts.verifyAfterReload(ctx, a);
    return [a, b] as const;
  } finally {
    server.close();
  }
}

async function translation(js: SmokeContext["js"], b: LiveTab) {
  assert(b.v);
  const { webContents } = b.v;
  const guest = (code: string) => webContents.executeJavaScript(code);
  await guest(
    `document.body.innerHTML='<p>The meeting has been moved to next Monday.</p><code>Call me</code><div contenteditable>My draft</div><p>Good morning!</p>';true`,
  );
  const toggle = () => js("document.querySelector('[aria-label=\"ページ翻訳\"]').click()");
  await toggle();
  for (let n = 0; n < 400 && b.translation !== "原文"; n++) await pause();
  const output = await guest("document.body.innerText");
  console.log("PLaMo", b.translation, output);
  assert.equal(b.translation, "原文");
  assert.match(output, /月曜/);
  assert.match(output, /Call me/);
  assert.match(output, /My draft/);
  await guest('document.querySelector("p:last-child").textContent="Changed";true');
  await toggle();
  await pause();
  assert.equal(
    await guest('document.querySelector("p").textContent'),
    "The meeting has been moved to next Monday.",
  );
  assert.equal(await guest('document.querySelector("p:last-child").textContent'), "Changed");
  await toggle();
  await pause();
  await toggle();
  await pause();
  assert.equal(b.translation, undefined);
  await guest('document.body.textContent="local";true');
  console.log("Translation and restore OK");
}
