import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { transformSync } from "esbuild";
import { fixGhosttyMouseCleanup } from "./ghostty-web-mouse-cleanup.mjs";

const source = await readFile(new URL("../node_modules/ghostty-web/dist/ghostty-web.js", import.meta.url), "utf8");

test("rejects changed or duplicate pinned mouse listener sites", () => {
  const site = "this.mouseDownTarget = null";
  assert.throws(() => fixGhosttyMouseCleanup(source.replace(site, "")), /mouse cleanup changed/);
  assert.throws(() => fixGhosttyMouseCleanup(source + site), /mouse cleanup changed/);
});

test("cleanup with isOpen cleared removes only the retired terminal's document listeners", () => {
  const document = new EventTarget();
  const module = { exports: {} };
  const { code } = transformSync(fixGhosttyMouseCleanup(source), { format: "cjs" });
  vm.runInNewContext(code, { document, module, TextEncoder, TextDecoder });
  const { SelectionManager, Terminal } = module.exports;
  function pane() {
    const canvas = new EventTarget();
    canvas.contains = node => node === canvas;
    const term = Object.create(Terminal.prototype);
    term.isOpen = false; // Both dispose and failed open enter cleanup in this state.
    term.handleMouseUp = () => {};
    term.selectionManager = new SelectionManager(term, { getCanvas: () => canvas });
    document.addEventListener("mouseup", term.handleMouseUp);
    return term;
  }
  const counts = () => ["mousedown", "mouseup", "mousemove", "click"].map(type => getEventListeners(document, type).length);
  const live = pane();
  const retired = pane();
  assert.deepEqual(counts(), [2, 4, 2, 2]);
  retired.cleanupComponents();
  assert.deepEqual(counts(), [1, 2, 1, 1]);
  assert.ok(getEventListeners(document, "mouseup").includes(live.handleMouseUp));
  live.cleanupComponents();
  assert.deepEqual(counts(), [0, 0, 0, 0]);
});
