import { installTerminalViewportReader } from "./terminal-viewport.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  installPlainRenderer,
  plainRendererStatistics,
  setPlainRendererEnabled,
} from "./terminal-plain-renderer.mjs";

function fixture(experimental = true) {
  const calls = [];
  const styles = [];
  class Renderer {
    renderLine(...args) { calls.push(["fallback", ...args]); }
    renderCellBackground(...args) { calls.push(["original-background", ...args]); }
    renderCellText(...args) { calls.push(["original-text", ...args]); }
    rgbToCSS(r, g, b) { return `rgb(${r}, ${g}, ${b})`; }
  }
  installPlainRenderer(Renderer);
  installPlainRenderer(Renderer);
  const renderer = new Renderer();
  const ctx = {
    fillRect(...args) {
      calls.push(["background", ...args]);
      styles.push(["background", this.fillStyle]);
    },
    fillText(...args) {
      calls.push(["text", ...args]);
      styles.push(["text", this.fillStyle]);
    },
  };
  Object.assign(renderer, {
    ctx,
    metrics: { width: 9, height: 18, baseline: 14 },
    theme: { background: "#000" }, fontSize: 14, fontFamily: "Fira Code",
  });
  setPlainRendererEnabled(renderer, experimental);
  const cell = { codepoint: 65, width: 1, flags: 0, grapheme_len: 0, hyperlink_id: 0,
    fg_r: 220, fg_g: 220, fg_b: 220, bg_r: 0, bg_g: 0, bg_b: 0 };
  return { renderer, cell, calls, styles };
}

test("stable mode uses Ghostty's original renderer", () => {
  const {renderer, cell, calls} = fixture(false);
  const cells = [cell];
  renderer.renderLine(cells, 0, 1);
  assert.deepEqual(calls, [["fallback", cells, 0, 1]]);
  assert.equal(Object.hasOwn(renderer, "renderLine"), false);
});

test("renderer mode can switch on an open terminal", () => {
  const {renderer, cell, calls} = fixture(false);
  setPlainRendererEnabled(renderer, true);
  renderer.renderLine([cell], 0, 1);
  assert.equal(calls[0][0], "background");
  assert.equal(Object.hasOwn(renderer, "renderLine"), true);
  assert.deepEqual(plainRendererStatistics(renderer), {
    fastRows: 1, hybridRows: 0, originalRows: 0, totalRows: 1,
  });

  calls.length = 0;
  setPlainRendererEnabled(renderer, false);
  const cells = [cell];
  renderer.renderLine(cells, 0, 1);
  assert.deepEqual(calls, [["fallback", cells, 0, 1]]);
  assert.equal(Object.hasOwn(renderer, "renderLine"), false);
  assert.equal(plainRendererStatistics(renderer), null);

  setPlainRendererEnabled(renderer, true);
  assert.deepEqual(plainRendererStatistics(renderer), {
    fastRows: 0, hybridRows: 0, originalRows: 0, totalRows: 0,
  });
});

test("plain rows preserve grid positions and clear the full row, including blank cells", () => {
  const {renderer, cell, calls} = fixture();
  renderer.renderLine([cell, {...cell, codepoint:32}, {...cell, codepoint:66}, {...cell, codepoint:0}], 2, 8);
  assert.deepEqual(calls, [["background",0,36,72,18], ["text","A",0,50], ["text","B",18,50]]);
  assert.equal(renderer.ctx.font, "14px Fira Code");
  assert.equal(renderer.ctx.fillStyle, "rgb(220, 220, 220)");
});

test("mixed foreground colors stay on the experimental path", () => {
  const {renderer, cell, calls, styles} = fixture();
  renderer.renderLine([
    cell,
    {...cell, codepoint: 66, fg_r: 240, fg_g: 80, fg_b: 70},
    {...cell, codepoint: 67, fg_r: 240, fg_g: 80, fg_b: 70},
    {...cell, codepoint: 68},
  ], 1, 4);
  assert.deepEqual(calls, [
    ["background", 0, 18, 36, 18],
    ["text", "A", 0, 32],
    ["text", "B", 9, 32],
    ["text", "C", 18, 32],
    ["text", "D", 27, 32],
  ]);
  assert.deepEqual(styles, [
    ["background", "#000"],
    ["text", "rgb(220, 220, 220)"],
    ["text", "rgb(240, 80, 70)"],
    ["text", "rgb(240, 80, 70)"],
    ["text", "rgb(220, 220, 220)"],
  ]);
});

