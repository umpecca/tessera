// Push only. Never intercept requests or cache workspace data.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));

let pendingHistory = Promise.resolve();
async function remember(data, body) {
  if (!data.device || !self.caches) return;
  const cache = await self.caches.open("tessera-push-v1");
  const key = "/.tessera-notifications";
  const old = await (await cache.match(key))?.json();
  const { device, user, session, pane } = data;
  const entries = old?.device === device && old.user === user ? old.entries : [];
  entries.unshift({ body, session, pane, test: data.kind === "test", time: Date.now() });
  await cache.put(key, Response.json({ device, user, entries: entries.slice(0, 10) }));
  for (const client of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) {
    if (client.frameType === "top-level") client.postMessage({ type: "push-received" });
  }
}

self.addEventListener("push", event => {
  let data = {};
  try { data = event.data.json() || {}; } catch { /* Still show an alert. */ }
  const body = data.kind === "test" ? "Test notification received."
    : data.kind === "command" ? (data.failed ? "A command failed." : "A command finished.")
    : "A terminal needs your attention.";
  const { user, session, pane } = data;
  const shown = self.registration.showNotification("Tessera", {
    body, data: { user, session, pane }, icon: "/assets/tessera-app-icon-192.png",
    tag: JSON.stringify([user, session, pane]),
  });
  // Serialize writes from bursts of alerts. Private browsing may deny storage.
  pendingHistory = pendingHistory.then(() => shown).then(() => remember(data, body)).catch(() => {});
  event.waitUntil(Promise.all([shown, pendingHistory,
    data.badges === false ? undefined : self.navigator.setAppBadge?.().catch(() => {}),
  ]));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(openTerminal(event.notification.data));
});

async function openTerminal({ user, session, pane }) {
  if (!session && !pane) {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const app = windows.find(client => client.frameType === "top-level");
    return app ? app.focus() : self.clients.openWindow("/");
  }
  if (![user, session, pane].every(value => typeof value === "string" && value && value !== "." && value !== "..")) return;
  const prefix = "/users/" + encodeURIComponent(user) + "/sessions/";
  const path = prefix + encodeURIComponent(session);
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const apps = windows.filter(client => client.frameType === "top-level" && new URL(client.url).pathname.startsWith(prefix));
  const app = apps.find(client => new URL(client.url).pathname === path) || apps[0];
  if (app) {
    try {
      await app.focus();
      app.postMessage({ type: "open-terminal", user, session, pane });
      return;
    } catch { /* The original window may have closed since matchAll. */ }
  }
  await self.clients.openWindow(path + "?noticePane=" + encodeURIComponent(pane));
}
