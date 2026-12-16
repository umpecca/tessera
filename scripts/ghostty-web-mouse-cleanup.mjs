// ghostty-web 0.4.0 leaves two document listeners attached after disposal.
// Keep only the drag origin flag so live selections never pin another pane.
export function fixGhosttyMouseCleanup(source) {
  const replacements = [
    ["this.mouseDownTarget = null", "this.mouseDownInside = false"],
    [`document.addEventListener("mousedown", (B) => {
      this.mouseDownTarget = B.target;
    })`, `this.boundDocumentMouseDownHandler = (B) => {
      this.mouseDownInside = A.contains(B.target);
    }, document.addEventListener("mousedown", this.boundDocumentMouseDownHandler)`],
    ["this.mouseDownTarget && A.contains(this.mouseDownTarget)", "this.mouseDownInside"],
    ["this.selectionChangedEmitter.dispose(), this.stopAutoScroll()",
      'this.selectionChangedEmitter.dispose(), this.stopAutoScroll(), document.removeEventListener("mousedown", this.boundDocumentMouseDownHandler)'],
    // Both dispose and failed open clear isOpen before cleanupComponents runs.
    ['this.isOpen && typeof document < "u" && document.removeEventListener("mouseup", this.handleMouseUp)',
      'typeof document < "u" && document.removeEventListener("mouseup", this.handleMouseUp)'],
  ];
  for (const [before, after] of replacements) {
    if (source.split(before).length !== 2) throw new Error("Pinned ghostty-web mouse cleanup changed");
    source = source.replace(before, after);
  }
  return source;
}
