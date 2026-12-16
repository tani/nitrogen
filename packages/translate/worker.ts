import * as http from "node:http";
import { load, type Translator } from "./inference.ts";
import { prepare } from "./model.ts";

export interface TranslationRequest {
  dir: string;
  download: boolean;
  items: string[];
}

export type TranslationReply =
  | { status: string }
  | { error: string }
  | { done: true }
  | { index: number; translation: string };

if (process.env.NODE_USE_ENV_PROXY === "1") http.setGlobalProxyFromEnv?.();
const port = process.parentPort;
const reply = (message: TranslationReply) => port.postMessage(message);
let infer: Translator | undefined;
port.on("message", async ({ data }: { data: TranslationRequest }) => {
  const { dir, download, items } = data;
  try {
    const report = (status: string) => reply({ status });
    if (!infer) {
      report("検証中");
      await prepare(dir, download, report);
      report("読込中");
      infer = await load(dir);
    }
    for (const [index, text] of items.entries()) {
      report(index + 1 + "/" + items.length);
      const translation = await infer(text);
      reply({ index, translation });
    }
    reply({ done: true });
  } catch (err) {
    reply({ error: err instanceof Error ? err.message : String(err) });
  }
});
