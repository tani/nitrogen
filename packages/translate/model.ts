import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

const root =
  "https://huggingface.co/TeamFlaxia/plamo-3-translate-0.8b-onnx/resolve/1c8417ee1a72442440ad515b02f99186c81fd08a/";
export const hashes = {
  "tokenizer_config.json": "8f6889fbc4bfb15f9bc03e885968c17d2e86b50059f7c8d030347c9bb444ea5c",
  "tokenizer.json": "e41abbc78a12fd33420b099145a95e54afc8d2485af3528bed5f622fe3b36b1b",
  "model_q4.onnx": "9aa04f50b15a63d9b03b776d12907a63bae32e216f5e753c021942e572bc2469",
};
export async function prepare(dir: string, download: boolean, report: (status: string) => void) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, digest] of Object.entries(hashes)) {
    const file = path.join(dir, name),
      tmp = file + ".part";
    const hash = crypto.createHash("sha256");
    const exists = fs.existsSync(file);
    if (exists) {
      for await (const buf of fs.createReadStream(file)) hash.update(buf);
    } else {
      if (!download) throw Error("モデルが見つかりません。再度翻訳を実行してください。");
      const res = await fetch(root + (name.endsWith(".onnx") ? "onnx/" : "") + name, {
        credentials: "omit",
        signal: AbortSignal.timeout(1800000),
      });
      if (!res.ok || !res.body) throw Error("モデルの取得に失敗しました (HTTP " + res.status + ")");
      let count = 0,
        last = -1;
      await pipeline(
        res.body,
        async function* (stream: AsyncIterable<Uint8Array>) {
          for await (const buf of stream) {
            count += buf.length;
            if (count > 1050000000) throw Error("ファイルサイズが不正です");
            hash.update(buf);
            const percent = Math.floor((count * 100) / 1047691646);
            if (percent !== last) report("取得 " + (last = percent) + "%");
            yield buf;
          }
        },
        fs.createWriteStream(tmp),
      );
    }
    if (hash.digest("hex") !== digest) {
      if (!exists) fs.rmSync(tmp, { force: true });
      throw Error("SHA-256 が一致しません。ファイルを確認してください。 " + file);
    }
    if (!exists) fs.renameSync(tmp, file);
  }
}
