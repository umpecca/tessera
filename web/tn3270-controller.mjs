import { normalizeTN3270Target } from "./tn3270-pane.mjs";
import { TN3270Session } from "./tn3270-session.mjs";
import { vncWebSocketURL } from "./vnc-pane.mjs";

// Connection state belongs to the pane: the server dials the host when the
// pane asks for a proxy (so connection and certificate errors come back as
// text), then the pane's WebSocket carries the telnet stream both ways.
export class TN3270Controller {
  constructor({ workspaceID, containsPane, changed, render, location = globalThis.location,
    fetch = (...args) => globalThis.fetch(...args), WebSocket = globalThis.WebSocket }) {
    Object.assign(this, { workspaceID, containsPane, changed, render, location, fetch, WebSocket });
  }

  message(rect, text, error = false) {
    const view = rect.tn3270;
    if (!view) return;
    view.message.textContent = text;
    view.message.classList.toggle("is-error", error);
    view.message.hidden = false;
  }

  controls(rect) {
    const view = rect.tn3270;
    if (!view) return;
    const connected = Boolean(view.socket);
    view.connect.textContent = connected ? "Disconnect" : "Connect";
    view.address.disabled = connected;
    view.tls.disabled = connected;
    view.insecure.disabled = connected || !rect.tn3270Tls;
    view.model.disabled = connected;
    view.keys.disabled = !connected;
    view.paste.disabled = !connected;
  }

  async connect(rect) {
    const view = rect?.tn3270;
    if (!view || view.socket) return;
    const tls = Boolean(rect.tn3270Tls);
    const target = normalizeTN3270Target(view.address.value, tls);
    if (!target) {
      this.message(rect, "Enter a host, host:port, or bracketed IPv6 address.", true);
      return;
    }
    const workspaceID = this.workspaceID();
    const attempt = view.attempt = (view.attempt || 0) + 1;
    const current = () => rect.tn3270 === view && view.attempt === attempt
      && this.containsPane(rect) && this.workspaceID() === workspaceID;
    view.connect.disabled = true;
    this.message(rect, `Connecting to ${target}${tls ? " with TLS" : ""}...`);
    try {
      const response = await this.fetch("/api/tn3270-proxy", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: workspaceID, target, tls, insecureTls: tls && Boolean(rect.tn3270InsecureTls) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!current()) return;
      if (!response.ok) throw new Error(data.error || `TN3270 proxy failed: ${response.status}`);
      rect.tn3270Target = data.target || target;
      view.address.value = rect.tn3270Target;
      if (rect.tn3270StatusInput) rect.tn3270StatusInput.value = rect.tn3270Target;

      const socket = new this.WebSocket(vncWebSocketURL(data.path, this.location), ["binary"]);
      socket.binaryType = "arraybuffer";
      const live = () => current() && view.socket === socket;
      const session = new TN3270Session({
        model: rect.tn3270Model,
        send: (bytes) => { if (live() && socket.readyState === 1) socket.send(bytes); },
        changed: () => { if (live()) this.render(rect); },
        onMode: () => { if (live()) this.render(rect); },
        onNVT: (text) => {
          if (!live()) return;
          view.nvtText = (view.nvtText + text).slice(-2000);
          this.render(rect);
        },
      });
      Object.assign(view, { socket, session, nvtText: "", intentionalDisconnect: false });
      socket.addEventListener("open", () => {
        if (!live()) return;
        view.message.hidden = true;
        view.screen.hidden = false;
        this.render(rect);
        view.focus();
      });
      socket.addEventListener("message", (event) => {
        if (live()) session.receive(new Uint8Array(event.data));
      });
      socket.addEventListener("close", (event) => {
        if (!live()) return;
        view.socket = null;
        view.session = null;
        view.screen.hidden = true;
        // Hosts routinely drop the connection at logoff, which the relay
        // passes on as a plain close; only a reason given means trouble.
        if (view.intentionalDisconnect) this.message(rect, "Disconnected.");
        else if (event.reason) this.message(rect, event.reason, true);
        else this.message(rect, "The host closed the connection.");
        view.intentionalDisconnect = false;
        this.controls(rect);
      });
      this.changed();
    } catch (error) {
      if (current()) this.message(rect, error.message || "Could not connect to the TN3270 host.", true);
    } finally {
      if (current()) {
        view.connect.disabled = false;
        this.controls(rect);
      }
    }
  }

  disconnect(rect) {
    const view = rect?.tn3270;
    if (!view?.socket) return;
    view.intentionalDisconnect = true;
    view.socket.close(1000);
  }

  dispose(rect) {
    const view = rect?.tn3270;
    if (!view) return;
    view.attempt = (view.attempt || 0) + 1;
    view.resizeObserver?.disconnect();
    const socket = view.socket;
    view.socket = null;
    view.session = null;
    socket?.close(1000);
    rect.tn3270 = null;
  }
}
