import { normalizeTN3270Model } from "./tn3270-screen.mjs";

export const tn3270PaneKind = "tn3270";
export const defaultTN3270Port = 23;
export const defaultTN3270TLSPort = 992;
export { normalizeTN3270Model };

/** host:port for a typed address, or "" when it isn't one. */
export function normalizeTN3270Target(value, tls = false) {
  let raw = String(value || "").trim();
  if (!raw) return "";
  if (!raw.includes("://")) raw = `tn3270://${raw}`;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return "";
  }
  if (parsed.protocol !== "tn3270:" || parsed.username || parsed.password || !parsed.hostname || parsed.pathname || parsed.search || parsed.hash) {
    return "";
  }
  const port = parsed.port ? Number(parsed.port) : (tls ? defaultTN3270TLSPort : defaultTN3270Port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return "";
  return `${parsed.hostname.toLowerCase()}:${port}`;
}

const functionKey = /^F([1-9]|1[0-2])$/;

/**
 * Maps a keydown to a 3270 action: a key name from tn3270KeyNames,
 * { char } to type, or null to leave the event alone (browser copy/paste,
 * Tessera's own shortcuts such as Ctrl/Cmd +/-/0 zoom, bare modifiers).
 */
export function tn3270KeyAction(event) {
  const primary = event.ctrlKey || event.metaKey;
  if (primary && !event.altKey) {
    if (event.key === "Delete") return "erase-eof";
    return null;
  }
  const match = functionKey.exec(event.key);
  if (match) {
    const number = Number(match[1]);
    if (event.altKey) return number <= 3 ? `pa${number}` : null;
    return `pf${event.shiftKey ? number + 12 : number}`;
  }
  switch (event.key) {
    case "Enter": return event.shiftKey ? "newline" : "enter";
    case "Escape": return event.shiftKey ? "clear" : "reset";
    case "Tab": return event.shiftKey ? "backtab" : "tab";
    case "Backspace": return "erase";
    case "Delete": return "delete";
    case "Insert": return "insert";
    case "Home": return "home";
    case "End": return "field-end";
    case "ArrowLeft": return "left";
    case "ArrowRight": return "right";
    case "ArrowUp": return "up";
    case "ArrowDown": return "down";
    case "Pause": return "clear";
  }
  if (event.key.length === 1 && !event.isComposing) return { char: event.key };
  return null;
}

export const tn3270LineHeight = 1.2;

/**
 * Font size in pixels that fits rows (plus the status line) by cols cells
 * inside width by height. charWidth is the advance of one character at a
 * 1px font size; zoom scales the fitted size.
 */
export function tn3270FitFontSize({ width, height, rows, cols, charWidth, zoom = 1 }) {
  if (!(width > 0) || !(height > 0) || !(charWidth > 0)) return 0;
  const fit = Math.min(width / (cols * charWidth), height / ((rows + 1) * tn3270LineHeight));
  return Math.max(4, Math.floor(fit * zoom * 100) / 100);
}

export const tn3270ZoomSteps = Object.freeze([1, 1.25, 1.5, 2, 2.5, 3, 4]);

export function nextTN3270Zoom(zoom, action) {
  if (action === "zoom-fit") return 1;
  const index = tn3270ZoomSteps.indexOf(zoom);
  const current = index < 0 ? 0 : index;
  const next = action === "zoom-in" ? Math.min(current + 1, tn3270ZoomSteps.length - 1) : Math.max(current - 1, 0);
  return tn3270ZoomSteps[next];
}

const inputErrors = { locked: "X SYSTEM", protected: "X Protected", numeric: "X Numeric", overflow: "X Overflow" };

/** Operator information area (status line) segments. */
export function tn3270StatusLine({ screen, mode, connected }) {
  const protocol = mode === "tn3270e" ? "TN3270E" : mode === "tn3270" ? "TN3270" : connected ? "telnet" : "";
  let state = connected ? "" : "X Not Connected";
  if (connected && screen.inputError && screen.inputError !== "locked") state = inputErrors[screen.inputError] || "";
  else if (connected && (screen.locked || screen.inputError === "locked")) state = inputErrors.locked;
  const row = Math.floor(screen.cursor / screen.cols) + 1;
  const col = (screen.cursor % screen.cols) + 1;
  return {
    protocol: protocol ? `${protocol} ${screen.model}` : "",
    state,
    insert: screen.insertMode ? "INS" : "",
    position: `${String(row).padStart(3, "0")}/${String(col).padStart(3, "0")}`,
  };
}
