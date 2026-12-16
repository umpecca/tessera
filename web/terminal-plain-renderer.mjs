import { terminalThemeBackgroundKey } from "./terminal-cell-backgrounds.mjs";

const patch = Symbol.for("tessera.terminalPlainRenderer");
const experimentalRenderLine = Symbol.for("tessera.terminalPlainRenderer.renderLine");
const rendererStats = Symbol.for("tessera.terminalPlainRenderer.statistics");

function recordRow(renderer, path) {
  const stats = renderer[rendererStats];
  if (stats) stats[path]++;
}

// Overline (bit 16 of cell.underline) has no cell flag; the fast path
// leaves it to the underline painter too.
function isSimpleCell(cell) {
  return cell.width === 1 && !cell.flags && !cell.grapheme_len && !cell.hyperlink_id && !(cell.underline & 16)
    && (cell.codepoint === 0 || (cell.codepoint >= 32 && cell.codepoint <= 126));
}

// Only consecutive dense incremental paints can reuse pixels. Own two
// packed words per cell (ASCII + foreground, background), never pool objects.
// Cap storage at 256 KiB per renderer, excluding the row validity flags.
export function beginDenseRows(renderer, buffer, images) {
  const previous = renderer.tesseraPlainRows;
  const { cols, rows } = buffer;
  if (!renderer[rendererStats] || !renderer.lastCursorPosition || cols * rows > 32768 || renderer.lastViewportY
      || renderer.currentSelectionCoords || renderer.selectionManager?.hasSelection()
      || renderer.hoveredLinkRange || renderer.hoveredHyperlinkId || renderer.tesseraSearchRows?.size
      || renderer.tesseraKittyBelow || images?.hadVisibleTiles || images?.needsFullRender
      || images?.hadScrollbar || buffer.exports.tessera_sixel_image_count?.(buffer.handle)) return;
  const { ctx, fontFamily, fontSize, theme, devicePixelRatio, metrics } = renderer;
  const { width, height, baseline } = metrics;
  if (previous && previous.buffer === buffer && previous.ctx === ctx
      && previous.cols === cols && previous.rows === rows && previous.background === theme.background
      && previous.fontFamily === fontFamily && previous.fontSize === fontSize
      && previous.devicePixelRatio === devicePixelRatio && previous.width === width
      && previous.height === height && previous.baseline === baseline) {
    previous.active = true;
    return;
  }
  renderer.tesseraPlainRows = { active: true, buffer, ctx, cols, rows, background: theme.background, fontFamily, fontSize,
    devicePixelRatio, width, height, baseline, valid: new Uint8Array(rows),
    pixels: new Uint32Array(cols * rows * 2) };
}

// A sparse or unsupported frame may overwrite any of the saved pixels.
// Keep the bounded allocation for subsequent frames, but forget its contents.
export function finishDenseRows(renderer) {
  const cache = renderer.tesseraPlainRows;
  if (!cache) return;
  if (cache.active) {
    // Ghostty draws the cursor on top of the text after renderLine.
    cache.valid[renderer.lastCursorPosition.y] = 0;
    cache.active = false;
  } else {
    cache.valid.fill(0);
  }
}

function unchangedRow(cache, cells, row) {
  let offset = row * cache.cols * 2;
  let same = cache.valid[row] === 1;
  for (const cell of cells) {
    const text = (cell.codepoint << 24) | (cell.fg_r << 16) | (cell.fg_g << 8) | cell.fg_b;
    const background = (cell.bg_r << 16) | (cell.bg_g << 8) | cell.bg_b;
    if (cache.pixels[offset] !== text || cache.pixels[offset + 1] !== background) {
      same = false;
      cache.pixels[offset] = text;
      cache.pixels[offset + 1] = background;
    }
    offset += 2;
  }
  cache.valid[row] = 1;
  return same;
}

