import { newWorkspaceRevision, workspaceRevisionMatches, workspaceSaveOutcome } from "./workspace-concurrency.mjs";

// Compare persisted fields, excluding revision tokens and server metadata.
// Only ordinary window moves, resizes and appended terminals can be merged
// into a clean desktop without replacing a running pane.
export function workspaceChanges(base, next) {
  if (!base || !next.revision || next.id !== base.id || next.name !== base.name ||
      next.backgroundMode !== base.backgroundMode || !Array.isArray(next.panes) ||
      next.panes.length < base.panes.length) return null;
  const moves = [], additions = next.panes.slice(base.panes.length);
  if (additions.some(pane => pane.kind !== "terminal") ||
      new Set(next.panes.map(pane => pane.id)).size !== next.panes.length) return null;
  for (const [i, pane] of base.panes.entries()) {
    const newer = next.panes[i];
    let moved = false;
    for (const key of new Set([...Object.keys(pane), ...Object.keys(newer)])) {
      if (pane[key] === newer[key]) continue;
      if (key === "terminalColorMode" && !pane[key] && !newer[key]) continue;
      if (!["x", "y", "width", "height"].includes(key) || newer.isFull ||
          !Number.isFinite(newer[key])) return null;
      moved = true;
    }
    if (moved) moves.push(newer);
  }
  return { moves, additions };
}

// Owns the save/reconnect lifecycle. The application supplies a fresh document
// and UI callbacks; this controller knows nothing about panes or modal DOM.
export class WorkspacePersistence {
  constructor({ getDocument, applyChanges, isLoading = () => false, setStatus = () => {}, onConflict = () => {},
    fetch = (...args) => globalThis.fetch(...args), timers = globalThis,
    newRevision = newWorkspaceRevision, reportError = error => console.warn(error) }) {
    Object.assign(this, { getDocument, applyChanges, isLoading, setStatus, onConflict, fetch, timers, newRevision, reportError });
    this.generation = 0;
    this.reset("default", "");
  }

  reset(id, revision, base = null) {
    this.base = base;
    this.uncertain = null;
    this.timers.clearTimeout(this.timer);
    this.generation++;
    this.id = id;
    this.revision = revision;
    this.suspended = false;
    this.needsRevalidation = false;
    this.queued = false;
    this.timer = null;
    this.savePromise = null;
    this.inFlightRevision = "";
    this.forgetPaneContent();
  }

  forgetPaneContent() {
    this.savedPaneContent = new Map();
  }

  get pending() {
    return this.timer !== null || this.savePromise !== null || this.queued || !!this.uncertain;
  }

  schedule() {
    if (this.isLoading() || this.suspended) return;
    if (this.needsRevalidation) {
      this.queued = true;
      this.setStatus("saving", "Waiting to reconnect...");
      return;
    }
    this.setStatus("saving", "Saving...");
    this.timers.clearTimeout(this.timer);
    this.timer = this.timers.setTimeout(() => void this.save(), 250);
  }

  async flush() {
    if (this.isLoading() || this.suspended || this.needsRevalidation) {
      throw new Error("Workspace saving is paused. Resolve the connection or conflict before leaving this session.");
    }
    if (!this.pending) return;
    if (!await this.savePending()) {
      throw new Error("Workspace could not be saved. Your current session has been kept open.");
    }
  }

  savePending() {
    if (this.savePromise) return this.savePromise;
    return this.pending && this.save();
  }

  adopt(workspace, allowLayout) {
    if (workspace.id !== this.id || typeof workspace.revision !== "string" || !workspace.revision ||
        !Array.isArray(workspace.panes) || workspace.panes.some(p => !p?.id)) return false;
    if (workspace.revision !== this.uncertain) {
      const changes = workspaceChanges(this.base, workspace);
      if (!changes) return false;
      if (changes.moves.length || changes.additions.length) {
        if (!allowLayout || !this.applyChanges?.(changes)) return false;
      }
    }
    this.revision = workspace.revision;
    this.base = workspace;
    this.uncertain = null;
    this.forgetPaneContent();
    return true;
  }

  async save() {
    if (this.isLoading() || this.suspended) return false;
    if (this.needsRevalidation) {
      this.queued = true;
      return false;
    }
    if (this.savePromise) {
      this.queued = true;
      return this.savePromise;
    }
    const generation = this.generation;
    // Every waiter shares the entire drain, including edits queued during IO.
    const pending = (async () => {
      do {
        this.queued = false;
        if (!await this.performSave()) return false;
        if (generation !== this.generation || this.suspended || this.needsRevalidation) return false;
      } while (this.queued || this.timer !== null);
      return true;
    })();
    this.savePromise = pending;
    try {
      return await pending;
    } finally {
      if (this.savePromise === pending) this.savePromise = null;
    }
  }

