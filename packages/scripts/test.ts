import assert from "node:assert/strict";
import compile from "./compile.ts";

const script = { name: "test", pattern: "https://*.example.org/a*", code: "document.title='ok'" };
assert.equal(compile(script).rule.all_frames, false);
const parse = (tags: string[]) =>
  compile({
    ...script,
    code: `// ==UserScript==\r\n${tags.map((t) => "// @" + t).join("\r\n")}\r\n// ==/UserScript==\r\n`,
  });
const { rule } = parse([
  "match https://example.net/*",
  "match https://example.com/*",
  "exclude *private*",
  "noframes",
  "run-at document-start",
]);
assert.deepEqual(rule.matches, ["https://example.net/*", "https://example.com/*"]);
assert.deepEqual(rule.exclude_globs, ["*private*"]);
assert.equal(rule.all_frames, false);
assert.equal(rule.run_at, "document_start");
assert.throws(() => parse(["grant GM_unknown"]), /GM_unknown/);
assert.throws(() => parse(["require http://example.net/source.js"]), /HTTPS/);
assert.throws(() => parse(["match file:///*"]), /URL/);
assert.throws(() => parse(["exclude /private/"]), /グロブ/);
