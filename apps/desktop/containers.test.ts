import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import electron from "electron";
import { _electron, type ElectronApplication, type JSHandle, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vite-plus/test";
import type { MenuAction, Tab } from "@sumi/shared/model";
import type { ShellWindow } from "@sumi/tabs";

// The page reports the HttpOnly cookie the server actually received, independently of the shell.
let site: string, other: string;
const server = createServer((req, res) => {
  const path = req.url!;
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
  profile = await mkdtemp(join(await realpath(tmpdir()), "sumi-containers-"));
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
  if (typeof electron !== "string") throw Error("Run with Vitest in Node");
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
    await launch("--disable-sumi-extensions");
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
    await expect(run("new", site, "work")).rejects.toThrow("Unavailable container");
    await expect(run("policy", 1, "persistent")).rejects.toThrow("Unavailable policy");
    await enter(site + "/next");
    await page.getByRole("button", { name: "/next", exact: true }).waitFor();
    await run("back");
    await page.getByRole("button", { name: "/core", exact: true }).waitFor();
  });

  test("一部無効時も非表示の仕事タブを保持し、広告ブロックなしで移動禁止を守る", async () => {
    const file = join(profile, "library.json");
    const work = { c: "work", u: site + "/saved", protected: true };
    await writeFile(file, JSON.stringify({ books: [], scripts: [], feeds: [], savedTabs: [work] }));
    await launch("--disable-sumi-extensions=containers,adblock,rss,userscripts,tab-sleep");
    expect(await page.locator("nav button").allTextContents()).toEqual(["ブックマーク", "Nostr"]);
    await expect(run("read", site)).rejects.toThrow("Unavailable command");
    await expect(run("pull", "wss://example.org")).rejects.toThrow("Unavailable command");
    expect(await win.evaluate((w) => w.current?.id)).toBeUndefined();
    await enter(site + "/safe");
    await page.getByRole("button", { name: "/safe", exact: true }).waitFor();
    const id = await win.evaluate((w) => w.current!.id);
    await run("policy", id, "app");
    await run("go", other + "/blocked", "personal");
    await page.getByText("移動をブロック · localhost").waitFor();
    expect(await guest("location.href")).toBe(site + "/safe");
    expect(JSON.parse(await readFile(file, "utf8")).savedTabs).toContainEqual(work);
    await expect(run("policy", id, "sleepEnabled")).rejects.toThrow("Unavailable policy");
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
    await launch("--disable-sumi-extensions=adblock", `--sumi-chrome-extension=${dir}`);
  }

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

  test("ページにフォーカスがある状態からショートカットで検索し、完了でページに戻る", async () => {
    await launch();
    await open("/find", "personal");
    await win.evaluate((w) => w.current!.v!.webContents.focus());
    const shortcut = (keyCode: string, shift = false) =>
      win.evaluate(
        (w, { keyCode, shift }) => {
          const guest = w.current!.v!.webContents;
          const target = guest.isFocused() ? guest : w.webContents;
          const modifiers: Electron.KeyboardInputEvent["modifiers"] = [
            process.platform === "darwin" ? "meta" : "control",
          ];
          if (shift) modifiers.push("shift");
          for (const type of ["keyDown", "keyUp"] as const)
            target.sendInputEvent({ type, keyCode, modifiers });
        },
        { keyCode, shift },
      );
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
    await launch("--disable-sumi-extensions=find-in-page");
    const id = await open("/find", "personal");
    expect(await page.getByRole("button", { name: "ページ内を検索" }).count()).toBe(0);
    expect(await page.getByLabel("URL または検索語").count()).toBe(1);
    await expect(run("find", id, "open")).rejects.toThrow("Unavailable command");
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

    test("同じ別ホストへの移動を連続ブロックしてもアドレスバーを元に戻す", async () => {
      const id = await open("/locked", "work");
      await run("policy", id, "locked");
      for (const path of ["/first", "/second"]) {
        await enter(other + path);
        await page.getByText("移動をブロック · localhost").waitFor();
        await current(site + "/locked", "work");
      }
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