test("adjacent background colors are merged before text is painted", () => {
  const {renderer, cell, calls, styles} = fixture();
  renderer.renderLine([
    {...cell, bg_r: 20, bg_g: 40, bg_b: 60},
    {...cell, codepoint: 66, bg_r: 20, bg_g: 40, bg_b: 60},
    {...cell, codepoint: 67},
    {...cell, codepoint: 68, bg_r: 90, bg_g: 30, bg_b: 10},
  ], 2, 6);
  assert.deepEqual(calls.slice(0, 3), [
    ["background", 0, 36, 54, 18],
    ["background", 0, 36, 18, 18],
    ["background", 27, 36, 9, 18],
  ]);
  assert.deepEqual(styles.slice(0, 3), [
    ["background", "#000"],
    ["background", "rgb(20, 40, 60)"],
    ["background", "rgb(90, 30, 10)"],
  ]);
  assert.ok(calls.slice(3).every(call => call[0] === "text"));
});

test("hybrid rows preserve two-pass ordering around complex cells", () => {
  const {renderer, cell, calls} = fixture();
  const background = {bg_r: 20, bg_g: 40, bg_b: 60};
  const complex = {...cell, codepoint: 66, flags: 1, ...background};
  renderer.renderLine([{...cell, ...background}, complex, {...cell, codepoint: 67, ...background}], 2, 3);
  assert.deepEqual(calls.map(call => call[0]), [
    "background", "background", "original-background", "background",
    "text", "original-text", "text",
  ]);
  assert.strictEqual(calls[2][1], complex);
  assert.strictEqual(calls[5][1], complex);
  assert.deepEqual(plainRendererStatistics(renderer), {
    fastRows: 0, hybridRows: 1, originalRows: 0, totalRows: 1,
  });
});

for (const change of [{flags:1}, {width:2}, {codepoint:0x2588}, {codepoint:0x1f600},
  {codepoint:9}, {grapheme_len:1}, {hyperlink_id:1}]) {
  test(`hybrid row delegates only the complex cell: ${JSON.stringify(change)}`, () => {
    const {renderer, cell, calls} = fixture();
    const complex = {...cell, ...change};
    const cells = [cell, complex];
    renderer.renderLine(cells, 2, 8);
    assert.equal(calls.some(call => call[0] === "fallback"), false);
    assert.ok(calls.some(call => call[0] === "text" && call[1] === "A"));
    assert.ok(calls.some(call => call[0] === "original-background" && call[1] === complex));
    assert.ok(calls.some(call => call[0] === "original-text" && call[1] === complex));
  });
}

test("zero-width cells stay skipped inside hybrid rows", () => {
  const {renderer, cell, calls} = fixture();
  renderer.renderLine([cell, {...cell, width: 0}], 0, 2);
  assert.deepEqual(calls.map(call => call[0]), ["background", "text"]);
  assert.equal(plainRendererStatistics(renderer).hybridRows, 1);
});

test("fully complex rows use the original row renderer", () => {
  const {renderer, cell, calls} = fixture();
  const cells = [{...cell, flags: 1}, {...cell, codepoint: 66, flags: 1}];
  renderer.renderLine(cells, 2, 8);
  assert.deepEqual(calls, [["fallback", cells, 2, 8]]);
  assert.equal(plainRendererStatistics(renderer).originalRows, 1);
});

test("hybrid mode falls back when Ghostty cell methods are unavailable", () => {
  const {renderer, cell, calls} = fixture();
  renderer.renderCellText = null;
  const cells = [cell, {...cell, flags: 1}];
  renderer.renderLine(cells, 2, 8);
  assert.deepEqual(calls, [["fallback", cells, 2, 8]]);
});

for (const key of ["currentSelectionCoords", "hoveredLinkRange"]) {
  test(`${key} retains normal rendering`, () => {
    const {renderer, cell, calls} = fixture();
    renderer[key] = {};
    renderer.renderLine([cell], 0, 1);
    assert.equal(calls[0][0], "fallback");
  });
}

test("rows with search matches retain normal rendering, other rows stay fast", () => {
  const {renderer, cell, calls} = fixture();
  renderer.tesseraSearchRows = new Map([[3, [[0, 0, true]]]]);
  renderer.renderLine([cell], 3, 1);
  assert.equal(calls[0][0], "fallback");
  calls.length = 0;
  renderer.renderLine([cell], 2, 1);
  assert.ok(!calls.some(call => call[0] === "fallback"));
});

test("overlined cells leave the fast path for the cell painters", () => {
  const {renderer, cell, calls} = fixture();
  renderer.renderLine([cell, {...cell, codepoint: 66, underline: 16}], 0, 2);
  assert.ok(calls.some(call => call[0] === "original-text" && call[1].codepoint === 66));
  assert.ok(!calls.some(call => call[0] === "original-text" && call[1].codepoint === 65), "plain cells stay fast");
});

