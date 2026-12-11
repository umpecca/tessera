import { safeCodePointString } from "./unicode-codepoint.mjs";

// Box-drawing and block characters (U+2500-U+259F) are a TUI's borders, so
// they end an address as whitespace does.
const httpURLPattern = /\bhttps?:\/\/[^\s<>"'\u0000-\u001f─-▟]+/giu;
const urlCharacter = /^[^\s<>"'\u0000-\u001f─-▟]$/u;
const boxCharacter = /^[─-▟]$/u;
const urlLikeText = /[\d/?&=%#._~+-]/u;
const httpPrefix = /^https?:\/\//iu;
const httpScheme = /^https?:/iu;
const maxHardWrappedRows = 8;
const simpleTrailingPunctuation = /[.,;:!?]$/u;
const closingPairs = {
  ")": "(",
  "]": "[",
  "}": "{",
};

// One entry per character, so an offset into the row's text maps to its cell:
// the spacer cell after a wide character is left out, and a character outside
// the BMP (an emoji, most Nerd Font icons) is one entry, not two.
function lineCells(line, y) {
  const cells = [];
  for (let x = 0; x < line.length; x += 1) {
    const cell = line.getCell(x);
    if (cell?.getWidth?.() === 0) {
      continue;
    }
    const codepoint = cell?.getCodepoint?.() ?? cell?.getCode?.() ?? 0;
    cells.push({
      text: codepoint >= 32 ? safeCodePointString(codepoint) : " ",
      x,
      y,
    });
  }
  return cells;
}

const isBlank = (cell) => cell.text === " ";
const isBox = (cell) => boxCharacter.test(cell.text);

// The rows a row is soft-wrapped together with. isWrapped marks a row that
// continues the one above it, as in xterm.js (the core's wrap_continuation).
function softWrappedRows(buffer, y) {
  let start = y;
  while (start > 0 && buffer.getLine(start)?.isWrapped) {
    start -= 1;
  }
  let end = y;
  while (end + 1 < buffer.length && buffer.getLine(end + 1)?.isWrapped) {
    end += 1;
  }
  return [start, end];
}

// Whether an address runs to the right edge of its row, or of the box around
// it, so the program may have carried the rest onto the next row. One blank
// cell is allowed for programs that keep off the last column.
function endsAtEdge(rowCells, last) {
  const after = rowCells.filter((cell) => cell.x > last.x);
  const border = after.findIndex(isBox);
  const gap = border < 0 ? after : after.slice(0, border);
  return gap.length <= 1 && gap.every(isBlank);
}

// The rest of a hard-wrapped address on the next row: the first run of
// address characters inside the same box, starting no further right than the
// address did. It must look like part of an address, or be all the row holds
// there, so a sentence on the next row is not taken for one.
function continuation(buffer, row, first, firstRowCells) {
  const line = buffer.getLine(row);
  if (!line || line.isWrapped) {
    return null;
  }
  const leftBorder = firstRowCells.filter((cell) => cell.x < first.x && isBox(cell)).at(-1);
  const left = leftBorder ? leftBorder.x + 1 : 0;
  const cells = lineCells(line, row).filter((cell) => cell.x >= left);
  const start = cells.findIndex((cell) => !isBlank(cell));
  if (start < 0 || cells[start].x > first.x || !urlCharacter.test(cells[start].text)) {
    return null;
  }
  let end = start;
  while (end + 1 < cells.length && urlCharacter.test(cells[end + 1].text)) {
    end += 1;
  }
  const run = cells.slice(start, end + 1);
  const text = run.map((cell) => cell.text).join("");
  if (httpPrefix.test(text)) {
    return null;
  }
  const rest = cells.slice(end + 1);
  const border = rest.findIndex(isBox);
  const aloneInBox = (border < 0 ? rest : rest.slice(0, border)).every(isBlank);
  if (!urlLikeText.test(text) && !aloneInBox) {
    return null;
  }
  return { cells: run, rowCells: cells };
}

function trimURLPunctuation(value) {
  let url = value;
  while (simpleTrailingPunctuation.test(url)) {
    url = url.slice(0, -1);
  }

  let changed = true;
  while (changed && url.length > 0) {
    changed = false;
    const closing = url.at(-1);
    const opening = closingPairs[closing];
    if (!opening) {
      continue;
    }
    const openingCount = [...url].filter((character) => character === opening).length;
    const closingCount = [...url].filter((character) => character === closing).length;
    if (closingCount > openingCount) {
      url = url.slice(0, -1);
      changed = true;
    }
  }
  return url;
}

function safeHTTPURL(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? value : "";
  } catch {
    return "";
  }
}

export class WrappedHTTPLinkProvider {
  constructor(terminal, openURL = (url) => window.open(url, "_blank", "noopener,noreferrer")) {
    this.terminal = terminal;
    this.openURL = openURL;
  }

  provideLinks(y, callback) {
    const buffer = this.terminal.buffer.active;
    if (!buffer.getLine(y)) {
      callback(undefined);
      return;
    }

    // An address the program broke onto this row starts above it, so the scan
    // begins a few rows up and keeps the addresses that reach this row.
    const [groupStart, groupEnd] = softWrappedRows(buffer, y);
    let row = groupStart;
    for (let back = 0; back < maxHardWrappedRows && row > 0; back += 1) {
      row = softWrappedRows(buffer, row - 1)[0];
    }

    const links = [];
    const taken = new Set();
    while (row <= groupEnd) {
      const [start, end] = softWrappedRows(buffer, row);
      for (const found of this.addressesIn(buffer, start, end, taken)) {
        if (found.cells.some((cell) => cell.y >= groupStart && cell.y <= groupEnd)) {
          links.push(...this.segments(found));
        }
      }
      row = end + 1;
    }

    callback(links.length > 0 ? links : undefined);
  }

  addressesIn(buffer, startRow, endRow, taken) {
    const characters = [];
    const rows = new Map();
    for (let row = startRow; row <= endRow; row += 1) {
      const line = buffer.getLine(row);
      if (!line) {
        break;
      }
      const cells = lineCells(line, row);
      rows.set(row, cells);
      characters.push(...cells);
    }

    const offsets = new Map();
    let text = "";
    characters.forEach((character, index) => {
      offsets.set(text.length, index);
      text += character.text;
    });

    const found = [];
    httpURLPattern.lastIndex = 0;
    for (const match of text.matchAll(httpURLPattern)) {
      const index = offsets.get(match.index);
      if (index == null) {
        continue;
      }
      const cells = characters.slice(index, index + [...match[0]].length);
      if (cells.some((cell) => taken.has(`${cell.y}:${cell.x}`))) {
        continue;
      }

      // Follow an address the program broke at the edge of its row or box.
      let last = cells.at(-1);
      let lastRowCells = rows.get(last.y);
      for (let joined = 0; joined < maxHardWrappedRows && endsAtEdge(lastRowCells, last); joined += 1) {
        const piece = continuation(buffer, last.y + 1, cells[0], rows.get(cells[0].y));
        if (!piece) {
          break;
        }
        cells.push(...piece.cells);
        last = cells.at(-1);
        lastRowCells = piece.rowCells;
      }

      const detected = trimURLPunctuation(cells.map((cell) => cell.text).join(""));
      const url = safeHTTPURL(detected);
      if (!url) {
        continue;
      }
      const used = cells.slice(0, [...detected].length);
      for (const cell of used) {
        taken.add(`${cell.y}:${cell.x}`);
      }
      found.push({ url, text: detected, cells: used });
    }
    return found;
  }

  // One link per row the address covers, each opening the whole address.
  segments({ url, text, cells }) {
    const links = [];
    let segmentStart = 0;
    while (segmentStart < cells.length) {
      const row = cells[segmentStart].y;
      let segmentEnd = segmentStart;
      while (segmentEnd + 1 < cells.length && cells[segmentEnd + 1].y === row) {
        segmentEnd += 1;
      }
      const first = cells[segmentStart];
      const last = cells[segmentEnd];
      links.push({
        text,
        range: {
          start: { x: first.x, y: first.y },
          end: { x: last.x, y: last.y },
        },
        activate: (event) => {
          if (event.ctrlKey || event.metaKey) {
            this.openURL(url);
          }
        },
      });
      segmentStart = segmentEnd + 1;
    }
    return links;
  }

  dispose() {}
}

// The extent of an OSC 8 link: the cells around (x, y) with the same id,
// following it across row ends in both directions.
function hyperlinkRange(buffer, id, y, x) {
  const lines = new Map();
  const line = (row) => {
    if (!lines.has(row)) lines.set(row, row >= 0 && row < buffer.length ? buffer.getLine(row) : undefined);
    return lines.get(row);
  };
  const linked = (row, col) => line(row)?.getCell(col)?.getHyperlinkId?.() === id;

  const start = { x, y };
  for (;;) {
    if (start.x > 0) {
      if (!linked(start.y, start.x - 1)) break;
      start.x -= 1;
      continue;
    }
    const last = (line(start.y - 1)?.length ?? 0) - 1;
    if (last < 0 || !linked(start.y - 1, last)) break;
    start.y -= 1;
    start.x = last;
  }

  const end = { x, y };
  for (;;) {
    const last = line(end.y).length - 1;
    if (end.x < last) {
      if (!linked(end.y, end.x + 1)) break;
      end.x += 1;
      continue;
    }
    if (!linked(end.y + 1, 0)) break;
    end.y += 1;
    end.x = 0;
  }
  return { start, end };
}

// OSC 8 hyperlinks. The core gives each link's cells an id of their own and
// resolves a cell to its URI (terminal.hyperlinkUriAt). This replaces
// ghostty-web's provider, which asks for the URI by id alone and would open
// whatever scheme it got, javascript: included. Only http and https open,
// as for detected URLs; any URI is reported to onHover, which shows it.
export class HyperlinkProvider {
  constructor(terminal, { onHover = () => {}, openURL = (url) => window.open(url, "_blank", "noopener,noreferrer") } = {}) {
    this.terminal = terminal;
    this.onHover = onHover;
    this.openURL = openURL;
  }

  provideLinks(y, callback) {
    const buffer = this.terminal.buffer.active;
    const line = buffer.getLine(y);
    if (!line) {
      callback(undefined);
      return;
    }
    const links = [];
    const seen = new Set();
    for (let x = 0; x < line.length; x += 1) {
      const id = line.getCell(x)?.getHyperlinkId?.() ?? 0;
      if (!id || seen.has(id)) {
        continue;
      }
      seen.add(id);
      const uri = this.terminal.hyperlinkUriAt?.(y, x) ?? "";
      if (!uri) {
        continue;
      }
      const url = safeHTTPURL(uri);
      links.push({
        text: uri,
        range: hyperlinkRange(buffer, id, y, x),
        activate: (event) => {
          if (url && (event.ctrlKey || event.metaKey)) {
            this.openURL(url);
          }
        },
        hover: (hovered) => this.onHover(hovered ? uri : ""),
      });
    }
    callback(links.length > 0 ? links : undefined);
  }

  dispose() {}
}

// ghostty-web's address detector opens what it finds with window.open, and
// reads one row at a time with ranges that drift after wide characters.
// WrappedHTTPLinkProvider finds http and https addresses itself (across
// hard wraps, routed through the embedder's openURL), so this drops the
// detector's own copies of them, which would otherwise take the click on
// their row. Other schemes it detects (mailto:, ssh:) keep its handling.
export class RoutedLinkProvider {
  constructor(provider) {
    this.provider = provider;
  }

  provideLinks(y, callback) {
    this.provider.provideLinks(y, (links) => {
      const others = links?.filter((link) => !httpScheme.test(link.text));
      callback(others?.length ? others : undefined);
    });
  }

  dispose() {
    this.provider.dispose?.();
  }
}

// Puts replace(builtIn) in place of one of ghostty-web's own providers,
// keeping its place in the order (OSC 8 ahead of the URL detectors). Returns
// false, changing nothing, when the pinned ghostty-web no longer has it where
// expected.
export function replaceLinkProvider(detector, isBuiltIn, replace) {
  const providers = Array.isArray(detector?.providers) ? detector.providers : null;
  const index = providers?.findIndex(isBuiltIn) ?? -1;
  if (index < 0) {
    return false;
  }
  providers[index] = replace(providers[index]);
  detector.invalidateCache?.();
  return true;
}
