import assert from "node:assert/strict";
import test from "node:test";

import { latencyStats, megabitsPerSecond, nextTransferSize, runSpeedTest, speedReport } from "./speed-test.mjs";

test("latency uses sorted medians and successive differences in arrival order", () => {
  const samples = [8, 2, 6, 4];
  assert.deepEqual(latencyStats(samples), { min: 2, median: 5, max: 8, jitter: 4 });
  assert.deepEqual(samples, [8, 2, 6, 4]);
  assert.equal(latencyStats([7, 3, 4]).median, 4);
  assert.equal(latencyStats([1]).jitter, 0);
});

test("transfer ramp stops at two seconds or 64 MiB and uses decimal Mbit/s", () => {
  const sizes = [];
  for (let n = 65536; n; n = nextTransferSize(n, 80)) sizes.push(n);
  assert.deepEqual(sizes, [65536, 262144, 1048576, 4194304, 16777216, 67108864]);
  assert.equal(nextTransferSize(65536, 1000), 131072);
  assert.equal(nextTransferSize(65536, 2000), 0);
  assert.equal(nextTransferSize(32 << 20, 500), 64 << 20);
  assert.equal(megabitsPerSecond(250000, 200), 10);
});

function harness(mode) {
  let now = 0;
  const calls = [], messages = [], result = { origin: "https://host" };
  const controller = new AbortController();
  const platform = {
    location: { href: "https://host/workspace" },
    performance: { now: () => now, getEntriesByName: () => [{ nextHopProtocol: "h2" }] },
    setTimeout, clearTimeout, crypto,
    WebSocket: class {
      constructor(url) {
        assert.equal(url.href, "wss://host/api/speed-test/ws");
        queueMicrotask(() => this.onopen());
      }
      send(message) {
        messages.push(message);
        now += 8;
        if (mode === "blocked") this.onerror();
        else if (mode === "cancel") controller.abort();
        else queueMicrotask(() => this.onmessage({ data: message }));
      }
      close() { result.closed = true; }
    },
    XMLHttpRequest: class {
      upload = {};
      open(method, path) {
        assert.equal(method, "POST");
        assert.equal(path, "/api/speed-test/upload");
        calls.push(path);
      }
      send(body) {
        now += 2048;
        this.status = 200;
        this.response = { bytes: body.length };
        this.onload();
      }
      abort() { this.onabort(); }
    },
    async fetch(path, options) {
      calls.push(path);
      assert.equal(options.cache, "no-store");
      assert.equal(options.signal.aborted, false);
      if (path.endsWith("ping")) {
        now += 4;
        return Response.json({ version: "test" });
      }
      now += 2048;
      if (path.includes("download")) return new Response(new Uint8Array(mode === "short" ? 1 : 65536));
      assert.fail(path);
    },
  };
  return { calls, messages, result, platform, controller, run: () => runSpeedTest(controller.signal, data => Object.assign(result, data), platform) };
}

test("measures ten HTTP and socket round trips and copies a plain text summary", async () => {
  const { run, calls, messages, result } = harness();
  await run();
  assert.equal(calls.filter(path => path.endsWith("ping")).length, 10);
  assert.equal(messages.length, 10);
  assert.ok(result.closed);
  assert.equal(result.http.median, 4);
  assert.equal(result.websocket.median, 8);
  assert.equal(result.download.rate, 0.256);
  assert.equal(result.upload.rate, 0.256);
  const report = speedReport(result);
  for (const text of ["https://host", "Server test", "h2", "median 8.0 ms", "0.26 Mbit/s", "64 KiB"]) {
    assert.ok(report.includes(text), text);
  }
});

test("WebSocket failure is reported independently of both transfers", async () => {
  const { run, result } = harness("blocked");
  await run();
  assert.match(speedReport(result), /WebSocket unavailable/);
  assert.ok(result.closed && result.download.rate && result.upload.rate);
});

