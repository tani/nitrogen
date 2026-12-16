import assert from "node:assert/strict";
import { toggle } from "./index.ts";

assert.deepEqual(toggle([], "a"), ["a"]);
assert.deepEqual(toggle(["a"], "a"), []);
