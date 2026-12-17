import { app, dialog, shell, type DownloadItem, type Session } from "electron";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Download, DownloadState } from "@nitrogen-browser/shared/downloads.ts";
import type { Tab } from "@nitrogen-browser/shared/model.ts";
import type { LiveTab, ShellWindow } from "@nitrogen-browser/tabs";
import type { Context, ExtensionHost } from "./extensions.ts";

interface Transfer {
  tab: LiveTab;
  row: Download;
  item?: DownloadItem;
}

interface Result {
  row: Download;
  file?: string;
}

function saveOptions(c: Tab["c"]): Electron.SaveDialogOptions {
  const properties: Electron.SaveDialogOptions["properties"] = [
    "createDirectory",
    "showOverwriteConfirmation",
  ];
  if (c === "private") properties.push("dontAddToRecent");
  return { properties };
}

export function activateDownloads(host: ExtensionHost, { tabs, sendTo }: Context) {
  let serial = 0;
  const active = new Map<number, Transfer>();
  const recent = new WeakMap<ShellWindow, Result[]>();

  function results(win: ShellWindow) {
    let rows = recent.get(win);
    if (!rows) {
      rows = [];
      recent.set(win, rows);
      win.once("closed", () => {
        for (const { tab, item } of active.values()) if (tab.owner === win) item?.cancel();
      });
    }
    return rows;
  }

  // A live transfer follows its tab across window moves. Finished files belong only
  // to the window in which they finished; paths never cross the IPC boundary.
  function state(win: ShellWindow): DownloadState {
    const rows = results(win);
    if (!active.size && !rows.length) return {};
    const downloads: Download[] = [];
    for (const { tab, row } of active.values()) if (tab.owner === win) downloads.push(row);
    for (const { row } of rows) downloads.push(row);
    return { downloads };
  }

  function start(tab: LiveTab, name: string, item?: DownloadItem): Transfer {
    const row: Download = { id: ++serial, name, c: tab.c, status: item ? "progressing" : "saving" };
    if (item) {
      row.received = item.getReceivedBytes();
      row.total = item.getTotalBytes();
    }
    const transfer = { tab, row, item };
    active.set(row.id, transfer);
    sendTo(tab.owner);
    return transfer;
  }

  function finish(
    { tab, row }: Transfer,
    status: "completed" | "cancelled" | "interrupted",
    file?: string,
  ) {
    const win = tab.owner;
    active.delete(row.id);
    if (win.isDestroyed()) return;
    row.status = status;
    const rows = results(win);
    if (row.c === "private") {
      // Give brief feedback, without retaining a private filename or path.
      row.name = "一時ダウンロード";
      rows.unshift({ row });
      setTimeout(() => {
        const index = rows.findIndex((r) => r.row === row);
        if (index < 0) return;
        rows.splice(index, 1);
        sendTo(win);
      }, 6000).unref();
    } else {
      rows.unshift({ row, file });
    }
    if (rows.length > 20) rows.pop();
    sendTo(win);
  }

  function setup(session: Session, c: Tab["c"]) {
    session.on("will-download", (event, item, wc) => {
      const tab = tabs.find((t) => t.c === c && t.v?.webContents === wc);
      if (!wc || !tab || item.getSavePath()) return event.preventDefault();
      // Keep Electron's native destination picker and overwrite confirmation.
      // Setting a save path here instead would bypass the dialog.
      const source = URL.parse(item.getInitiatorOrigin() || item.getURL())?.hostname;
      item.setSaveDialogOptions({
        ...saveOptions(c),
        title: "ダウンロードを保存",
        message: source ? `${source} からダウンロード` : "ダウンロードを保存",
      });
      const transfer = start(tab, item.getFilename(), item);
      const { row } = transfer;
      let nextUpdate = 0;
      item.on("updated", (_, status) => {
        const now = Date.now();
        if (status === "progressing" && row.status === "progressing" && now < nextUpdate) return;
        nextUpdate = now + 250;
        row.status = status === "interrupted" ? "stalled" : "progressing";
        row.received = item.getReceivedBytes();
        row.total = item.getTotalBytes();
        const file = item.getSavePath();
        if (file) row.name = path.basename(file);
        sendTo(tab.owner);
      });
      item.once("done", (_, status) => {
        const file = item.getSavePath();
        if (file) row.name = path.basename(file);
        row.received = item.getReceivedBytes();
        finish(transfer, status, status === "completed" ? file : undefined);
      });
    });
  }

  function owned(win: ShellWindow, id: number) {
    const transfer = active.get(id);
    if (transfer?.tab.owner === win) return transfer.item;
  }
  host.command("cancelDownload", (win, id) => owned(win, id)?.cancel());
  host.command("resumeDownload", (win, id) => {
    const item = owned(win, id);
    if (item?.canResume()) item.resume();
  });
  host.command("revealDownload", (win, id) => {
    const file = results(win).find((r) => r.row.id === id)?.file;
    if (file) shell.showItemInFolder(file);
  });
  host.command("clearDownloads", (win) => {
    results(win).length = 0;
    sendTo(win);
  });

  host.command("print", (win) => {
    const wc = win.current?.v?.webContents;
    if (win.current?.owner !== win || !wc || wc.isDestroyed()) return;
    wc.print({ silent: false }, (success, reason) => {
      if (!success && !/cancel/i.test(reason) && !win.isDestroyed())
        void dialog.showMessageBox(win, { type: "error", message: "印刷できませんでした。" });
    });
  });

  async function save(win: ShellWindow, extension: "pdf" | "mhtml") {
    const tab = win.current;
    const wc = tab?.v?.webContents;
    if (tab?.owner !== win || !wc || wc.isDestroyed()) return;
    const url = wc.getURL();
    const title = wc
      .getTitle()
      .slice(0, 64)
      .replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu, "_")
      .trim()
      .replace(/^\.+/, "");
    const pdf = extension === "pdf";
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      ...saveOptions(tab.c),
      title: pdf ? "PDF として保存" : "ページを保存",
      defaultPath: path.join(app.getPath("downloads"), `${title || "ページ"}.${extension}`),
      filters: [{ name: pdf ? "PDF" : "Web アーカイブ (MHTML)", extensions: [extension] }],
    });
    if (canceled || !filePath || win.isDestroyed()) return;
    if (win.current !== tab || wc.isDestroyed() || wc.getURL() !== url) {
      await dialog.showMessageBox(win, {
        type: "warning",
        message: "ページが変わったため保存を中止しました。",
      });
      return;
    }
    const transfer = start(tab, path.basename(filePath));
    try {
      if (pdf) {
        const data = await wc.printToPDF({ printBackground: true });
        await writeFile(filePath, data);
        transfer.row.received = data.length;
      } else {
        await wc.savePage(filePath, "MHTML");
      }
    } catch {
      finish(transfer, "interrupted");
      if (!win.isDestroyed())
        await dialog.showMessageBox(win, {
          type: "error",
          message: "ページを保存できませんでした。",
        });
      return;
    }
    finish(transfer, "completed", filePath);
  }
  host.command("pdf", (win) => save(win, "pdf"));
  host.command("savePage", (win) => save(win, "mhtml"));
  return { setup, state };
}
