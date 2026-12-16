import assert from "node:assert/strict";
import fs from "node:fs/promises";
import test from "node:test";
import { markGhosttyPaintRows } from "./ghostty-web-paint-rows.mjs";

test("only the six pinned canvas row reads opt into borrowing", async () => {
  const source = await fs.readFile(new URL("../node_modules/ghostty-web/dist/ghostty-web.js", import.meta.url), "utf8");
  const patched = markGhosttyPaintRows(source);
  const marked = /A\.getLine\(([^)]*), this\)/g;
  assert.equal([...patched.matchAll(marked)].length, 6);
  assert.equal(patched.replaceAll(marked, "A.getLine($1)"), source);
  assert.throws(() => markGhosttyPaintRows(source.replace("A.getLine(I.y)", "A.getLine(other)")), /row reads changed/);
  assert.throws(() => markGhosttyPaintRows(source.replace("A.getLine(t)", "A.getLine(t); A.getLine(t)")), /row reads changed/);
});
