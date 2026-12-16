export function readMetadata(code: string) {
  const start = /^[ \t\uFEFF]*\/\/[ \t]*==UserScript==[ \t]*\r?\n/m.exec(code);
  if (!start) return;
  const rest = code.slice(start.index + start[0].length);
  const end = /^[ \t]*\/\/[ \t]*==\/UserScript==[ \t]*$/m.exec(rest);
  if (!end?.index) return;
  const meta = new Map<string, string[]>();
  for (const line of rest.slice(0, end.index).split("\n")) {
    const m = /^\s*\/\/\s*@([\w-]+)\b(.*)$/.exec(line.trimEnd());
    if (!m) continue;
    const values = meta.get(m[1]);
    const value = m[2].trim();
    if (values) values.push(value);
    else meta.set(m[1], [value]);
  }
  return meta;
}
