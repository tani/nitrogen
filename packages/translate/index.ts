import { app, dialog, utilityProcess } from "electron";
import type { BaseWindow, MessageBoxReturnValue, UtilityProcess, WebContents } from "electron";
import fs from "node:fs";
import path from "node:path";
import { hashes } from "./model.ts";
import page from "./page.ts";
import type { TranslationRequest, TranslationReply } from "./worker.ts";

interface TranslationTab {
  owner: BaseWindow;
  v?: { webContents: WebContents } | null;
  translationId?: number;
  translation?: string;
}

interface Job {
  tab: TranslationTab;
  id: number;
  fail?: (message: string) => Promise<void>;
}

const dir =
  process.env.NITROGEN_BROWSER_PLAMO_DIR || path.join(app.getPath("userData"), "plamo-3-0.8b-q4");
let child: UtilityProcess | null = null;
let job: Job | null = null;
let timer: NodeJS.Timeout | undefined;
let serial = 0;
function stop() {
  clearTimeout(timer);
  const proc = child;
  child = null;
  proc?.kill();
}
app.on("before-quit", stop);
function clear(tab: TranslationTab) {
  if (job?.tab === tab) {
    job = null;
    stop();
  }
  delete tab.translation;
  delete tab.translationId;
}
export function watch(tab: TranslationTab, wc: WebContents, send: () => void) {
  const reset = () => {
    if (tab.translationId && (!tab.v || tab.v.webContents === wc)) {
      clear(tab);
      send();
    }
  };
  wc.on("did-navigate", reset);
  wc.once("destroyed", reset);
}
export async function toggle(
  tab: TranslationTab,
  send: () => void,
  worker: string,
): Promise<void | MessageBoxReturnValue> {
  const wc = tab.v?.webContents;
  if (!wc) return;
  if (tab.translationId) {
    const old = tab.translationId;
    clear(tab);
    send();
    await page(wc, "undo", old).catch(() => {});
    return;
  }
  if (job) return dialog.showMessageBox(tab.owner, { message: "別のタブで翻訳中です。" });
  const id = ++serial;
  tab.translationId = id;
  tab.translation = "準備中";
  job = { tab, id };
  send();
  const active = () => job?.id === id;
  const fail = async (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (process.env.NITROGEN_BROWSER_TEST_TRANSLATE === "1") console.error(message);
    if (!active()) return;
    clear(tab);
    send();
    await page(wc, "undo", id).catch(() => {});
    if (!wc.isDestroyed())
      void dialog.showMessageBox(tab.owner, {
        type: "error",
        message: "PLaMo Translate",
        detail: message,
      });
  };
  try {
    const items = await page(wc, "scan", id);
    if (!active()) return;
    if (!items?.length) {
      void dialog.showMessageBox(tab.owner, {
        message: "翻訳できるテキストが見つかりませんでした。",
      });
      await toggle(tab, send, worker);
      return;
    }
    const download = Object.keys(hashes).some((name) => !fs.existsSync(path.join(dir, name)));
    if (download) {
      const { response } = await dialog.showMessageBox(tab.owner, {
        type: "question",
        title: "Built with PLaMo",
        message: "日本語へのページ翻訳を有効にしますか？",
        detail:
          "Hugging Face から TeamFlaxia の PLaMo 3 Translate 0.8B ONNX 版（約1.05 GB）を取得します。翻訳は端末上で実行します。商用利用には条件があります。\nPLaMo Community License\nhttps://plamo.preferredai.jp/info/plamo-community-license-ja",
        buttons: ["同意して取得", "キャンセル"],
        defaultId: 1,
        cancelId: 1,
      });
      if (!active()) return;
      if (response !== 0) return toggle(tab, send, worker);
    }
    clearTimeout(timer);
    if (!child) {
      const p = utilityProcess.fork(worker, [], {
        serviceName: "Nitrogen Browser PLaMo Translate",
      });
      child = p;
      p.once("exit", () => {
        if (child === p) {
          child = null;
          job?.fail?.("翻訳プロセスが終了しました。");
        }
      });
    }
    job.fail = fail;
    const proc = child;
    let pending = Promise.resolve();
    const receive = (m: TranslationReply) => {
      if (!active()) return;
      if ("error" in m) return void fail(m.error);
      if ("status" in m) {
        tab.translation = m.status;
        send();
        return;
      }
      pending = pending
        .then(async () => {
          if (!active()) return;
          if ("done" in m) {
            proc.off("message", receive);
            job = null;
            tab.translation = "原文";
            send();
            timer = setTimeout(stop, 60000);
          } else await page(wc, "apply", id, m.index, m.translation);
        })
        .catch(fail);
    };
    proc.on("message", receive);
    proc.postMessage({ dir, download, items } satisfies TranslationRequest);
  } catch (e) {
    await fail(e);
  }
}
