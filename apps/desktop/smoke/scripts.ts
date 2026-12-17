import assert from "node:assert/strict";
import { nativeTheme } from "electron";
import type { LiveTab } from "@nitrogen-browser/tabs";
import type { SmokeContext } from "../smoke.ts";

export async function editor({ js, pause, db }: SmokeContext) {
  await js('document.querySelectorAll("nav button")[2].click()');
  await pause();
  for (let i = 0; i < 20 && !(await js('!!document.querySelector("[role=textbox] span")')); i++)
    await pause();
  assert(
    await js(
      `new Set(Array.from(document.querySelectorAll('[role=textbox] span'),s=>getComputedStyle(s).color)).size>=3`,
    ),
  );
  const previous = nativeTheme.themeSource;
  try {
    for (const mode of ["light", "dark"] as const) {
      nativeTheme.themeSource = mode;
      await pause();
      assert.equal(
        await js(
          `getComputedStyle(document.querySelector('[role=textbox]').parentElement).backgroundColor`,
        ),
        mode === "dark" ? "rgb(36, 41, 46)" : "rgb(255, 255, 255)",
      );
      assert.equal(
        await js(
          `getComputedStyle([...document.querySelectorAll('[role=textbox] span')].find(s => s.textContent === 'const')).color`,
        ),
        mode === "dark" ? "rgb(249, 117, 131)" : "rgb(215, 58, 73)",
      );
    }
  } finally {
    nativeTheme.themeSource = previous;
  }
  assert(await js('document.querySelectorAll("nav svg path").length>=4'));
  await js(
    `host.run('script',{name:'test',pattern:'https://example.net/*',code:'const old = 0;'})`,
  );
  await pause();
  await js(`document.querySelector('section:nth-of-type(3) form + p + div button').click()`);
  await pause();
  await js(
    `const ed=document.querySelector('[role=textbox]'); ed.focus(); document.execCommand('selectAll'); document.execCommand('insertText',false,'const value = "<test>";')`,
  );
  await pause();
  assert(await js(`!ed.querySelector('test') && ed.textContent === 'const value = "<test>";'`));
  await js(`ed.closest('form').requestSubmit()`);
  await pause();
  assert.equal(db.scripts.length, 1);
  assert.equal(db.scripts[0].code, 'const value = "<test>";');
  assert.equal(db.scripts[0].enabled, false);
}

export async function install(js: SmokeContext["js"], origin: string) {
  const gmScript = {
    name: "GM",
    pattern: "",
    code: `// ==UserScript==
 // @match https://example.org/*
 // @require ${origin}/lib
 // @resource text ${origin}/resource
 // @grant GM_getValue
 // @grant GM.setValue
 // @grant GM_getResourceText
 // @grant GM_xmlhttpRequest
 // @connect 127.0.0.1
 // ==/UserScript==
 const d=document.documentElement.dataset;
 try {
 const count=GM_getValue("count",0);
 await GM.setValue("count",count+1);
 d.gm=[count,libValue,GM_getResourceText("text")].join("/");
 const result=await GM_xmlhttpRequest({url:"${origin}/api"});
 d.net=result.responseText;
 try { await GM_xmlhttpRequest({url:"${origin.replace("127.0.0.1", "localhost")}/blocked"}); }
 catch(e){d.block=e.message}
 } catch(e){d.error=String(e)}`,
  };
  await js(`host.run('script',${JSON.stringify(gmScript)})`);
  await js(`host.run('toggle',0)`);
  const script = {
    name: "",
    pattern: "",
    code: `// ==UserScript==
 // @name Early
 // @match https://example.org/*
 // @run-at document-start
 // @grant GM_addStyle
 // ==/UserScript==
 window.nitrogenBrowserTest = true;
 GM_addStyle("body { color: red }");
 document.documentElement.dataset.phase = document.readyState;`,
  };
  await js(`host.run('script',${JSON.stringify(script)})`);
  await js(`host.run('toggle',0)`);
  await js(
    `host.run('script',{name:'Title',pattern:'https://example.org/*',code:'document.title="Injected"'})`,
  );
  await js(`host.run('toggle',0)`);
}

export async function verify({ js, db }: SmokeContext, a: LiveTab, b: LiveTab) {
  assert(a.v && b.v);
  assert.equal(await a.v.webContents.executeJavaScript("document.title"), "Injected");
  assert.notEqual(a.v.webContents.session, b.v.webContents.session);
  for (const { webContents } of [a.v, b.v]) {
    assert.deepEqual(
      await webContents.executeJavaScript(
        "[document.documentElement.dataset.phase,typeof window.nitrogenBrowserTest,getComputedStyle(document.body).color]",
      ),
      ["loading", "undefined", "rgb(255, 0, 0)"],
    );
    const state: Record<string, string> = await webContents.executeJavaScript(
      "({...document.documentElement.dataset})",
    );
    assert.equal(state.gm, "0/42/文字", JSON.stringify(state));
    assert.equal(state.net, "ok", JSON.stringify(state));
    assert.match(state.block, /@connect/);
  }
  const early = db.scripts.findIndex((s) => s.name === "Early");
  const gm = db.scripts.findIndex((s) => s.name === "GM");
  await js(`host.run('toggle',${early})`);
  await js(`host.run('toggle',${gm})`);
  await js(`host.run('toggle',${gm})`);
}

export async function verifyAfterReload({ js, db }: SmokeContext, a: LiveTab) {
  assert(a.v);
  assert.equal(
    await a.v.webContents.executeJavaScript("document.documentElement.dataset.phase"),
    undefined,
  );
  assert.equal(
    await a.v.webContents.executeJavaScript("document.documentElement.dataset.gm"),
    "1/42/文字",
  );
  const gm = db.scripts.findIndex((s) => s.name === "GM");
  await js(`host.run('remove','scripts',${gm})`);
  console.log("User scripts OK");
}