test("cancelling a pending echo closes it and skips transfers", async () => {
  const { run, result, calls } = harness("cancel");
  await assert.rejects(run(), { name: "AbortError" });
  assert.ok(result.closed);
  assert.equal(calls.length, 10);
});

test("a short download cannot produce a misleading speed", async () => {
  const { run, result } = harness("short");
  await run();
  assert.equal(result.download.error, "Incomplete transfer");
  assert.ok(result.upload.rate);
});

function timedHarness() {
  const h = harness();
  let timer;
  h.platform.setTimeout = (callback, delay) => {
    assert.equal(delay, 15000);
    assert.equal(timer, undefined);
    timer = callback;
    return callback;
  };
  h.platform.clearTimeout = id => {
    if (timer === id) timer = undefined;
  };
  return { ...h, deadline: () => timer };
}

const timeout = { name: "TimeoutError", message: "Connection timed out" };

test("a stalled ping aborts the request and allows immediate retry", async () => {
  const { run, result, platform, deadline } = timedHarness();
  const fetch = platform.fetch;
  let signal;
  platform.fetch = (_, options) => {
    signal = options.signal;
    return new Promise(() => {});
  };
  const pending = run();
  deadline()();
  await assert.rejects(pending, timeout);
  assert.ok(signal.aborted);
  assert.equal(result.http.error, timeout.message);
  assert.equal(deadline(), undefined);
  platform.fetch = fetch;
  await run();
  assert.ok(result.upload.rate);
  assert.equal(deadline(), undefined);
});

test("socket inactivity closes the socket and keeps completed HTTP results", async () => {
  const { run, result, platform, deadline } = timedHarness();
  let first;
  platform.WebSocket.prototype.send = function (message) {
    if (!first) {
      first = deadline();
      this.onmessage({ data: message });
    } else {
      assert.notEqual(deadline(), first);
      deadline()();
    }
  };
  await assert.rejects(run(), timeout);
  assert.equal(result.closed, true);
  assert.equal(result.http.median, 4);
  assert.equal(result.websocket.error, timeout.message);
  assert.equal(result.download, undefined);
  assert.equal(deadline(), undefined);
});

test("download chunks renew the timer and a stalled read preserves latency results", async () => {
  const { run, result, platform, deadline } = timedHarness();
  const fetch = platform.fetch;
  let previous, download;
  platform.fetch = (path, options) => {
    if (!path.includes("download")) return fetch(path, options);
    download = options.signal;
    return { ok: true, body: { getReader: () => ({
      read() {
        if (!previous) {
          previous = deadline();
          return { done: false, value: new Uint8Array(32) };
        }
        assert.notEqual(deadline(), previous);
        deadline()();
        return new Promise(() => {});
      },
    }) } };
  };
  await assert.rejects(run(), timeout);
  assert.ok(download.aborted);
  assert.equal(result.websocket.median, 8);
  assert.equal(result.upload, undefined);
  assert.match(speedReport(result), /Download  Connection timed out/);
  assert.equal(deadline(), undefined);
});

test("upload progress renews the timer and stalled uploads are aborted", async () => {
  const { run, result, platform, deadline } = timedHarness();
  let aborted = false;
  platform.XMLHttpRequest.prototype.send = function () {
    const previous = deadline();
    this.upload.onprogress({ loaded: 1024 });
    assert.notEqual(deadline(), previous);
    deadline()();
  };
  platform.XMLHttpRequest.prototype.abort = function () {
    aborted = true;
    this.onabort();
  };
  await assert.rejects(run(), timeout);
  assert.ok(aborted);
  assert.equal(result.download.rate, 0.256);
  assert.equal(result.upload.error, timeout.message);
  assert.equal(deadline(), undefined);
});

test("manual cancellation during upload stays distinct from timeout", async () => {
  const { run, result, platform, controller, deadline } = timedHarness();
  platform.XMLHttpRequest.prototype.send = () => controller.abort();
  await assert.rejects(run(), { name: "AbortError" });
  assert.equal(result.upload, undefined);
  assert.equal(deadline(), undefined);
});
