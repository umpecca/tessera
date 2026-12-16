// Run with --binary=/path/to/tessera [--playwright=/path/to/index.mjs] [--repeats=3].
// Requires /bin/sh, python3 and Playwright Chromium and WebKit. Uses only local PTYs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { orderedLink } from "./ordered-link.mjs";

const arg = (name, fallback) => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3) || fallback;
const repeats = Number(arg("repeats", "3"));
assert.ok(Number.isSafeInteger(repeats) && repeats > 0);
const binary = arg("binary");
if (!binary) throw new Error("Build Tessera and pass --binary=/path/to/tessera");
const modulePath = arg("playwright", "playwright");
const engines = await import(path.isAbsolute(modulePath) ? pathToFileURL(modulePath).href : modulePath);
const output = path.resolve(arg("output", ".cache/review/terminal-network"));
await mkdir(output, { recursive: true });
const home = await mkdtemp(path.join(output, "home-"));
const server = spawn(path.resolve(binary), ["-addr", "127.0.0.1:0", "-db", path.join(home, "smoke.sqlite3"), "-tray=false"], {
  env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, "config"), SHELL: "/bin/sh" },
  stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
});
let log = "", browser;
const exited = new Promise(resolve => { server.once("exit", resolve); server.once("error", resolve); });
try {
  const base = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Server startup timed out: ${log}`)), 15000);
    const consume = bytes => {
      log += bytes;
      const match = log.match(/(?:Tessera listening at |HTTP:\s+)(http:\/\/127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    };
    server.stdout.on("data", consume); server.stderr.on("data", consume);
    server.once("error", error => { clearTimeout(timeout); reject(error); });
    server.once("exit", code => { clearTimeout(timeout); reject(new Error(`Server exited ${code}: ${log}`)); });
  });
  async function api(route, options) {
    const response = await fetch(base + route, options && { method: options.method || "PUT",
      headers: { "Content-Type": "application/json" }, body: options.body && JSON.stringify(options.body) });
    const body = await response.json();
    assert.ok(response.ok, `${route}: ${response.status} ${JSON.stringify(body)}`);
    return body;
  }
  const listing = await api("/api/users/default/sessions");
  const url = "/api/workspace/" + listing.sessions[0].id;
  const workspace = await api(url);
  workspace.panes = [0, 1, 2].map(i => ({
    id: "load" + i, kind: "terminal", title: "Terminal " + i, cwd: home,
    x: 30 + 395 * i, y: 65, width: i === 2 ? 770 : 385, height: 510,
    fontSize: 14, position: i, zIndex: i + 1,
  }));
  workspace.layout = { panes: workspace.panes.map(p => p.id) };
  workspace.activePaneId = "load2";
  await api(url, { body: workspace });
  const settings = "/api/users/default/settings";
  await api(settings, { body: { ...await api(settings), terminalShellIntegrationOff: true } });

  for (const engine of ["chromium", "webkit"]) {
    browser = await engines[engine].launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1680, height: 900 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/app.js*", async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: await response.text() + "\nwindow.desk = desktop; window.terminals = terminal;" });
    });
    await page.addInitScript({ content: `(${installLink})(${orderedLink})` });
    await page.goto(base);
    await page.waitForFunction(() => window.desk?.rectangles.length === 3 &&
      desk.rectangles.every(r => r.terminal?.replica?.accepting && !r.terminal.replica.pending));
    await page.evaluate(traceEcho);
    for (let run = 0; run < repeats; run++) {
      for (const jitter of [false, true]) {
        const id = engine + run + (jitter ? "j" : "f");
        await page.keyboard.press("Control+u");
        await page.waitForTimeout(250);
        await page.evaluate(({ id, jitter }) => {
          window.samples = [];
          window.jitter = jitter;
          window.shaping = true;
          for (const [i, pane] of desk.rectangles.slice(0, 2).entries()) {
            // About 167 kB/s combined for three seconds on a 190 kB/s link.
            terminals.sendTerminalKeys(pane, `python3 -u -c 'import time,os; start=time.monotonic()
for i in range(120):
 os.write(1,(("%06d package example building file\\n"%i)*55).encode())
 time.sleep(max(0,start+(i+1)/40-time.monotonic()))
print("END${id}${i}")'\r`);
          }
        }, { id, jitter });
        await page.waitForTimeout(120);
        for (const key of "abcdefghijklmnopqrstuvwx") {
          await page.keyboard.press(key);
          try {
            await page.waitForFunction(k => samples.at(-1)?.key === k && samples.at(-1).paint != null,
              key, { polling: 5, timeout: 3500 });
          } catch (error) {
            console.error(id, key, await page.evaluate(() => samples.at(-1)));
            throw error;
          }
          await page.waitForTimeout(24);
        }
        await page.waitForFunction(id => desk.rectangles.slice(0, 2).every((r, i) => {
          const core = r.terminal.term.wasmTerm;
          const row = core.getCursor().y - 1;
          return !r.terminal.replica.queuedOutputBytes && row >= 0 &&
            [...("END" + id + i)].every((ch, x) => core.getGrapheme(row, x)?.[0] === ch.charCodeAt(0));
        }), id, { timeout: 10000 });
        const samples = await page.evaluate(() => {
          if (desk.rectangles.some((r, i) => r.terminal.socket !== sockets[i] ||
            sockets[i].readyState !== WebSocket.OPEN || r.terminal.replica.queuedOutputBytes)) {
            throw Error("Unexpected terminal disconnect or undrained queue");
          }
          return window.samples;
        });
        assert.deepEqual(errors, []);
        assert.equal(samples.length, 24);
        const stages = ["start", "sent", "received", "delivered", "applied", "paint"];
        const maxMs = {};
        for (const [index, stage] of stages.slice(1).entries()) {
          const times = samples.map(s => s[stage] - s[stages[index]]);
          assert.ok(times.every(ms => ms >= 0), "missing or unordered " + stage);
          maxMs[stage] = Math.round(Math.max(...times));
        }
        const elapsed = samples.map(s => s.paint - s.start).sort((a, b) => a - b);
        console.log(id, { previews: samples.filter(s => s.preview != null).length,
          p95Ms: Math.round(elapsed[22]), maxMs });
      }
    }
    await browser.close();
  }
} finally {
  await browser?.close();
  server.kill("SIGTERM");
  await exited;
}

