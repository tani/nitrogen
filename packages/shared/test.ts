import assert from "node:assert/strict";
import { url } from "./index.ts";

assert.throws(() => url("file:///etc/passwd"));
