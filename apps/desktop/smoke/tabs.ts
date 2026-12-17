import assert from "node:assert/strict";
import type { LiveTab, ShellWindow } from "@nitrogen-browser/tabs";
import * as idle from "@nitrogen-browser/tabs/rest.ts";
import { BrowserWindow, type WebContents } from "electron";
import type { SmokeContext } from "../smoke.ts";
import { openMenus } from "../tabMenu.ts";

function chooseItem(tab: LiveTab, id: string) {
  const menu = openMenus.get(tab.owner);
  assert(menu);
  const item = menu.getMenuItemById(id);
  assert(item?.enabled);
  menu.closePopup(tab.owner);
  item.click(item, tab.owner, {});
}

function icons(js: SmokeContext["js"]) {
  return js(
    "Array.from(document.querySelectorAll('aside img,header img')).filter(i=>i.naturalWidth>0).length",
  );
}

export async function favicon({ js, pause }: SmokeContext, a: LiveTab, b: LiveTab) {
  assert(a.v && b.v);
  for (let n = 0; n < 15 && (await icons(js)) !== 3; n++) await pause();
  assert.equal(await icons(js), 3);
  const old = b.favicon;
  await b.v.webContents.executeJavaScript("document.querySelector('link').href='/blue.svg';true");
  for (let n = 0; n < 15 && old === b.favicon; n++) await pause();
  assert.notEqual(old, b.favicon);
  assert.equal(a.favicon, old);
  await a.v.webContents.loadURL("https://example.org/empty");
  await pause();
  assert.equal(a.favicon, undefined);
  assert.equal(await icons(js), 2);
}

export async function contextMenu({ js, pause }: SmokeContext, a: LiveTab) {
  assert.equal(await js(`document.querySelector('aside [aria-label=タブ設定]')`), null);
  await js(
    `document.querySelector('aside details button[aria-current]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))`,
  );
  await pause();
  const menu = openMenus.get(a.owner);
  assert(menu);
  assert.equal(menu.items.filter((item) => item.type === "checkbox").length, 5);
  assert(menu.getMenuItemById("sleepEnabled")?.checked);
  chooseItem(a, "sleepEnabled");
  await pause();
  assert.equal(a.sleepEnabled, false);
  assert.equal(
    await js(`document.querySelectorAll('aside [type=checkbox]:not([role=switch])').length`),
    0,
  );
  console.log("Favicon and context menu OK");
}

export async function navigation(
  { js, open, db, tabs, pause }: SmokeContext,
  a: LiveTab,
  b: LiveTab,
) {
  await js("host.run('book')");
  assert.equal(db.books.length, 1);
  await js("host.run('show',null)");
  assert(b.v && !b.v.getVisible());
  await js(`host.run('close',${a.id})`);
  assert.equal(tabs.length, 1);
  const mail = open("https://mail.google.com/mail/u/0/#inbox", "work");
  await pause();
  assert(mail.v);
  const wc = mail.v.webContents;
  await js(
    `document.querySelector('aside details button[aria-current=true]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))`,
  );
  await pause();
  chooseItem(mail, "app");
  await pause();
  assert(mail.persistent && mail.locked && mail.protected);
  await js(`host.run('policy',${mail.id},'recycle')`);
  await js(`host.run('close',${mail.id})`);
  assert(tabs.includes(mail));
  for (const navigate of [
    () => js("host.run('go','https://drive.google.com/','work')"),
    () => wc.executeJavaScript("location.href='https://drive.google.com/';true"),
  ]) {
    await navigate();
    await pause();
    const drive = mail.owner.current;
    assert(drive && drive !== mail && !drive.locked && !drive.persistent);
    assert.equal(drive.c, "work");
    assert.equal(drive.v?.webContents.getURL(), "https://drive.google.com/");
    assert.equal(new URL(wc.getURL()).hostname, "mail.google.com");
    await js(`host.run('close',${drive.id})`);
    assert.equal(mail.owner.current, mail);
  }
  await js("host.run('new','https://mail.google.com/mail/u/0/#sent','work')");
  await pause();
  assert.equal(tabs.length, 2);
  assert.equal(wc.getURL(), "https://mail.google.com/mail/u/0/#sent");
  assert.equal(db.savedTabs?.[0]?.u, wc.getURL());
  const other = open("https://mail.google.com/", "personal");
  assert.notEqual(other, mail);
  await pause();
  await js(`host.run('show',${b.id})`);
  await js("host.run('go','https://mail.google.com/mail/u/0/#starred','work')");
  await pause();
  assert.equal(wc.getURL(), "https://mail.google.com/mail/u/0/#starred");
  assert.equal(b.u, "https://example.org/");
  await b.v.webContents.executeJavaScript(
    "window.open('https://mail.google.com/mail/u/0/#drafts','_blank');true",
  );
  await pause();
  assert.equal(wc.getURL(), "https://mail.google.com/mail/u/0/#drafts");
  assert.equal(tabs.length, 3);
  await b.v.webContents.executeJavaScript(
    "location.href='https://mail.google.com/mail/u/0/#all';true",
  );
  for (let i = 0; i < 15 && !wc.getURL().endsWith("#all"); i++) await pause();
  assert.equal(wc.getURL(), "https://mail.google.com/mail/u/0/#all");
  assert.equal(b.v.webContents.getURL(), "https://example.org/");
  assert.equal(await b.v.webContents.executeJavaScript("document.body.textContent"), "local");
  return { mail, other };
}