test("plain rows give Kitty images behind text their two layers", () => {
  const {renderer, cell, calls} = fixture();
  renderer.tesseraKittyBelow = (row, underText) => calls.push(["kitty", row, underText]);
  renderer.renderLine([cell, {...cell, codepoint: 66, flags: 1}], 3, 2);
  const order = calls.map(call => call[0] === "kitty" ? `kitty ${call[2]}` : call[0]);
  assert.deepEqual(order.slice(0, 4), ["background", "kitty false", "original-background", "kitty true"],
    "row fill, under backgrounds, cell backgrounds, under text");
  assert.ok(order.indexOf("kitty true") < order.indexOf("text"), "before the text");
});

// Drive the viewport reader and the real plain painter together. Reuse the
// same mutable cells between frames, like the Ghostty decoder's cell pool.
function denseFixture() {
  const { renderer, cell, calls } = fixture();
  const cells = Array.from({ length: 10 }, () => ({ ...cell }));
  const buffer = {
    cols: 1, rows: cells.length, dirty: cells.length,
    exports: { tessera_sixel_viewport_row() { return 1; } },
    getViewport() { return cells; },
    getLine(row) { return [this.getViewport()[row]]; },
    isRowDirty(row) { return row < this.dirty; },
    needsFullRedraw() { return this.full; },
    viewportBufferPtr: 1, viewportBufferSize: 64, update() {},
    parseCellsIntoPool() { this.cellPool = [cell]; },
  };
  renderer.lastCursorPosition = { y: 9 };
  const proto = renderer.constructor.prototype;
  proto.render = function(buffer) {
    for (let row = 0; row < buffer.dirty; row++) this.renderLine(buffer.getLine(row), row, 1);
  };
  installTerminalViewportReader(renderer.constructor);
  const paint = (...args) => {
    calls.length = 0;
    renderer.render(buffer, ...args);
    return calls.filter(([kind]) => kind === "background").map(call => call[2] / renderer.metrics.height);
  };
  return { renderer, buffer, cells, paint, calls };
}

test("dense simple rows compare characters and both colors, excluding the previous cursor", () => {
  const { renderer, cells, paint } = denseFixture();
  assert.equal(paint().length, 10);
  assert.deepEqual(paint(), [9]);
  cells[1].codepoint++;
  cells[3].fg_b++;
  cells[6].bg_g++;
  renderer.lastCursorPosition.y = 2;
  assert.deepEqual([...new Set(paint())], [1, 3, 6, 9]);
  assert.deepEqual([...new Set(paint())], [2]);
  assert.equal(denseFixture().paint().length, 10);
});

test("full and sparse paints, graphics and overlays invalidate dense rows", () => {
  const { renderer, buffer, paint } = denseFixture();
  for (const args of [[true], [false, 1], [false, 0, {}, 1],
    [false, 0, { sixelRenderer: { hadVisibleTiles: true } }]]) {
    paint();
    assert.deepEqual(paint(), [9]);
    assert.equal(paint(...args).length, 10);
    assert.equal(paint().length, 10);
  }
  for (const [target, key, value] of [[buffer, "full", true], [renderer, "hoveredHyperlinkId", 2],
    [renderer, "selectionManager", { hasSelection: () => true }], [renderer, "tesseraSearchRows", new Set([12])],
    [buffer.exports, "tessera_sixel_image_count", () => 1]]) {
    target[key] = value;
    assert.equal(paint().length, 10);
    delete target[key];
    assert.equal(paint().length, 10);
  }
  buffer.dirty = 1;
  assert.deepEqual(paint(), [0]);
  buffer.dirty = 10;
  assert.equal(paint().length, 10);
  renderer.fontSize++;
  assert.equal(paint().length, 10);
  renderer.theme.background = "#000000";
  assert.equal(paint().length, 10);
});

test("complex cells, errors and very large grids cannot leave reusable rows", () => {
  const { renderer, cells, buffer, paint, calls } = denseFixture();
  paint();
  cells[1].codepoint = 0x754c;
  paint();
  assert.ok(calls.some(([kind, , row]) => kind === "fallback" && row === 1));
  cells[1].codepoint = 65;
  assert.equal(paint().length, 10);
  const fill = renderer.ctx.fillText;
  renderer.ctx.fillText = () => { throw new Error("paint failed"); };
  assert.throws(paint, /paint failed/);
  renderer.ctx.fillText = fill;
  assert.equal(paint().length, 10);
  setPlainRendererEnabled(renderer, false);
  assert.equal(renderer.tesseraPlainRows, null);
  setPlainRendererEnabled(renderer, true);
  buffer.rows = 32769;
  paint();
  assert.equal(renderer.tesseraPlainRows, null);
});