function installLink(orderedLink) {
  const stream = orderedLink(190);
  window.WebSocket = class extends WebSocket {
    addEventListener(type, listener, options) {
      if (type !== "message" || !this.url.includes("/api/terminal?")) {
        return super.addEventListener(type, listener, options);
      }
      const enqueue = stream();
      let index = 0;
      super.addEventListener(type, event => {
        if (!window.shaping) return listener.call(this, event);
        const sample = this === sockets[2] && typeof event.data !== "string" && samples.at(-1);
        if (sample) sample.received ??= performance.now();
        const delay = window.jitter ? [70, 110, 60, 90][index++ % 4] : 30;
        const bytes = typeof event.data === "string" ? new TextEncoder().encode(event.data).length : event.data.byteLength;
        enqueue(bytes, delay, () => {
          if (sample) sample.delivered ??= performance.now();
          listener.call(this, event);
        });
      }, options);
    }
  };
}

function traceEcho() {
  window.sockets = desk.rectangles.map(r => r.terminal.socket);
  window.samples = [];
  const term = desk.activeRect.terminal.term;
  if (desk.activeRect !== desk.rectangles[2]) throw Error("Unexpected active pane");
  term.focus();
  document.addEventListener("keydown", event => {
    if (event.key.length === 1 && !event.ctrlKey) samples.push({ key: event.key, start: performance.now() });
  }, true);
  for (const [method, stage] of Object.entries({
    predictInput: "preview", noteInputSent: "sent", write: "applied", renderScheduledFrame: "paint",
  })) {
    const original = term[method];
    term[method] = function (...args) {
      const result = original.apply(this, args);
      const sample = samples.at(-1);
      if (!sample || sample.paint != null) return result;
      if (stage === "preview" && !this.predictionOverlay?.drawn) return result;
      if (stage === "paint") {
        // The preview is a separate overlay. Require a confirmed core cell.
        const { x, y } = this.wasmTerm.getCursor();
        if (sample.applied == null || this.wasmTerm.getGrapheme(y, x - 1)?.[0] !== sample.key.charCodeAt(0)) return result;
      }
      sample[stage] ??= performance.now();
      return result;
    };
  }
}
