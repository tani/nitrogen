import { url } from "@nitrogen-browser/shared";

export async function read(x: string) {
  const r = await fetch(url(x), {
    signal: AbortSignal.timeout(12000),
    credentials: "omit",
  });
  if (!r.ok) throw Error("HTTP " + r.status);
  return r.text();
}
