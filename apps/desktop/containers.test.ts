import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import electron from "electron";
import { _electron, type ElectronApplication, type JSHandle, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { MenuAction, Tab } from "@nitrogen-browser/shared/model";
import type { ShellWindow } from "@nitrogen-browser/tabs";
import { shareableURL } from "@nitrogen-browser/shared";

// The page reports the HttpOnly cookie the server actually received, independently of the shell.
let site: string, other: string;
let offline = false;
const userscript = `// ==UserScript==
 // @name 読書モード
 // @version 1.2
 // @match http://127.0.0.1/*
 // @grant GM_addStyle
 // ==/UserScript==
document.body.dataset.reader = "enabled";`;
const server = createServer((req, res) => {
  const path = req.url!;
  if (path === "/offline" && offline) {
    res.destroy();
    return;
  }
  if (path === "/landing") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><title>Landing</title>
      <a id="start" href="${site}/login-page?from=landing#start" target="_blank" rel="noreferrer"><span>今すぐはじめる</span></a>
      <a id="paper" href="/paper" target="_blank" rel="noopener">論文</a>
      <button id="contact" onclick="window.open('${site}/contact', '_blank'); window.open('/extra')">お問い合わせ</button>
      <button id="faq" onclick="this.setAttribute('aria-expanded', 'true')">FAQ</button>
      <a id="unsafe" target="_blank" href="file:///invalid">外部ファイル</a>
      <form method="post" target="_blank" action="/submit"><button id="submit">送信</button></form>`);
    return;
  }
  if (path === "/scripts") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(`<a id="install" href="/reader.user.js?v=1">Install</a>
      <a id="external" target="_blank" href="/file.user.js">Install in new tab</a>`);
    return;
  }
  if (path === "/file.user.js") {
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename=reader.user.js",
    });
    res.end(userscript);
    return;
  }
  if (path === "/reader.user.js?v=1" || path === "/plain.js" || path === "/invalid.user.js") {
    res.writeHead(200, { "Content-Type": "application/javascript" });
    res.end(
      path === "/invalid.user.js" ? userscript.replace("GM_addStyle", "GM_unknown") : userscript,
    );
    return;
  }
  if (path === "/magazine") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><title>旅行記</title><base href="/news/">
      <link rel="alternate" type="application/rss+xml" href="feed" title="新着記事">
      <link rel="alternate" type="application/rss+xml" href="/news/feed">
      <link rel="alternate" type="application/rss+xml" href="file:///bad">
      <link rel="alternate" type="application/rss+xml" href="https://user:secret@example.org/feed">
      <a id="feed" href="feed">RSS</a>`);
    return;
  }
  if (path === "/news/feed" || path === "/news/xml") {
    res.writeHead(200, {
      "Content-Type": path.endsWith("xml") ? "application/xml" : "application/rss+xml",
    });
    res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>新着記事</title>
      <item><title>東京の桜</title><link>/sakura</link></item></channel></rss>`);
    return;
  }
  if (path === "/atom" || path === "/not-feed") {
    res.writeHead(200, { "Content-Type": "application/atom+xml; charset=utf-8" });
    res.end(
      path === "/atom"
        ? `<feed xmlns="http://www.w3.org/2005/Atom"><title>週報</title><entry><title>夏の便り</title></entry></feed>`
        : "<sitemap/>",
    );
    return;
  }
  if (path === "/loading") {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.write("<title>Loading</title><p>Loading…</p>");
    return;
  }
  if (path === "/file" || path === "/large") {
    const file = "Nitrogen Browser";
    res.writeHead(200, {
      "Content-Disposition": `attachment; filename="${path.slice(1)}.txt"`,
      "Content-Type": "application/octet-stream",
      "Content-Length": path === "/file" ? Buffer.byteLength(file) : 1_000_000,
    });
    if (path === "/file") res.end(file);
    else res.write(Buffer.alloc(65536));
    return;
  }
  const account = req.headers.cookie?.match(/account=(\w+)/)?.[1] ?? "anonymous";
  const login = path.match(/^\/login\/(personal|work|private)$/)?.[1];
  if (path === "/redirect") {
    res.writeHead(302, { Location: site + "/redirected" }).end();
    return;
  }
  if (login) res.setHeader("Set-Cookie", `account=${login}; HttpOnly; Max-Age=3600; Path=/`);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(`<!doctype html><title>${path}</title>
    <body data-cookie="${account}" data-method="${req.method}">
    <ins class="adsbygoogle">ad</ins>
    ${path === "/find" ? "<p>東京 京都 東京 大阪 東京</p>" : ""}
    ${
      path === "/video"
        ? `<video id="movie" width="320" height="180" muted autoplay playsinline></video>
      <script>
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const movie = document.querySelector("video");
        movie.srcObject = canvas.captureStream(10);
        function draw() {
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          requestAnimationFrame(draw);
        }
        draw();
      </script>`
        : ""
    }
    ${login ? `<script>localStorage.account='${login}'</script>` : ""}
    <a id="link" href="${site}/link">link</a>
    <a id="popup" href="${site}/popup" target="_blank">popup</a>
    <a id="redirect" href="/redirect">redirect</a>
    <form method="post" action="${site}/post"><button id="post">post</button></form>`);
});

beforeAll(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("Missing HTTP listener");
  site = `http://127.0.0.1:${address.port}`;
  other = `http://localhost:${address.port}`;
});
afterAll(() => {
  server.close();
});

let profile: string;
beforeEach(async () => {
  profile = await mkdtemp(join(await realpath(tmpdir()), "nitrogen-browser-containers-"));
});
afterEach(async () => {
  await rm(profile, { recursive: true, force: true });
});
function switches() {
  const headless =
    process.platform === "linux" && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
  return [
    `--user-data-dir=${profile}`,
    ...(headless ? ["--ozone-platform=headless", "--disable-gpu"] : []),
  ];
}

// Playwright's focus emulation marks guests as captured, which correctly prevents sleep.
test("休止からの選択復帰は全履歴を保ち、別URLでの再利用は進む履歴だけを置き換える", async () => {
  if (typeof electron !== "string") throw Error("Run with bun test outside Electron");
  const { stdout } = await promisify(execFile)(
    electron,
    [join(import.meta.dirname, "sleep.mjs"), site, ...switches()],
    { timeout: 12000 },
  );
  const result = JSON.parse(stdout);
  expect(result.asleep).toEqual([true, true]);
  expect(result.selected).toEqual(["/login/work", "/inbox", "/old"]);
  expect(result.reused).toEqual(["/login/work", "/inbox", "/new"]);
  expect(result.back).toBe(site + "/inbox");
  expect(result.forward).toBe(site + "/new");
  expect(result.accounts).toEqual(["work", "private", "work"]);
});