// Keep glyphs on their individual cell coordinates: drawing a whole string
// would allow kerning/ligatures to change the terminal's fixed grid.
export function installPlainRenderer(Renderer) {
  const proto = Renderer?.prototype;
  if (!proto || proto[patch] || typeof proto.renderLine !== "function") return;
  const original = proto.renderLine;
  const resize = proto.resize;
  if (resize) proto.resize = function(...args) {
    this.tesseraPlainRows = null;
    return resize.apply(this, args);
  };
  proto[experimentalRenderLine] = function(cells, row, cols) {
    // Selections, hovered links and search matches are drawn per cell.
    if (!cells.length || this.currentSelectionCoords || this.hoveredLinkRange || this.tesseraSearchRows?.has(row)) {
      if (this.tesseraPlainRows) this.tesseraPlainRows.active = false;
      recordRow(this, "originalRows");
      return original.call(this, cells, row, cols);
    }
    let simpleCells = 0;
    for (const cell of cells) {
      if (isSimpleCell(cell)) simpleCells++;
    }
    const hybrid = simpleCells !== cells.length;
    // Complex glyphs can overhang their row. Repaint through the remainder
    // of this frame and do not reuse it as a reference for the next one.
    if (simpleCells === 0 || (hybrid
        && (typeof this.renderCellBackground !== "function" || typeof this.renderCellText !== "function"))) {
      if (this.tesseraPlainRows) this.tesseraPlainRows.active = false;
      recordRow(this, "originalRows");
      return original.call(this, cells, row, cols);
    }
    recordRow(this, hybrid ? "hybridRows" : "fastRows");
    const cache = this.tesseraPlainRows;
    if (cache?.active) {
      if (hybrid || cols !== cache.cols || cells.length !== cols || row < 0 || row >= cache.rows) {
        cache.active = false;
      } else if (unchangedRow(cache, cells, row)) return;
    }
    const { ctx, metrics } = this;
    const y = row * metrics.height;
    ctx.fillStyle = this.theme.background;
    ctx.fillRect(0, y, cols * metrics.width, metrics.height);
    // Kitty images under cell backgrounds, then under text, as in the
    // ordinary row painter (terminal-sixel-renderer.mjs).
    const below = this.tesseraKittyBelow;
    below?.(row, false);

    // Match Ghostty's background-first ordering so later cell backgrounds
    // cannot cover glyphs. Adjacent cells of one color share a single fill.
    // A cell already on the row's colour needs no fill of its own.
    const rowKey = terminalThemeBackgroundKey(this);
    let backgroundStart = -1;
    let backgroundKey = -1;
    for (let col = 0; col <= cells.length; col++) {
      const cell = cells[col];
      const simple = cell && isSimpleCell(cell);
      const cellKey = simple ? (cell.bg_r << 16) | (cell.bg_g << 8) | cell.bg_b : -1;
      const key = cellKey === rowKey ? -1 : cellKey;
      if (key !== backgroundKey && backgroundStart >= 0) {
        ctx.fillStyle = this.rgbToCSS(
          (backgroundKey >> 16) & 255,
          (backgroundKey >> 8) & 255,
          backgroundKey & 255,
        );
        ctx.fillRect(
          backgroundStart * metrics.width,
          y,
          (col - backgroundStart) * metrics.width,
          metrics.height,
        );
      }
      if (key !== backgroundKey) {
        backgroundStart = key >= 0 ? col : -1;
        backgroundKey = key;
      }
      if (cell && !simple && cell.width !== 0) {
        this.renderCellBackground(cell, col, row);
      }
    }
    below?.(row, true);

    const normalFont = `${this.fontSize}px ${this.fontFamily}`;
    let normalFontSelected = false;
    let foregroundKey = -1;
    for (let col = 0; col < cells.length; col++) {
      const cell = cells[col];
      if (!isSimpleCell(cell)) {
        if (cell.width !== 0) this.renderCellText(cell, col, row);
        normalFontSelected = false;
        foregroundKey = -1;
        continue;
      }
      const code = cell.codepoint;
      if (code <= 32) continue;
      if (!normalFontSelected) {
        ctx.font = normalFont;
        normalFontSelected = true;
      }
      const key = (cell.fg_r << 16) | (cell.fg_g << 8) | cell.fg_b;
      if (key !== foregroundKey) {
        ctx.fillStyle = this.rgbToCSS(cell.fg_r, cell.fg_g, cell.fg_b);
        foregroundKey = key;
      }
      ctx.fillText(String.fromCharCode(code), col * metrics.width, y + metrics.baseline);
    }
  };
  proto[patch] = true;
}

export function setPlainRendererEnabled(renderer, enabled) {
  if (!renderer) return;
  renderer.tesseraPlainRows = null;
  if (enabled === true && typeof renderer[experimentalRenderLine] === "function") {
    if (renderer.renderLine !== renderer[experimentalRenderLine]) {
      renderer[rendererStats] = { fastRows: 0, hybridRows: 0, originalRows: 0 };
    }
    renderer.renderLine = renderer[experimentalRenderLine];
    return;
  }
  // Stable mode inherits Ghostty's original prototype method, so it adds no
  // branch or wrapper call to the normal per-row rendering path.
  delete renderer[rendererStats];
  delete renderer.renderLine;
}

export function plainRendererStatistics(renderer) {
  if (!renderer || renderer.renderLine !== renderer[experimentalRenderLine]) return null;
  const stats = renderer[rendererStats] || { fastRows: 0, hybridRows: 0, originalRows: 0 };
  return { ...stats, totalRows: stats.fastRows + stats.hybridRows + stats.originalRows };
}
