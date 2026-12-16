// Only the pinned CanvasRenderer reads rows synchronously without modifying
// them. Pass its identity to Tessera's paint-scoped reader. Ordinary getLine
// callers still receive independent cells, including during a paint.
export function markGhosttyPaintRows(source) {
  const start = source.indexOf("  render(A, B = !1, g = 0, E, C = 1) {");
  const end = source.indexOf("\n  }", start);
  const render = source.slice(start, end);
  const reads = [...render.matchAll(/A\.getLine\(([^)]*)\)/g)].map(match => match[1]);
  const expected = ["I.y", "this.lastCursorPosition.y", "F", "t", "F", "t"];
  if (start < 0 || end < 0 || reads.join("|") !== expected.join("|")) {
    throw new Error("Pinned ghostty-web canvas row reads changed");
  }
  return source.slice(0, start) + render.replaceAll(/A\.getLine\(([^)]*)\)/g, "A.getLine($1, this)") + source.slice(end);
}
