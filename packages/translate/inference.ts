import { Tokenizer } from "@huggingface/tokenizers";
import fs from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import type { Tensor } from "onnxruntime-node";

export type Translator = (text: string) => Promise<string>;

export async function load(dir: string): Promise<Translator> {
  // Load the platform-specific native binding inside the worker's error handler.
  const { default: ort } = await import("onnxruntime-node");
  const tokenizer = new Tokenizer(
    JSON.parse(fs.readFileSync(path.join(dir, "tokenizer.json"), "utf8")),
    JSON.parse(fs.readFileSync(path.join(dir, "tokenizer_config.json"), "utf8")),
  );
  const session = await ort.InferenceSession.create(path.join(dir, "model_q4.onnx"), {
    executionProviders: ["cpu"],
    intraOpNumThreads: Math.min(4, availableParallelism()),
    interOpNumThreads: 1,
    enableCpuMemArena: false,
    enableMemPattern: false,
    extra: { session: { "intra_op.allow_spinning": "0" } },
  });
  const encode = (s: string) => tokenizer.encode(s, { add_special_tokens: false }).ids;
  const prefix = encode(
    "<|plamo:bos|><|plamo:tag|>dataset<|plamo:msg|>translation<|plamo:tag|>input<|plamo:msg|>",
  );
  const suffix = encode("<|plamo:tag|>output<|plamo:key|>lang<|plamo:val|>ja<|plamo:msg|>");
  const bytes = Array.from({ length: 256 }, (_, n) => {
    const token = "<0x" + n.toString(16).padStart(2, "0").toUpperCase() + ">";
    const id = tokenizer.token_to_id(token);
    if (id === undefined) throw Error("トークンが見つかりません: " + token);
    return id;
  });
  function source(text: string) {
    const ids = encode(text);
    if (!ids.includes(0)) return ids;
    return Array.from(text).flatMap((c) => {
      const single = encode(c);
      return single.includes(0) ? Array.from(Buffer.from(c), (b) => bytes[b]) : single;
    });
  }
  const cache = session.inputNames.filter((s) => s.startsWith("past_key_values."));
  async function translate(text: string): Promise<string> {
    const encoded = source(text);
    if (encoded.length > 256) {
      const chars = Array.from(text);
      let mid = Math.floor(chars.length / 2);
      for (let i = mid; i > mid / 2; i--)
        if (/[.!?。！？\s]/u.test(chars[i])) {
          mid = i + 1;
          break;
        }
      return (
        (await translate(chars.slice(0, mid).join(""))) +
        (await translate(chars.slice(mid).join("")))
      );
    }
    let input = [...prefix, ...encoded, ...suffix],
      length = 0;
    const feeds: Record<string, Tensor> = {};
    const result: number[] = [];
    for (const key of cache)
      feeds[key] = new ort.Tensor("float32", new Float32Array(0), [1, 1, 0, 128]);
    for (let n = 0; n < Math.min(768, encoded.length * 4 + 48); n++) {
      length += input.length;
      feeds.input_ids = new ort.Tensor("int64", BigInt64Array.from(input, BigInt), [
        1,
        input.length,
      ]);
      feeds.attention_mask = new ort.Tensor("int64", new BigInt64Array(length).fill(1n), [
        1,
        length,
      ]);
      const outputs = await session.run(feeds);
      const { dims, data } = outputs.logits;
      const offset = data.length - dims[dims.length - 1];
      let best = offset;
      for (let i = offset + 1; i < data.length; i++) if (data[i] > data[best]) best = i;
      const token = best - offset;
      for (const key of cache) {
        feeds[key].dispose();
        feeds[key] = outputs[key.replace("past_key_values.", "present.")];
      }
      outputs.logits.dispose();
      if ([1, 2, 16].includes(token))
        return tokenizer.decode(result, { skip_special_tokens: true }).trim() || text;
      result.push(token);
      input = [token];
    }
    return text;
  }
  return translate;
}
