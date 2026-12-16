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
    async fetch(path, options) {
      calls.push(path);
      assert.equal(options.cache, "no-store");
      assert.equal(options.signal, controller.signal);
      if (path.endsWith("ping")) {
        now += 4;
        return Response.json({ version: "test" });
      }
      now += 2048;
      if (path.includes("download")) return new Response(new Uint8Array(mode === "short" ? 1 : 65536));
      assert.equal(options.method, "POST");
      return Response.json({ bytes: options.body.length });
    },
  };
  return { calls, messages, result, run: () => runSpeedTest(controller.signal, data => Object.assign(result, data), platform) };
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