test("共有するリンクは認証情報なしの HTTP(S) に限り、クエリとフラグメントを保持する", () => {
  const url = "https://example.org/a?b=1#part";
  expect(shareableURL(url)).toBe(url);
  for (const value of [
    "https://user:secret@example.org/",
    "file:///tmp/x",
    "javascript:alert(1)",
    "",
  ]) {
    expect(shareableURL(value)).toBeUndefined();
  }
});

describe("Electron", () => {
  let app: ElectronApplication, page: Page, win: JSHandle<ShellWindow>;
  async function launch(...flags: string[]) {
    app = await _electron.launch({
      args: [resolve(import.meta.dirname, "../.."), ...switches(), ...flags],
    });
    app.context().setDefaultTimeout(4000);
    expect(await app.evaluate(({ app }) => app.getPath("userData"))).toBe(profile);
    page = await app.firstWindow();
    win = await app.browserWindow(page);
    await page.locator("#address input").waitFor();
  }
  afterEach(async () => {
    await app?.close();
  });

  async function run(...args: Parameters<Window["host"]["run"]>) {
    await page.evaluate((args) => window.host.run(...args), args);
  }
  async function menu(action: MenuAction) {
    await app.evaluate(({ BrowserWindow, Menu }, action) => {
      const shell = BrowserWindow.getAllWindows()[0];
      const item = Menu.getApplicationMenu()?.getMenuItemById(action);
      if (process.platform === "darwin") item!.click(undefined, shell, {});
      else shell.webContents.send("menu", action);
    }, action);
  }
  async function enter(url: string) {
    const input = page.locator("#address input");
    await input.fill(url);
    await input.press("Enter");
  }
  async function current(url: string, container: Tab["c"], shell = page) {
    const handle = shell === page ? win : await app.browserWindow(shell);
    await expect
      .poll(
        async () => {
          const guest = await handle.evaluate((w: ShellWindow) => {
            const wc = w.current?.v?.webContents;
            return wc && !wc.isLoadingMainFrame() && wc.getURL();
          });
          return [
            guest,
            await shell.locator("#address input").inputValue(),
            await shell.locator("#address select").inputValue(),
          ];
        },
        { timeout: 4000 },
      )
      .toEqual([url, url, container]);
    return handle.evaluate((w: ShellWindow) => w.current!.id);
  }
  async function open(path: string, container: Tab["c"], origin = site) {
    await run("new", origin + path, container);
    return current(origin + path, container);
  }
  function guest(code: string) {
    return win.evaluate((w, code) => w.current!.v!.webContents.executeJavaScript(code), code);
  }
  async function clickGuest(id: string) {
    await win.evaluate(async (w, id) => {
      const wc = w.current!.v!.webContents;
      const { x, y } = await wc.executeJavaScript(
        `document.getElementById('${id}').getBoundingClientRect().toJSON()`,
      );
      wc.focus();
      for (const type of ["mouseDown", "mouseUp"] as const)
        wc.sendInputEvent({
          type,
          x: Math.round(x) + 2,
          y: Math.round(y) + 2,
          button: "left",
          clickCount: 1,
        });
    }, id);
  }
  async function account(name: string) {
    expect(await guest("[document.body.dataset.cookie,localStorage.getItem('account')]")).toEqual([
      name,
      name === "anonymous" ? null : name,
    ]);
  }
  async function login(c: Tab["c"]) {
    const id = await open(`/login/${c}`, c);
    expect(await guest("document.body.dataset.cookie")).toBe("anonymous");
    await enter(site + "/inbox");
    await current(site + "/inbox", c);
    await account(c);
    return id;
  }

  test("拡張なしでも閲覧でき、無効な機能は UI と IPC のどちらからも起動しない", async () => {
    await launch("--disable-nitrogen-browser-extensions");
    expect(await page.locator("nav, header canvas, #address select, footer").count()).toBe(0);
    await enter(site + "/core");
    await page.getByRole("button", { name: "/core", exact: true }).waitFor();
    expect(await guest("[location.href, typeof window.host, typeof window.nostr]")).toEqual([
      site + "/core",
      "undefined",
      "undefined",
    ]);
    expect(
      await win.evaluate(
        (w) => w.current!.v!.webContents.session.extensions.getAllExtensions().length,
      ),
    ).toBe(0);
    await expect(run("book")).rejects.toThrow("Unavailable command");
    await expect(run("rest")).rejects.toThrow("Unavailable command");
    await expect(run("find", 1, "open")).rejects.toThrow("Unavailable command");
    await expect(run("share", 1, { x: 0, y: 0 })).rejects.toThrow("Unavailable command");
    await expect(run("pip", 1)).rejects.toThrow("Unavailable command");
    await expect(run("new", site, "work")).rejects.toThrow("Unavailable container");
    await expect(run("policy", 1, "persistent")).rejects.toThrow("Unavailable policy");
    await enter(site + "/next");
    await page.getByRole("button", { name: "/next", exact: true }).waitFor();
    await run("back");
    await page.getByRole("button", { name: "/core", exact: true }).waitFor();
  });

  test.runIf(process.platform === "darwin")(
    "スワイプはページ内の横スクロールを優先し、履歴を一度に1件だけ移動する",
    async () => {
      await launch("-AppleEnableSwipeNavigateWithScrolls", "YES");
      const id = await open("/start", "work");
      for (const path of ["/middle", "/end"]) {
        await enter(site + path);
        await current(site + path, "work");
      }
      async function wheel(deltaX: number, deltaY = 0) {
        await win.evaluate(
          (w, { deltaX, deltaY }) => {
            const wc = w.current!.v!.webContents;
            wc.focus();
            wc.sendInputEvent({
              type: "mouseWheel",
              x: 60,
              y: 60,
              deltaX,
              deltaY,
              hasPreciseScrollingDeltas: true,
              canScroll: true,
            });
          },
          { deltaX, deltaY },
        );
      }
      async function stay() {
        await guest("new Promise(resolve => setTimeout(resolve, 250))");
        expect(await current(site + "/end", "work")).toBe(id);
      }
      await guest(`document.body.innerHTML = '<div id="strip" style="overflow:auto;width:200px;height:120px"><div style="width:1200px">wide</div></div>';
      document.querySelector('#strip').scrollLeft = 400`);
      await wheel(160);
      await expect
        .poll(() => guest("document.querySelector('#strip').scrollLeft"))
        .toBeLessThan(400);
      await stay();
      await guest("document.body.replaceChildren()");
      await wheel(140, 260);
      await stay();
      await wheel(30);
      await stay();
      await guest(
        `window.addEventListener("wheel", e => e.preventDefault(), { passive: false, once: true })`,
      );
      await wheel(160);
      await stay();
      await guest(`window.dispatchEvent(new WheelEvent("wheel", { deltaX: -400 }))`);
      await stay();
      await wheel(65);
      await wheel(65);
      await wheel(180);
      expect(await current(site + "/middle", "work")).toBe(id);
      await wheel(-160);
      expect(await current(site + "/end", "work")).toBe(id);
      await win.evaluate((w) => w.emit("swipe", {}, "left"));
      await current(site + "/middle", "work");
      await win.evaluate((w) => w.emit("swipe", {}, "right"));
      await current(site + "/end", "work");
    },
  );

  test("一部無効時も非表示の仕事タブを保持し、広告ブロックなしでも常駐タブから別ホストを新規タブで開く", async () => {
    const file = join(profile, "library.json");
    const work = { c: "work", u: site + "/saved", protected: true };
    await writeFile(file, JSON.stringify({ books: [], scripts: [], feeds: [], savedTabs: [work] }));
    await launch(
      "--disable-nitrogen-browser-extensions=containers,adblock,rss,userscripts,tab-sleep",
    );
    expect(await page.locator("nav button").allTextContents()).toEqual([
      "ブックマーク",
      "Nostr",
      "履歴",
      "ダウンロード",
    ]);
    await expect(run("read", site)).rejects.toThrow("Unavailable command");
    await expect(run("pull", "wss://example.org")).rejects.toThrow("Unavailable command");
    expect(await win.evaluate((w) => w.current?.id)).toBeUndefined();
    await enter(site + "/safe");
    await page.getByRole("button", { name: "/safe", exact: true }).waitFor();
    const id = await win.evaluate((w) => w.current!.id);
    await run("policy", id, "app");
    await run("go", other + "/outside", "personal");
    await page.getByRole("button", { name: "/outside", exact: true }).waitFor();
    expect(await guest("location.href")).toBe(other + "/outside");
    expect(await win.evaluate((w) => w.current!.id)).not.toBe(id);
    await run("show", id);
    expect(await guest("location.href")).toBe(site + "/safe");
    expect(JSON.parse(await readFile(file, "utf8")).savedTabs).toContainEqual(work);
    await expect(run("policy", id, "sleepEnabled")).rejects.toThrow("Unavailable policy");
  });

  test("RSS の相対 URL をワンクリックで購読し、重複と危険な候補を除き、追加の Atom も選べる", async () => {
    await launch();
    const id = await open("/magazine", "work");
    const feed = site + "/news/feed";
    const choice = page.getByRole("combobox", { name: "購読するフィードを選択" });
    await page.getByRole("button", { name: "フィードを購読", exact: true }).click();
    await page.getByRole("button", { name: "フィードを購読中" }).waitFor();
    expect(await choice.count()).toBe(0);
    await run("subscribeFeed", id, feed);
    await run("subscribeFeed", id, site + "/unrelated");
    await guest(
      `document.head.insertAdjacentHTML("beforeend", '<link rel="alternate" type="application/atom+xml" href="/atom" title="週報">')`,
    );
    await choice.selectOption(site + "/atom");
    await current(site + "/magazine", "work");
    await enter(site + "/next");
    await current(site + "/next", "work");
    expect(await page.getByRole("button", { name: /フィードを購読/ }).count()).toBe(0);
    await menu("rss");
    await page.locator(`main button[title="${feed}"]`).click();
    await page.getByRole("button", { name: "東京の桜" }).waitFor();
    expect(JSON.parse(await readFile(join(profile, "library.json"), "utf8")).feeds).toEqual([
      feed,
      site + "/atom",
    ]);
  });

  test("フィードへのリンクはリーダーに URL を入力し、XML 表示、戻る、購読に対応する", async () => {
    await launch();
    const id = await open("/magazine", "personal");
    const prompt = page.getByRole("textbox", { name: "フィードの URL" });
    await clickGuest("feed");
    await prompt.waitFor();
    expect(await prompt.inputValue()).toBe(site + "/news/feed");
    await page.getByText("東京の桜", { exact: true }).waitFor();
    await page.getByRole("button", { name: "新着記事、個人", exact: true }).waitFor();
    expect(await current(site + "/news/feed", "personal")).toBe(id);
    const visible = () => win.evaluate((w) => w.current!.v!.getVisible());
    expect(await visible()).toBe(false);
    await page.getByRole("button", { name: "XML を表示" }).click();
    await expect.poll(visible).toBe(true);
    await run("back");
    await current(site + "/magazine", "personal");
    await page.getByRole("button", { name: "フィードを購読", exact: true }).waitFor();
    await clickGuest("feed");
    await prompt.waitFor();
    await open("/next", "work");
    expect(await visible()).toBe(true);
    await run("show", id);
    await prompt.waitFor();
    expect(await visible()).toBe(false);
    await page.getByRole("button", { name: "購読", exact: true }).click();
    await page.locator(`main button[title="${site}/news/feed"]`).waitFor();
    await open("/news/feed", "work");
    await page.getByRole("button", { name: "読む", exact: true }).waitFor();
    await enter(site + "/plain");
    await current(site + "/plain", "work");
    expect(await visible()).toBe(true);
  });

  test("XML と Atom を直接開いたときだけ確認し、通常の XML は元のページを表示する", async () => {
    await launch();
    for (const [path, title] of [
      ["/news/xml", "新着記事"],
      ["/atom", "週報"],
    ]) {
      await open(path, "private");
      await page.getByRole("heading", { name: title, exact: true }).waitFor();
      await page.getByRole("button", { name: "XML を表示" }).click();
    }
    await open("/not-feed", "personal");
    expect(await win.evaluate((w) => w.current!.v!.getVisible())).toBe(true);
    await menu("rss");
    await page.getByText("購読中のフィードはありません").waitFor();
  });

  test("RSS 無効時は検出・購読確認・登録を行わない", async () => {
    await launch("--disable-nitrogen-browser-extensions=rss");
    const id = await open("/magazine", "personal");
    expect(await page.getByRole("button", { name: /フィードを購読/ }).count()).toBe(0);
    await expect(run("subscribeFeed", id, site + "/news/feed")).rejects.toThrow(
      "Unavailable command",
    );
    await clickGuest("feed");
    await current(site + "/news/feed", "personal");
    expect(await win.evaluate((w) => w.current!.v!.getVisible())).toBe(true);
    expect(await guest("document.body.textContent")).toContain('<rss version="2.0"><channel>');
  });

  test("CSS 専用拡張は一時でも同じ表示を保ち、広告遮断の切替が次の読み込みに反映される", async () => {
    await launch();
    const styles = () =>
      guest(
        `[getComputedStyle(document.body, '::-webkit-scrollbar').width, getComputedStyle(document.querySelector('ins')).display]`,
      );
    for (const c of ["personal", "work", "private"] as const) {
      await open("/styles", c);
      await expect.poll(styles).toEqual(["11px", "none"]);
    }
    await run("shield");
    await open("/visible", "personal");
    expect(await styles()).toEqual(["11px", "inline"]);
    await run("shield");
    await open("/hidden", "work");
    await expect.poll(styles).toEqual(["11px", "none"]);
  });

  async function localExtension(extra = {}) {
    const dir = join(profile, "content");
    await mkdir(dir);
    await writeFile(
      join(dir, "manifest.json"),
      JSON.stringify({
        manifest_version: 3,
        name: "Local",
        version: "1",
        content_scripts: [{ matches: ["http://127.0.0.1/*"], js: ["page.js"] }],
        ...extra,
      }),
    );
    await writeFile(
      join(dir, "page.js"),
      `document.body.dataset.local = typeof window.host; window.localTest = true;`,
    );
    await launch(
      "--disable-nitrogen-browser-extensions=adblock",
      `--nitrogen-browser-chrome-extension=${dir}`,
    );
  }

  test("ユーザースクリプトのリンクから確認し、明示的な操作でだけ無効の状態で追加する", async () => {
    await launch();
    const id = await open("/scripts", "work");
    const install = page.getByRole("button", { name: "無効の状態で追加", exact: true });
    const stored = async () =>
      JSON.parse(await readFile(join(profile, "library.json"), "utf8")).scripts;
    await clickGuest("install");
    await install.waitFor();
    expect(await current(site + "/reader.user.js?v=1", "work")).toBe(id);
    await expect
      .poll(() => page.getByRole("textbox", { name: "名前" }).inputValue())
      .toBe("読書モード");
    expect(await page.getByRole("textbox", { name: "URL パターン" }).inputValue()).toBe(
      "http://127.0.0.1/*",
    );
    expect(await page.getByRole("textbox", { name: "JavaScript" }).textContent()).toBe(userscript);
    const stale = await win.evaluate((w) => w.current!.scriptPreview!);
    await page.getByRole("button", { name: "キャンセル", exact: true }).click();
    await expect.poll(() => win.evaluate((w) => w.current!.v!.getVisible())).toBe(true);
    expect(await guest("document.querySelector('pre').textContent")).toBe(userscript);
    await run("back");
    await current(site + "/scripts", "work");
    await clickGuest("external");
    await install.waitFor();
    const next = await current(site + "/file.user.js", "work");
    expect(next).not.toBe(id);
    await run("scriptPreview", stale, "install");
    expect(await stored()).toEqual([]);
    await run("show", id);
    await current(site + "/scripts", "work");
    await run("show", next);
    await install.click();
    await page.getByRole("switch", { name: "読書モード を有効化" }).waitFor();
    expect(await stored()).toEqual([
      { name: "読書モード", pattern: "http://127.0.0.1/*", code: userscript, enabled: false },
    ]);
    await open("/check", "personal");
    expect(await guest("document.body.dataset.reader")).toBeUndefined();
    await open("/reader.user.js?v=1", "personal");
    await page.getByText("追加済みです。").waitFor();
    expect(await install.count()).toBe(0);
    await enter(site + "/next");
    await current(site + "/next", "personal");
    expect(await win.evaluate((w) => w.current!.v!.getVisible())).toBe(true);
  });

  test("ユーザースクリプトの対象外ページはそのまま表示し、未対応の権限は保存しない", async () => {
    await launch("--disable-nitrogen-browser-extensions=rss");
    await open("/invalid.user.js", "personal");
    await page.getByRole("button", { name: "無効の状態で追加", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "GM_unknown" }).waitFor();
    for (const [path, c] of [
      ["/plain.js", "personal"],
      ["/page.user.js", "work"],
      ["/reader.user.js?v=1", "private"],
    ] as const) {
      await open(path, c);
      expect(await win.evaluate((w) => w.current!.v!.getVisible())).toBe(true);
    }
    expect(JSON.parse(await readFile(join(profile, "library.json"), "utf8")).scripts).toEqual([]);
  });

  test("ユーザースクリプト無効時はインストール画面もコマンドも無効になる", async () => {
    await launch("--disable-nitrogen-browser-extensions=userscripts");
    await open("/reader.user.js?v=1", "personal");
    expect(await win.evaluate((w) => w.current!.v!.getVisible())).toBe(true);
    await expect(run("scriptPreview", 1, "install")).rejects.toThrow("Unavailable command");
  });

  test("ローカル MV3 は個人だけ、GM は個人と仕事だけでページ JS から隔離して動く", async () => {
    await localExtension();
    await run("script", {
      name: "GM test",
      pattern: "http://127.0.0.1/*",
      code: `document.body.dataset.gm = typeof window.host; window.gmTest = true;`,
    });
    await run("toggle", 0);
    for (const c of ["personal", "work", "private"] as const) {
      await open("/test", c);
      await expect
        .poll(() =>
          guest(
            `[document.body.dataset.local ?? "-", document.body.dataset.gm ?? "-", typeof window.localTest, typeof window.gmTest]`,
          ),
        )
        .toEqual([
          c === "personal" ? "undefined" : "-",
          c === "private" ? "-" : "undefined",
          "undefined",
          "undefined",
        ]);
    }
  });

  test("追加権限を要求した MV3 は読み込まない", async () => {
    await localExtension({ permissions: ["storage"] });
    await open("/denied", "personal");
    expect(
      await win.evaluate((w) =>
        w.current!.v!.webContents.session.extensions.getAllExtensions().map((e) => e.name),
      ),
    ).not.toContain("Local");
    expect(await guest("document.body.dataset.local")).toBeUndefined();
  });

  test("ページ内検索は前後に循環し、検索語の変更・消去と終了を反映する", async () => {
    await launch();
    await open("/find", "personal");
    const input = page.getByRole("searchbox");
    const output = page.locator('[role="search"] output');
    const count = (value: string) => expect.poll(() => output.textContent()).toBe(value);
    const bounds = () => win.evaluate((w) => w.current!.v!.getBounds());
    const initial = await bounds();
    await menu("find");
    await input.waitFor();
    expect(await input.evaluate((el) => el === document.activeElement)).toBe(true);
    expect((await bounds()).y).toBeGreaterThan(initial.y);
    await input.fill("東京");
    await count("1 / 3");
    await input.press("Enter");
    await count("2 / 3");
    await input.press("Shift+Enter");
    await count("1 / 3");
    await menu("findPrevious");
    await count("3 / 3");
    await page.getByRole("button", { name: "次を検索" }).click();
    await count("1 / 3");
    await input.fill("不存在");
    await count("一致なし");
    expect(await page.getByRole("button", { name: "前を検索" }).isDisabled()).toBe(true);
    await input.fill("");
    await count("");
    await input.fill("大阪");
    await count("1 / 1");
    await input.press("Escape");
    await input.waitFor({ state: "detached" });
    expect(await bounds()).toEqual(initial);
  });

  // CDP key events bypass Electron's before-input-event and native accelerators.
  const shortcut = (keyCode: string, shift = false) =>
    win.evaluate(
      (w, { keyCode, shift }) => {
        const guest = w.current?.v?.webContents;
        const target = guest?.isFocused() ? guest : w.webContents;
        const modifiers: Electron.KeyboardInputEvent["modifiers"] = [
          process.platform === "darwin" ? "meta" : "control",
        ];
        if (shift) modifiers.push("shift");
        for (const type of ["keyDown", "keyUp"] as const)
          target.sendInputEvent({ type, keyCode, modifiers });
      },
      { keyCode, shift },
    );

  test("ピクチャ・イン・ピクチャは元の動画を維持し、タブ切替と小窓の終了を反映する", async () => {
    await launch();
    const id = await open("/video", "private");
    const button = page.getByRole("button", { name: "ピクチャ・イン・ピクチャ", exact: true });
    await button.waitFor();
    expect(await guest("typeof window.nitrogenBrowserVideo")).toBe("undefined");
    await guest(`const second = document.createElement('video');
      second.width = 640;
      second.muted = true;
      second.srcObject = movie.srcObject;
      document.body.append(second)`);
    await expect.poll(() => guest("second.videoWidth")).toBeGreaterThan(0);
    await button.click();
    const showing = () => guest("document.pictureInPictureElement === movie");
    await expect.poll(showing).toBe(true);
    await expect.poll(() => button.getAttribute("aria-pressed")).toBe("true");
    await open("/other", "work");
    await button.waitFor({ state: "detached" });
    await run("rest");
    await page.getByRole("button", { name: /video、一時.*ピクチャ・イン・ピクチャ/ }).click();
    expect(await current(site + "/video", "private")).toBe(id);
    expect(await showing()).toBe(true);
    await shortcut("P", true);
    await expect.poll(showing).toBe(false);
    await expect.poll(() => button.getAttribute("aria-pressed")).toBe("false");
    await menu("pip");
    await expect.poll(showing).toBe(true);
    await guest("document.exitPictureInPicture()");
    await expect.poll(() => button.getAttribute("aria-pressed")).toBe("false");
    await guest("second.remove(); movie.disablePictureInPicture = true");
    await button.waitFor({ state: "detached" });
    await guest("movie.disablePictureInPicture = false");
    await button.waitFor();
    await guest("movie.remove()");
    await button.waitFor({ state: "detached" });
  });

  test("共有・ピクチャ・イン・ピクチャを無効にすると動画ページでも個別の操作を提供しない", async () => {
    await launch("--disable-nitrogen-browser-extensions=share,pip");
    const id = await open("/video", "personal");
    await expect.poll(() => guest("movie.readyState")).toBeGreaterThan(0);
    expect(
      await page.getByRole("button", { name: /ページを共有|ピクチャ・イン・ピクチャ/ }).count(),
    ).toBe(0);
    await expect(run("share", id, { x: 0, y: 0 })).rejects.toThrow("Unavailable command");
    await expect(run("pip", id)).rejects.toThrow("Unavailable command");
    if (process.platform === "darwin")
      expect(
        await app.evaluate(({ Menu }) =>
          ["share", "pip"].some((id) => !!Menu.getApplicationMenu()?.getMenuItemById(id)),
        ),
      ).toBe(false);
  });

  test("ページにフォーカスがある状態からショートカットで検索し、完了でページに戻る", async () => {
    await launch();
    await open("/find", "personal");
    await win.evaluate((w) => w.current!.v!.webContents.focus());
    const input = page.getByRole("searchbox");
    await shortcut("F");
    await input.fill("東京");
    const output = page.locator('[role="search"] output');
    await expect.poll(() => output.textContent()).toBe("1 / 3");
    await shortcut("G");
    await expect.poll(() => output.textContent()).toBe("2 / 3");
    await shortcut("G", true);
    await expect.poll(() => output.textContent()).toBe("1 / 3");
    await page.getByRole("button", { name: "完了" }).click();
    await input.waitFor({ state: "detached" });
    expect(await win.evaluate((w) => w.current!.v!.webContents.isFocused())).toBe(true);
  });

  test("検索を別タブ・コンテナや遷移先に持ち越さない", async () => {
    await launch();
    const first = await open("/find", "private");
    const input = page.getByRole("searchbox");
    await page.getByRole("button", { name: "ページ内を検索" }).click();
    await input.fill("東京");
    await open("/find", "work");
    await run("find", first, "open");
    expect(await input.count()).toBe(0);
    await run("show", first);
    await current(site + "/find", "private");
    expect(await input.count()).toBe(0);
    await menu("find");
    expect(await input.inputValue()).toBe("");
    await input.fill("京都");
    await enter(site + "/next");
    await current(site + "/next", "private");
    await input.waitFor({ state: "detached" });
  });

  test("ページ内検索だけを無効にしてもアドレス欄のウェブ検索を維持する", async () => {
    await launch("--disable-nitrogen-browser-extensions=find-in-page");
    const id = await open("/find", "personal");
    expect(await page.getByRole("button", { name: "ページ内を検索" }).count()).toBe(0);
    expect(await page.getByLabel("URL または検索語").count()).toBe(1);
    await expect(run("find", id, "open")).rejects.toThrow("Unavailable command");
  });

  test("キー変更が即時反映され、競合を拒否して再起動後も検索できる", async () => {
    await launch();
    await open("/find", "personal");
    await page.getByRole("button", { name: "設定", exact: true }).click();
    const record = page.getByRole("button", { name: "ページ内を検索…のキーを変更" });
    await record.click();
    await expect.poll(() => record.getAttribute("aria-pressed")).toBe("true");
    await shortcut("L");
    await page.getByText(/使用中です/).waitFor();
    await record.click();
    await expect.poll(() => record.getAttribute("aria-pressed")).toBe("true");
    await shortcut("K");
    await expect.poll(() => record.textContent()).toContain("K");
    await page.getByRole("button", { name: "完了", exact: true }).click();
    await current(site + "/find", "personal");
    await shortcut("K");
    await page.getByRole("searchbox").fill("東京");
    await page.getByText("1 / 3").waitFor();
    await app.close();
    await launch();
    await open("/find", "personal");
    await shortcut("K");
    await page.getByRole("searchbox").waitFor();
    await run("binding", "find", "clear");
    await page.getByRole("searchbox").press("Escape");
    await page.getByRole("searchbox").waitFor({ state: "detached" });
    await shortcut("K");
    await shortcut("L");
    await expect
      .poll(() => page.locator("#address input").evaluate((e) => e === document.activeElement))
      .toBe(true);
    expect(await page.getByRole("searchbox").count()).toBe(0);
    await run("binding", null, "reset");
    await shortcut("F");
    await page.getByRole("searchbox").waitFor();
  });

  test("複製、並べ替え、消音と閉じたタブの復元は履歴と保護を維持する", async () => {
    await launch();
    const a = await open("/before", "work");
    await enter(site + "/after");
    await current(site + "/after", "work");
    await run("policy", a, "protected");
    await run("duplicate");
    await expect.poll(() => win.evaluate((w) => w.current?.id)).not.toBe(a);
    const b = await current(site + "/after", "work");
    await run("mute");
    expect(await win.evaluate((w) => w.current!.v!.webContents.isAudioMuted())).toBe(true);
    const c = await open("/last", "private");
    await run("moveTab", c, { target: b, after: false });
    await run("tabNumber", 1);
    await current(site + "/after", "work");
    await run("nextTab");
    await current(site + "/last", "private");
    await run("closeRight");
    await run("reopen");
    await current(site + "/after", "work");
    expect(await win.evaluate((w) => w.current!.v!.webContents.isAudioMuted())).toBe(true);
    await run("back");
    await current(site + "/before", "work");
    await run("previousTab");
    await current(site + "/last", "private");
    await run("closeOthers");
    await expect.poll(() => page.locator("details button[aria-current]").count()).toBe(2);
    await run("show", a);
    await current(site + "/after", "work");
  });

  test("アドレス欄と新規タブの検索欄に候補を出さず、履歴画面では検索・削除できる", async () => {
    await launch();
    await open("/secret", "private");
    await open("/office", "work");
    await open("/sidewalk", "personal");
    await run("book");
    await enter(site + "/walk");
    await current(site + "/walk", "personal");
    await open("/other", "personal");
    const address = page.locator("#address input");
    async function checkInput() {
      await address.fill("walk");
      await address.press("ArrowDown");
      expect(await page.getByRole("listbox").count()).toBe(0);
      expect(await address.inputValue()).toBe("walk");
      await address.press("Escape");
    }
    await checkInput();
    expect(await address.inputValue()).toBe(site + "/other");
    await menu("newTab");
    await page.getByRole("button", { name: "開く", exact: true }).waitFor();
    await checkInput();
    expect(await address.inputValue()).toBe("");
    await page.getByRole("button", { name: "履歴", exact: true }).click();
    const history = page.getByLabel("履歴を検索");
    await history.fill("walk");
    await page.locator(`main button[title="${site}/sidewalk"]`).waitFor();
    await history.fill("/walk");
    await page.locator(`main button[title="${site}/sidewalk"]`).waitFor({ state: "hidden" });
    await page.locator(`main button[title="${site}/walk"]`).waitFor();
    await page.getByRole("button", { name: "削除", exact: true }).click();
    await page.getByText("一致する履歴はありません。").waitFor();
    const saved = JSON.parse(await readFile(join(profile, "library.json"), "utf8")).history;
    expect(saved.map((v: { u: string }) => v.u)).toEqual([
      site + "/other",
      site + "/sidewalk",
      site + "/office",
    ]);
  });

  test("サイトの権限をオリジンに限定し、選択したコンテナだけのデータを消去する", async () => {
    await launch();
    const personal = await login("personal");
    const id = await login("work");
    await page.getByRole("button", { name: "サイト情報", exact: true }).click();
    await page.getByText(/HTTP ·/).waitFor();
    const permission = page.getByRole("switch", { name: "カメラ" });
    await permission.click();
    await expect.poll(() => permission.isChecked()).toBe(true);
    await expect(
      run(
        "sitePermission",
        { id, c: "work", origin: other },
        { permission: "camera", allow: true },
      ),
    ).rejects.toThrow("Invalid site");
    await run("clearData", "work", ["cookies", "storage", "cache"]);
    await page.getByRole("button", { name: "完了", exact: true }).click();
    await current(site + "/inbox", "work");
    await enter(site + "/cleared");
    await current(site + "/cleared", "work");
    await account("anonymous");
    const camera = () => guest("navigator.permissions.query({name:'camera'}).then(p=>p.state)");
    expect(await camera()).toBe("granted");
    await run("show", personal);
    await current(site + "/inbox", "personal");
    await account("personal");
    expect(await camera()).not.toBe("granted");
  });

  test("ダウンロードの進行・取消と実ファイルの保存", async () => {
    await launch();
    await open("/start", "personal");
    async function download(path: string) {
      await win.evaluate(
        (w, { url, file }) => {
          const wc = w.current!.v!.webContents;
          wc.session.once("will-download", (_, item) => item.setSavePath(file));
          wc.downloadURL(url);
        },
        { url: site + "/" + path, file: join(profile, path + ".txt") },
      );
    }
    await download("large");
    await page.getByRole("button", { name: "ダウンロード", exact: true }).click();
    await page.getByRole("button", { name: "large.txt をキャンセル" }).click();
    await page.getByText(/キャンセルしました/).waitFor();
    await run("show", "recent");
    await current(site + "/start", "personal");
    await download("file");
    await page.getByRole("button", { name: "ダウンロード", exact: true }).click();
    await page.getByRole("button", { name: "file.txt の保存先を表示" }).waitFor();
    expect(await readFile(join(profile, "file.txt"), "utf8")).toBe("Nitrogen Browser");
  });

  test("拡大とリセット、読み込み停止、接続失敗後の再試行", async () => {
    await launch();
    await open("/start", "personal");
    await run("zoomIn");
    expect(await win.evaluate((w) => w.current!.v!.webContents.getZoomFactor())).toBeGreaterThan(1);
    await run("zoomReset");
    expect(await win.evaluate((w) => w.current!.v!.webContents.getZoomFactor())).toBe(1);
    await enter(site + "/loading");
    await page.getByRole("button", { name: "読み込みを停止" }).click();
    await page.getByRole("button", { name: "再読み込み" }).waitFor();
    offline = true;
    try {
      await enter(site + "/offline");
      await page.getByRole("button", { name: "再試行" }).waitFor();
    } finally {
      offline = false;
    }
    await page.getByRole("button", { name: "再試行" }).click();
    await current(site + "/offline", "personal");
    await expect.poll(() => win.evaluate((w) => w.current!.v!.getVisible())).toBe(true);
  });

  test("別窓のリンクとボタンは再利用先がなくても元のコンテナで新しいタブを1件だけ開く", async () => {
    await launch();
    await login("work");
    const source = await open("/landing", "work", other);
    await clickGuest("faq");
    await expect
      .poll(() => guest("document.querySelector('#faq').getAttribute('aria-expanded')"))
      .toBe("true");
    for (const [id, target] of [
      ["start", site + "/login-page?from=landing#start"],
      ["contact", site + "/contact"],
      ["paper", other + "/paper"],
    ]) {
      await clickGuest(id);
      const opened = await current(target, "work");
      expect(opened).not.toBe(source);
      expect(await page.locator("details button[aria-current]").count()).toBe(3);
      if (id !== "paper") await account("work");
      await run("close", opened);
      await current(other + "/landing", "work");
      expect(await guest("document.querySelector('#faq').getAttribute('aria-expanded')")).toBe(
        "true",
      );
    }
  });

  test("自動ポップアップや非 HTTP、別窓 POST は開かず、キーボードで開くリンクは一時タブを維持する", async () => {
    await launch();
    const source = await open("/landing", "private");
    await guest("window.open('/automatic', '_blank'); true");
    await clickGuest("unsafe");
    await clickGuest("submit");
    await guest("document.querySelector('#paper').focus()");
    await win.evaluate((w) => {
      const wc = w.current!.v!.webContents;
      wc.focus();
      for (const type of ["keyDown", "char", "keyUp"] as const)
        wc.sendInputEvent({ type, keyCode: "Enter" });
    });
    const next = await current(site + "/paper", "private");
    expect(next).not.toBe(source);
    expect(await page.locator("details button[aria-current]").count()).toBe(2);
    await run("close", next);
    expect(await current(site + "/landing", "private")).toBe(source);
  });

  test("修飾クリックと中クリックで元ページを残し同じコンテナのタブを開く", async () => {
    await launch();
    const first = await open("/origin", "work");
    for (const button of ["left", "middle"] as const) {
      await win.evaluate(async (w, button) => {
        const wc = w.current!.v!.webContents;
        const { x, y } = await wc.executeJavaScript(
          "document.getElementById('link').getBoundingClientRect().toJSON()",
        );
        wc.focus();
        for (const type of ["mouseDown", "mouseUp"] as const)
          wc.sendInputEvent({
            type,
            x: Math.round(x) + 2,
            y: Math.round(y) + 2,
            button,
            clickCount: 1,
            modifiers:
              button === "left" ? [process.platform === "darwin" ? "meta" : "control"] : [],
          });
      }, button);
      await expect.poll(() => page.locator("details button[aria-current]").count()).toBe(2);
      expect(await current(site + "/origin", "work")).toBe(first);
      await run("nextTab");
      const newId = await current(site + "/link", "work");
      await run("close", newId);
      await current(site + "/origin", "work");
    }
  });

  describe("コンテナタブ", () => {
    beforeEach(() => launch());
    test("同じサイトの3アカウントを分離し、一時データは最後のタブを閉じても終了まで共有する", async () => {
      const personal = await login("personal");
      const work = await login("work");
      const temp = await login("private");
      await menu("newTab");
      await page.locator("button[aria-label='新しいタブを開く']").waitFor({ state: "hidden" });
      await enter(site + "/second");
      const second = await current(site + "/second", "private");
      await account("private");
      await run("close", second);
      await run("close", temp);
      await open("/reopen", "private");
      await account("private");
      for (const [id, c] of [
        [personal, "personal"],
        [work, "work"],
      ] as const) {
        await run("show", id);
        await current(site + "/inbox", c);
        await account(c);
      }
    });

    test("再起動で個人・仕事のログインと復元設定だけを引き継ぐ", async () => {
      const personal = await login("personal");
      await run("policy", personal, "persistent");
      const work = await login("work");
      await run("policy", work, "app");
      const temp = await login("private");
      await run("policy", temp, "app");
      await run("policy", temp, "persistent");
      await app.close();
      await launch();
      await current(site + "/inbox", "work");
      expect(await page.locator("details button[aria-current]").count()).toBe(2);
      await account("work");
      await menu("closeTab");
      await current(site + "/inbox", "work");
      await page.getByRole("button", { name: "/inbox、個人" }).click();
      await current(site + "/inbox", "personal");
      await account("personal");
      await open("/recheck", "private");
      await account("anonymous");
    });

    test("別コンテナで開くと元のタブを残し、再読み込み・リンク・戻る・Escapeでも実際のアカウントを表示する", async () => {
      const personal = await login("personal");
      await login("work");
      await run("show", personal);
      await current(site + "/inbox", "personal");
      await page.locator("#address select").selectOption("work");
      const work = await current(site + "/inbox", "work");
      expect(work).not.toBe(personal);
      if (process.platform === "darwin") {
        const selection = await app.evaluate(({ Menu }) => {
          const menu = Menu.getApplicationMenu()!;
          return ["personal", "work", "private"].filter((id) => menu.getMenuItemById(id)!.checked);
        });
        expect(selection).toEqual(["work"]);
      }
      await account("work");
      await guest("window.beforeReload = true");
      await page.getByRole("button", { name: "再読み込み" }).click();
      await expect.poll(() => guest("window.beforeReload")).toBeUndefined();
      await account("work");
      await clickGuest("link");
      await current(site + "/link", "work");
      await account("work");
      await page.getByRole("button", { name: "戻る" }).click();
      await current(site + "/inbox", "work");
      await page.locator("#address input").fill("cancel");
      await page.locator("#address input").press("Escape");
      await page.locator("details button[aria-current=true]").click();
      expect(await current(site + "/inbox", "work")).toBe(work);
      await account("work");
      await menu("private");
      await current(site + "/inbox", "private");
      await account("anonymous");
      await run("show", personal);
      await current(site + "/inbox", "personal");
      await account("personal");
    });

    test("新規タブのキャンセルと既存タブを閉じる操作で、最後に作成した一時タブではなく直前のタブへ戻る", async () => {
      const personal = await open("/home", "personal");
      const work = await open("/mail", "work");
      await open("/secret", "private");
      await run("show", personal);
      await run("show", work);
      await current(site + "/mail", "work");
      await menu("newTab");
      await page.getByRole("button", { name: "開く", exact: true }).waitFor();
      await page.locator("#address select").selectOption("private");
      await menu("closeTab");
      expect(await current(site + "/mail", "work")).toBe(work);
      await menu("closeTab");
      expect(await current(site + "/home", "personal")).toBe(personal);
    });

    test("共有ブックマークを選択したコンテナで開く", async () => {
      await login("personal");
      await page.getByRole("button", { name: "ブックマーク切替" }).click();
      await login("work");
      await page.locator("nav").getByText("ブックマーク").click();
      await page.locator(`main button[title="${site}/inbox"]`).click();
      await current(site + "/inbox", "work");
      await account("work");
    });

    test("同一ホストの再利用先をコンテナ別に選び、GET・別窓リンク・リダイレクトのみ転送する", async () => {
      const personal = await login("personal");
      const work = await login("work");
      for (const id of [personal, work]) await run("policy", id, "recycle");
      const source = await open("/start", "work", other);
      for (const [link, path] of [
        ["link", "/link"],
        ["popup", "/popup"],
        ["redirect", "/redirected"],
      ]) {
        await clickGuest(link);
        expect(await current(site + path, "work")).toBe(work);
        await account("work");
        await run("show", source);
        await current(other + "/start", "work");
      }
      await clickGuest("post");
      expect(await current(site + "/post", "work")).toBe(source);
      expect(await guest("document.body.dataset.method")).toBe("POST");
      await run("show", personal);
      await current(site + "/inbox", "personal");
      await account("personal");
    });

    test("別ホストは再利用より新規タブを優先し、元のページと移動先のアカウントを保つ", async () => {
      const existing = await login("work");
      await run("policy", existing, "recycle");
      const source = await open("/source", "work", other);
      await run("policy", source, "locked");
      await guest("window.draft = '未送信'");
      for (const [link, path] of [
        ["address", "/first?q=1#section"],
        ["link", "/link"],
        ["popup", "/popup"],
        ["redirect", "/redirected"],
        ["post", "/post"],
      ]) {
        if (link === "address") await enter(site + path);
        else await clickGuest(link);
        const next = await current(site + path, "work");
        expect([source, existing]).not.toContain(next);
        expect(await page.locator("details button[aria-current]").count()).toBe(3);
        expect(await win.evaluate((w) => w.current!.locked)).toBe(false);
        expect(await guest("document.body.dataset.method")).toBe("GET");
        await account("work");
        await run("close", next);
        expect(await current(other + "/source", "work")).toBe(source);
        expect(await guest("window.draft")).toBe("未送信");
      }
      await run("show", existing);
      expect(await current(site + "/inbox", "work")).toBe(existing);
    });

    test("一時タブでも同一ホストの移動はそのまま、別ホストへの戻る・進むでは元の履歴位置を維持する", async () => {
      const id = await open("/one", "private", other);
      await enter(site + "/middle");
      await current(site + "/middle", "private");
      await enter(other + "/two");
      await current(other + "/two", "private");
      await run("back");
      await current(site + "/middle", "private");
      await run("policy", id, "locked");
      for (const [op, path] of [
        ["back", "/one"],
        ["forward", "/two"],
      ] as const) {
        await run(op);
        const next = await current(other + path, "private");
        expect(next).not.toBe(id);
        await run("close", next);
        expect(await current(site + "/middle", "private")).toBe(id);
      }
      await clickGuest("link");
      expect(await current(site + "/link", "private")).toBe(id);
      await run("policy", id, "locked");
      await enter(other + "/unlocked");
      expect(await current(other + "/unlocked", "private")).toBe(id);
    });

    test("別窓で再利用しても両ウィンドウで実際のURLとコンテナを表示し、統合してもログインを維持する", async () => {
      const work = await login("work");
      const source = await open("/source", "work", other);
      await run("policy", work, "recycle");
      const detached = app.waitForEvent("window", (p) => p.url().startsWith("file:"));
      await run("detach", work);
      const dest = await detached;
      await current(site + "/inbox", "work", dest);
      await page.bringToFront();
      await enter(site + "/report");
      expect(await current(site + "/report", "work", dest)).toBe(work);
      expect(await current(other + "/source", "work")).toBe(source);
      await open("/secret", "private");
      await page.locator("#address select").selectOption("work");
      expect(await current(site + "/secret", "work", dest)).toBe(work);
      await current(site + "/secret", "private");
      await run("merge");
      await run("show", work);
      await current(site + "/secret", "work");
      await account("work");
    });
  });
});