export async function windows({ js, pause, tabs, win }: SmokeContext, mail: LiveTab, b: LiveTab) {
  assert(mail.v);
  const wc = mail.v.webContents;
  await wc.executeJavaScript(
    "document.body.innerHTML='<input id=message><div style=height:3000px></div>';document.querySelector('input').value='未送信';scrollTo(0,350);true",
  );
  const id = wc.id,
    history = wc.navigationHistory.length(),
    storage = wc.session;
  await js(`host.run('detach',${mail.id})`);
  await pause();
  const detached = mail.owner;
  assert.notEqual(detached, win);
  assert.equal(BrowserWindow.getAllWindows().length, 2);
  await js("host.run('new','https://mail.google.com/mail/u/0/#all','work')");
  assert.equal(detached.current, mail);
  await js("host.run('window')");
  const third: ShellWindow | undefined = BrowserWindow.getAllWindows().find(
    (w) => w !== detached && w !== win,
  );
  assert(third);
  await third.webContents.executeJavaScript("host.run('new','https://example.org/new','personal')");
  await pause();
  const extra = third.current;
  assert(extra);
  await js(`host.run('show',${b.id})`);
  await js("document.querySelector('button[title=すべてのタブをこのウィンドウに移動]').click()");
  await pause();
  assert.equal(BrowserWindow.getAllWindows().length, 1);
  assert(tabs.every((t) => t.owner === win));
  assert.equal(win.current, b);
  assert(tabs.includes(extra));
  assert.equal(wc.id, id);
  assert.equal(wc.session, storage);
  assert.equal(wc.navigationHistory.length(), history);
  assert(mail.protected && mail.persistent && mail.recycle && mail.locked);
  await js(`host.run('show',${mail.id})`);
  await pause();
  assert.equal(await wc.executeJavaScript("document.querySelector('input').value"), "未送信");
  assert.equal(await wc.executeJavaScript("scrollY"), 350);
  assert.equal(
    await wc.executeJavaScript(
      "getComputedStyle(document.documentElement,'::-webkit-scrollbar').width",
    ),
    "11px",
  );
  assert.equal(
    await js(
      "getComputedStyle(document.querySelector('aside details').parentElement,'::-webkit-scrollbar').width",
    ),
    "10px",
  );
  await js("host.run('merge')");
  assert.equal(tabs.length, 4);
  console.log("Window merge OK");
  return { extra, wc };
}

export async function rest(
  { js, pause, tabs, db }: SmokeContext,
  mail: LiveTab,
  b: LiveTab,
  other: LiveTab,
  extra: LiveTab,
  wc: WebContents,
) {
  assert(b.v);
  await b.v.webContents.executeJavaScript(
    "document.body.appendChild(document.createElement('input')).dispatchEvent(new Event('input',{bubbles:true}));true",
  );
  await pause();
  assert(b.dirty);
  await js("host.run('show'," + other.id + ")");
  await js("host.run('policy'," + extra.id + ",'sleepEnabled')");
  await js("host.run('rest')");
  assert(extra.v);
  await js("host.run('policy'," + extra.id + ",'sleepEnabled')");
  idle.sweep(tabs, Date.now() + idle.delay + 1);
  await pause();
  assert.equal(mail.v?.webContents, wc);
  assert(b.v && other.v);
  assert.equal(Boolean(extra.v), false);
  await js("host.run('show'," + extra.id + ")");
  await pause();
  assert(extra.v);
  assert.equal(extra.v.webContents.getURL(), "https://example.org/new");
  assert.equal(await extra.v.webContents.executeJavaScript("document.body.textContent"), "local");
  assert.equal(extra.v.webContents.session, other.v.webContents.session);
  const key = await js("host.run('key','')");
  assert(typeof key === "string" && key.startsWith("nsec1"));
  await js(`host.run('show',${mail.id})`);
  console.log("Rest, resume and bundled Nostr OK");
  await js(`host.run('policy',${mail.id},'app')`);
  await js(`host.run('close',${mail.id})`);
  assert(!tabs.includes(mail));
  assert.deepEqual(db.savedTabs, []);
}
