import assert from "node:assert/strict";
import { Request } from "@ghostery/adblocker-electron";
import { attach, engine } from "./index.ts";

assert(
  engine.match(
    Request.fromRawDetails({
      url: "https://doubleclick.net/a.js",
      sourceUrl: "https://example.org",
      type: "script",
    }),
  ).match,
);
assert.equal(typeof attach, "function");
