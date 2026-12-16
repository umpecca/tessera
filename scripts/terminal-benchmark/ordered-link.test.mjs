import assert from "node:assert/strict";
import test from "node:test";
import { orderedLink } from "./ordered-link.mjs";

test("falling latency and equal deadlines preserve order even if a timer fires early", () => {
  let now = 0;
  const timers = [], received = [];
  const send = orderedLink(100, () => now, fn => timers.push(fn))();
  send(100, 90, () => received.push(1));
  now = 20;
  send(100, 10, () => received.push(2));
  send(100, 10, () => received.push(3));
  assert.equal(timers.length, 1);
  now = 90;
  timers.pop()();
  assert.deepEqual(received, []);
  now = 91;
  timers.pop()();
  assert.deepEqual(received, [1, 2, 3]);
  assert.equal(timers.length, 0);
});

test("other streams share transmission time without inheriting propagation delay", () => {
  let now = 0;
  const timers = [], received = [];
  const stream = orderedLink(10, () => now, (fn, ms) => timers.push({ fn, ms }));
  const busy = stream(), active = stream();
  busy(100, 100, () => received.push("busy"));
  active(10, 5, () => received.push("active"));
  assert.deepEqual(timers.map(t => t.ms), [110, 16]);
  now = 16;
  timers.pop().fn();
  assert.deepEqual(received, ["active"]);
  now = 110;
  timers.pop().fn();
  assert.deepEqual(received, ["active", "busy"]);
});