  async performSave(retry = true) {
    const generation = this.generation;
    this.timers.clearTimeout(this.timer);
    this.timer = null;
    this.setStatus("saving", "Saving...");
    const { body, contentByPaneID } = this.getDocument(this.revision, this.savedPaneContent);
    body.nextRevision = this.newRevision();
    this.inFlightRevision = body.nextRevision;
    try {
      const response = await this.fetch(`/api/workspace/${encodeURIComponent(this.id)}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (generation !== this.generation) return false;
      const outcome = workspaceSaveOutcome(this.revision, response.status, data.revision);
      if (outcome.suspended) {
        if (retry && this.base) {
          const latest = await this.fetch(`/api/workspace/${encodeURIComponent(this.id)}`, { cache: "no-store" });
          const workspace = latest.ok && await latest.json();
          if (generation !== this.generation) return false;
          if (workspace && this.adopt(workspace, false)) {
            if (this.needsRevalidation) {
              this.queued = true;
              return false;
            }
            return await this.performSave(false);
          }
        }
        this.conflict();
        return false;
      }
      if (!response.ok) throw new Error(`save workspace failed: ${response.status}`);
      this.revision = outcome.revision;
      this.uncertain = null;
      this.base = { ...body, panes: body.panes.map(pane => {
        const { bufferTextUnchanged, editorTabsUnchanged, ...fields } = pane;
        return { ...fields, ...contentByPaneID.get(pane.id) };
      }) };
      this.savedPaneContent = contentByPaneID;
      if (this.timer === null) this.setStatus("saved", "Saved");
      return true;
    } catch (error) {
      if (generation === this.generation) this.uncertain = body.nextRevision;
      if (generation === this.generation && this.timer === null) {
        this.reportError(error);
        this.setStatus("error", "Save failed", error.message || "Workspace save failed");
      }
      return false;
    } finally {
      if (generation === this.generation) this.inFlightRevision = "";
    }
  }

  saveOnExit() {
    if (this.isLoading() || this.suspended || this.needsRevalidation || !this.pending) return;
    this.timers.clearTimeout(this.timer);
    this.timer = null;
    const { body: payload, contentByPaneID } = this.getDocument(this.revision, this.savedPaneContent);
    // A pending save may carry content reverted locally since the last ACK.
    // Send all final content so this request can safely supersede that save.
    if (this.inFlightRevision) {
      for (const pane of payload.panes) {
        Object.assign(pane, contentByPaneID.get(pane.id));
        delete pane.bufferTextUnchanged;
        delete pane.editorTabsUnchanged;
      }
    }
    payload.nextRevision = this.newRevision();
    payload.alternateRevision = this.inFlightRevision;
    const body = JSON.stringify(payload);
    void this.fetch(`/api/workspace/${encodeURIComponent(this.id)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body,
      // The browser's shared keepalive budget is 64 KiB. Oversized documents
      // must still be attempted as ordinary requests, never silently trimmed.
      keepalive: new TextEncoder().encode(body).byteLength <= 60 * 1024,
    }).catch(() => {});
  }

  conflict() {
    this.suspended = true;
    this.needsRevalidation = false;
    this.queued = false;
    this.timers.clearTimeout(this.timer);
    this.timer = null;
    this.onConflict();
  }

  markDisconnected() {
    if (this.suspended || this.isLoading()) return;
    this.needsRevalidation = true;
    if (this.timer !== null) {
      this.queued = true;
      this.timers.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  // A clean foreground visit can accept safe changes without interrupting
  // work. A later write still checks its revision if the layout diverged.
  async refreshIfClean() {
    if (this.pending || this.needsRevalidation || this.suspended || this.isLoading() || !this.base) return;
    const { generation, revision } = this;
    try {
      const response = await this.fetch(`/api/workspace/${encodeURIComponent(this.id)}`, { cache: "no-store" });
      if (!response.ok) return;
      const workspace = await response.json();
      if (generation !== this.generation || revision !== this.revision || this.pending ||
          this.needsRevalidation || this.suspended || revision === workspace.revision) return;
      this.adopt(workspace, true);
    } catch (error) {
      this.reportError(error);
    }
  }

  async revalidate() {
    if (this.suspended || !this.needsRevalidation) return !this.suspended;
    const generation = this.generation;
    try {
      if (this.savePromise) await this.savePromise;
      if (generation !== this.generation || this.suspended || !this.needsRevalidation) return false;
      const revision = this.revision;
      const response = await this.fetch(`/api/workspace/${encodeURIComponent(this.id)}`, { cache: "no-store" });
      if (!response.ok) return false;
      const workspace = await response.json();
      if (generation !== this.generation) return false;
      if (this.suspended || !this.needsRevalidation || this.revision !== revision) return false;
      if (!workspaceRevisionMatches(this.revision, workspace.revision || "") && !this.adopt(workspace, !this.pending)) {
        this.conflict();
        return false;
      }
      this.needsRevalidation = false;
      if (this.queued || this.uncertain) {
        this.queued = false;
        this.schedule();
      }
      return true;
    } catch {
      return false;
    }
  }
}
