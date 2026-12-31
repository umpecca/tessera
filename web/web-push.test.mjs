import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { bindPushButton, canUsePush, openPushTarget, recentPushAlerts, startPushNavigation, updatePushCommands } from "./web-push.mjs";

function fixture() {
  const calls = [];
  const subscription = { endpoint: "https://web.push.apple.com/demo", unsubscribe: async () => calls.push("unsubscribe") };
  const pushManager = {
    getSubscription: async () => null,
    subscribe: async options => {
      assert.equal(options.userVisibleOnly, true);
      assert.deepEqual([...options.applicationServerKey], [251, 255]);
      calls.push("subscribe");
      return subscription;
    },
  };
  const workers = { register: async path => calls.push(path), ready: Promise.resolve({ pushManager }) };
  const window = { isSecureContext: true, location: { protocol: "https:" }, Notification: { permission: "default" },
    PushManager: class {}, navigator: { serviceWorker: workers } };
  const platform = { window, fetch: async (url, { method, body }) => {
    assert.equal(url, "/api/web-push");
    calls.push([method, body && JSON.parse(body)]);
    return { ok: true, status: method === "GET" ? 200 : 204, json: async () => ({ publicKey: "-_8" }) };
  } };
  const preferences = { commandNoticesEnabled: true, saveBrowserSetting() {} };
  const button = { addEventListener(name, callback) { this[name] = callback; } };
  return { calls, subscription, pushManager, platform, preferences, button };
}

test("subscription is opt-in and can be disabled on this device", async () => {
  const { platform, preferences, button, calls, subscription } = fixture();
  assert.ok(canUsePush(platform.window, { signedInAccount: "alice" }));
  assert.ok(!canUsePush(platform.window, {}));
  await bindPushButton(platform, "alice", preferences, button, {});
  assert.deepEqual(calls, ["/push-worker.js", ["GET", undefined]]);
  const promise = button.click();
  assert.equal(calls.at(-1), "subscribe", "subscribe during the click");
  await promise;
  assert.equal(button.textContent, "Turn off");
  const owner = "alice";
  assert.deepEqual(calls.at(-1), ["PUT", { owner, subscription: { endpoint: subscription.endpoint }, commands: true }]);
  await updatePushCommands(platform, owner, false);
  assert.deepEqual(calls.at(-1), ["PATCH", { owner, commands: false }]);
  await button.click();
  assert.equal(button.textContent, "Turn on");
  assert.equal(calls.at(-2)[0], "DELETE");
  assert.equal(calls.at(-1), "unsubscribe");
});

test("permission refusal and subscription failures do not claim delivery", async () => {
  const { platform, preferences, button, pushManager } = fixture();
  const detail = {};
  pushManager.subscribe = async () => { platform.window.Notification.permission = "denied"; throw Error(); };
  await bindPushButton(platform, "alice", preferences, button, detail);
  await button.click();
  assert.ok(button.disabled);
  assert.match(detail.textContent, /permissions/);
});

test("the worker shows only a private preview, badges and targets the right window", async () => {
  const handlers = {}, notices = [], messages = [], urls = [];
  let windows = [], badges = 0;
  const self = {
    addEventListener(name, callback) { handlers[name] = callback; },
    registration: { showNotification: async (title, options) => notices.push({ title, ...options }) },
    clients: { matchAll: async () => windows, openWindow: async url => urls.push(url) },
    navigator: { setAppBadge: async () => badges++ },
  };
  runInNewContext(readFileSync(new URL("./push-worker.js", import.meta.url), "utf8"), { self, URL });
  const target = { user: "a b", session: "s", pane: "p&1" };
  for (const [kind, failed, body] of [["command", false, "A command finished."], ["command", true, "A command failed."],
    ["notification", false, "A terminal needs your attention."]]) {
    let done;
    handlers.push({ data: { json: () => ({ ...target, kind, failed, title: "secret", body: "secret" }) }, waitUntil(p) { done = p; } });
    await done;
    assert.equal(notices.at(-1).body, body);
    assert.ok(!JSON.stringify(notices).includes("secret"));
  }
  assert.equal(badges, 3);
  let done;
  const click = { notification: { data: target, close() {} }, waitUntil(p) { done = p; } };
  handlers.notificationclick(click);
  await done;
  assert.deepEqual(urls, ["/users/a%20b/sessions/s?noticePane=p%261"]);
  windows = [{ frameType: "top-level", url: "https://example.com/users/a%20b/sessions/old",
    focus: async () => messages.push("focused"), postMessage: data => messages.push(data.pane) }];
  handlers.notificationclick(click);
  await done;
  assert.deepEqual(messages, ["focused", target.pane]);
});

