import assert from "node:assert/strict";
import test from "node:test";

import { createConnectivity } from "./server-connectivity.mjs";
import { serverConnectionWakeGrace } from "./server-connection.mjs";

class Element {
  constructor(tagName) {
    this.tagName = tagName; this.children = []; this.hidden = false; this.textContent = ""; this.disabled = false;
    this.attributes = {}; this.listeners = {}; this.classList = { add() {} };
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, listener) { this.listeners[type] = listener; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren() { this.children = []; }
  querySelectorAll() { return []; }
  focus() {}
  find(predicate) {
    for (const child of this.children) {
      if (predicate(child)) return child;
      const found = child.find(predicate);
      if (found) return found;
    }
    return null;
  }
}

function fixture() {
  let now = 1_000;
  const timers = [], reloads = [], resumed = [];
  const health = { ok: true };
  const persistence = { refreshIfClean() {}, needsRevalidation: false, suspended: false };
  const platform = {
    document: { body: new Element("body"), createElement: tag => new Element(tag), activeElement: null, hidden: false },
    window: {
      setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; },
      clearTimeout() {}, setInterval: () => 1, clearInterval() {},
      requestAnimationFrame: callback => callback(),
      location: { reload: () => reloads.push(true) },
      addEventListener() {},
    },
    performance: { now: () => now },
    Date: { now: () => now },
    navigator: { onLine: true },
    AbortSignal: { timeout: () => undefined },
    fetch: async () => { if (!health.ok) throw new Error("down"); return { ok: true }; },
  };
  const dependencies = {
    workspace: () => ({
      workspacePersistence: persistence,
      markWorkspaceDisconnected: () => { persistence.needsRevalidation = true; },
      revalidateWorkspaceRevision: async () => { persistence.needsRevalidation = false; persistence.revalidated = true; return true; },
    }),
    terminal: () => ({ resumeTerminalConnections: () => resumed.push(true) }),
    phone: () => ({ phoneView: { restoreViewport() {} } }),
    desktop: () => ({ rectangles: [] }),
    preferences: () => ({}),
  };
  const connectivity = createConnectivity(dependencies, platform);
  connectivity.initializeServerHealthPollInterval();
  connectivity.initializeServerConnectionState();
  connectivity.initializeServerHealthMonitorTimer();
  connectivity.initializeServerUpdateModal();
  connectivity.initializeWakeRecoveryStatus();
  return {
    dependencies, platform, connectivity, health, persistence, reloads, resumed, timers,
    advance: ms => { now += ms; },
    modal: () => connectivity.serverConnectionModal,
    status: () => connectivity.wakeRecoveryStatus,
  };
}

test("ordinary outages progress silently to nonblocking retry and help", async () => {
  const f = fixture();
  f.health.ok = false;
  f.connectivity.handleBrowserOffline();
  assert.equal(f.status().hidden, true);
  for (const [time, message] of [[1000, "Connecting…"], [4000, "Reconnecting…"],
    [serverConnectionWakeGrace - 5000, "Connection interrupted"], [15000, "Check the network and Tessera host"]]) {
    f.advance(time);
    f.timers.at(-1).callback();
    assert.equal(f.modal().hidden, true);
    assert.equal(f.status().textContent, message);
  }
  f.health.ok = true;
  f.status().find(el => el.textContent === "Retry").listeners.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.status().hidden, true);
  assert.equal(f.persistence.revalidated, true);
  assert.equal(f.reloads.length, 0);
});

test("healthy polling after failures resumes once without a success announcement", async () => {
  const f = fixture();
  f.health.ok = false;
  await f.connectivity.checkServerConnection();
  assert.equal(f.persistence.needsRevalidation, false);
  await f.connectivity.checkServerConnection();
  assert.equal(f.persistence.needsRevalidation, true);
  f.health.ok = true;
  await f.connectivity.checkServerConnection();
  await f.connectivity.checkServerConnection();
  assert.equal(f.status().hidden, true);
  assert.equal(f.status().textContent, "");
  assert.equal(f.resumed.length, 1);
});

test("wake probes active first, coalesces foreground signals and never waits on background panes for input", async () => {
  const f = fixture(), order = [];
  const pane = () => ({ kind: "terminal", terminal: { term: {}, socket: { readyState: 1 } } });
  const active = pane(), other = pane(), paused = pane();
  paused.terminal.outputPaused = true;
  f.platform.WebSocket = { OPEN: 1 };
  f.dependencies.desktop = () => ({ rectangles: [other, paused, active], activeRect: active });
  f.dependencies.terminal = () => ({ requestTerminalFit() {}, terminalConnections: { recover: rect => order.push(rect) } });
  await f.connectivity.recoverAfterBrowserWake();
  await f.connectivity.recoverAfterBrowserWake("foreground");
  assert.deepEqual(order, [active, other]);
  f.advance(50);
  f.connectivity.completeTerminalWakeRecovery(active.terminal);
  f.advance(10);
  active.terminal.term.onRecoveryPaint();
  const metrics = f.connectivity.recovery.metrics;
  assert.equal(metrics.activeReadyMs, 50);
  assert.equal(metrics.firstPaintMs, 60);
  assert.equal(metrics.allTerminalsMs, null);
  assert.equal(f.status().hidden, true);
  f.advance(2000);
  f.connectivity.completeTerminalWakeRecovery(other.terminal);
  assert.equal(metrics.allTerminalsMs, 2060);
  assert.equal(f.status().hidden, true);
});

test("the server update fallback still offers Reload Tessera", () => {
  const f = fixture();
  f.connectivity.showServerConnectionModal("updated");
  const reload = f.modal().find(element => element.textContent === "Reload Tessera");
  reload.listeners.click();
  assert.equal(f.reloads.length, 1);
});