test("a tap waits for startup or session switching and cannot activate another user's pane", async () => {
  const messages = [];
  const navigation = { currentUser: "alice", currentSessionID: "s", parseSessionRoute: () => ({ userID: "alice", sessionID: "s" }),
    async switchSession({ id }) { this.currentSessionID = id; } };
  const terminal = { openPaneFromNotice: pane => messages.push(pane) };
  const win = { navigator: { serviceWorker: new EventTarget() }, document: new EventTarget(),
    location: new URL("https://example.com/users/alice/sessions/s?noticePane=t") };
  let finish;
  const startup = new Promise(resolve => { finish = resolve; });
  startPushNavigation(win, navigation, terminal, startup);
  assert.deepEqual(messages, []);
  finish();
  await startup;
  await openPushTarget(navigation, terminal, { user: "bob", session: "s", pane: "other" });
  await openPushTarget(navigation, terminal, { user: "alice", session: "new", pane: "p" });
  assert.equal(navigation.currentSessionID, "new");
  assert.deepEqual(messages, ["t", "p"]);
});

test("device controls distinguish an accepted test from an expired subscription", async () => {
  const { platform, preferences, button, pushManager, subscription } = fixture();
  pushManager.getSubscription = async () => subscription;
  const controls = { status: {}, applications: {}, badges: {}, history: new EventTarget(), summary: {},
    test: { addEventListener(name, handler) { this[name] = handler; } } };
  const original = platform.fetch;
  let status = 202;
  const calls = [];
  platform.fetch = async (url, options) => {
    if (options.method === "GET") return original(url, options);
    const data = JSON.parse(options.body);
    calls.push(data);
    if (options.method === "PATCH") return { ok: true, status: 204 };
    if (!data.test) return { ok: true, status: 200, json: async () => ({ enabled: true, applications: false, badges: true }) };
    return { ok: status === 202, status };
  };
  const detail = {};
  await bindPushButton(platform, "alice", preferences, button, detail, () => {}, controls);
  assert.equal(controls.applications.value, "off");
  assert.equal(controls.badges.value, "on");
  assert.equal(controls.status.textContent, "Subscribed");
  await controls.change("badges", false);
  assert.deepEqual(calls.at(-1), { owner: "alice", badges: false });
  await controls.test.click();
  assert.equal(calls.at(-1).test, true);
  assert.match(controls.status.textContent, /accepted by push service/);
  status = 429;
  await controls.test.click();
  assert.match(controls.status.textContent, /Wait ten seconds/);
  status = 410;
  await controls.test.click();
  assert.equal(button.textContent, "Turn on");
  assert.match(detail.textContent, /expired/);
});

test("worker keeps the last ten generic receipts for this sign-in and respects disabled badges", async () => {
  let saved, badges = 0;
  const handlers = {}, posted = [];
  const cache = { match: async () => saved?.clone(), put: async (_, response) => { saved = response; } };
  const self = {
    caches: { open: async () => cache },
    addEventListener(name, callback) { handlers[name] = callback; },
    registration: { showNotification: async () => {} },
    clients: { matchAll: async () => [{ frameType: "top-level", postMessage: data => posted.push(data.type) }] },
    navigator: { setAppBadge: async () => badges++ },
  };
  runInNewContext(readFileSync(new URL("./push-worker.js", import.meta.url), "utf8"), { self, Response });
  const pending = [];
  for (let i = 0; i < 12; i++) {
    handlers.push({ data: { json: () => ({ device: "one", user: "alice", kind: i === 11 ? "test" : "notification",
      body: "secret", badges: false, pane: String(i) }) }, waitUntil(promise) { pending.push(promise); } });
  }
  await Promise.all(pending);
  const entries = await recentPushAlerts(self, "one", "alice");
  assert.equal(badges, 0);
  assert.equal(entries.length, 10);
  assert.equal(entries[0].test, true);
  assert.equal(entries[0].body, "Test notification received.");
  assert.equal(entries.at(-1).pane, "2");
  assert.ok(!JSON.stringify(entries).includes("secret"));
  assert.equal(posted.at(-1), "push-received");
  assert.deepEqual(await recentPushAlerts(self, "two", "alice"), []);
  assert.deepEqual(await recentPushAlerts(self, "one", "bob"), []);
});
