export function canUsePush(win, navigation) {
  return Boolean(win.isSecureContext && win.location?.protocol === "https:" && navigation.signedInAccount
    && win.navigator?.serviceWorker && win.PushManager && win.Notification);
}

async function request(platform, method, data) {
  const response = await platform.fetch("/api/web-push", {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  if (!response.ok) throw Object.assign(new Error("Web Push request failed"), { status: response.status });
  if (response.status === 200) return response.json();
}

// Only show receipts from this device sign-in. Never save terminal text.
export async function recentPushAlerts(win, device, owner) {
  const cache = await win.caches.open("tessera-push-v1");
  const saved = await (await cache.match("/.tessera-notifications"))?.json();
  return saved?.device === device && saved?.user === owner ? saved.entries : [];
}

function bindDeviceControls(platform, controls, owner, device, settings, sendTest, expired) {
  const { status, test, history, summary, list } = controls;
  const win = platform.window;
  status.textContent = "Subscribed";
  test.disabled = false;
  for (const key of ["applications", "badges"]) {
    controls[key].value = settings.enabled && settings[key] === false ? "off" : "on";
  }
  controls.change = async (key, value) => {
    const select = controls[key];
    select.disabled = true;
    try {
      await request(platform, "PATCH", { owner, [key]: value });
      status.textContent = "Subscribed";
      if (key === "badges" && !value) win.navigator.clearAppBadge?.().catch(() => {});
    } catch {
      select.value = value ? "off" : "on";
      status.textContent = "Could not save this preference. Try again.";
    } finally { select.disabled = false; }
  };
  let received = 0;
  const refresh = async () => {
    try {
      const entries = await recentPushAlerts(win, device, owner);
      const last = entries[0];
      summary.textContent = last ? "Last notification · " + new Date(last.time).toLocaleString() : "No notifications received yet";
      received = entries.find(entry => entry.test)?.time || 0;
      list.replaceChildren();
      for (const entry of entries) {
        const item = platform.document.createElement(entry.pane ? "button" : "p");
        item.textContent = new Date(entry.time).toLocaleString() + " · " + entry.body;
        if (entry.pane) {
          item.type = "button";
          item.addEventListener("click", () => controls.open({ user: owner, session: entry.session, pane: entry.pane }));
        }
        list.appendChild(item);
      }
    } catch { summary.textContent = "Notification history unavailable"; }
  };
  history.id = "push-history";
  history.addEventListener("push-received", async () => {
    const before = received;
    await refresh();
    if (received > before) status.textContent = "Subscribed · Test received on this device";
  });
  void refresh();
  test.addEventListener("click", async () => {
    const before = received;
    test.disabled = true;
    status.textContent = "Sending test…";
    try {
      await sendTest();
      if (before === received) status.textContent = "Test accepted by push service. Check this device for the alert.";
    } catch (error) {
      if (error.status === 404 || error.status === 410) { await expired(); return; }
      status.textContent = error.status === 429 ? "Wait ten seconds before another test." : "Could not send the test. Check your connection and retry.";
    } finally { test.disabled = false; }
  });
}

// Prepare the registration before the click so Safari receives subscribe()
// directly from a user gesture. Registration alone grants no permission.
export async function bindPushButton(platform, owner, preferences, button, detail, onChange = () => {}, controls) {
  onChange(false);
  const win = platform.window;
  button.disabled = true;
  button.textContent = "Checking…";
  const description = "Receive alerts on this device even when Tessera is closed. Lock Screen alerts omit terminal text. Requires an active sign-in.";
  detail.textContent = description;
  try {
    const workers = win.navigator.serviceWorker;
    await workers.register("/push-worker.js", { scope: "/" });
    const { pushManager } = await workers.ready;
    const { publicKey, device } = await request(platform, "GET");
    const applicationServerKey = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    let subscription = await pushManager.getSubscription();
    const settings = subscription ? await request(platform, "POST", { owner, subscription }) : {};
    let enabled = Boolean(settings.enabled);
    const update = () => {
      onChange(Boolean(enabled));
      button.disabled = !enabled && win.Notification.permission === "denied";
      button.textContent = enabled ? "Turn off" : button.disabled ? "Blocked by browser" : "Turn on";
    };
    if (controls) {
      bindDeviceControls(platform, controls, owner, device, settings,
        () => request(platform, "POST", { owner, subscription, test: true }), async () => {
          button.disabled = true;
          enabled = false;
          await subscription?.unsubscribe().catch(() => {});
          subscription = null;
          detail.textContent = "Subscription expired. Turn on notifications again.";
          update();
        });
    }
    update();
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        if (enabled) {
          await request(platform, "DELETE", { owner, subscription });
          enabled = false;
          await subscription.unsubscribe();
          subscription = null;
          win.navigator.clearAppBadge?.().catch(() => {});
        } else {
          subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
          const options = controls ? { applications: controls.applications.value === "on", badges: controls.badges.value === "on" } : {};
          await request(platform, "PUT", { owner, subscription, commands: preferences.commandNoticesEnabled, ...options });
          enabled = true;
          if (controls) controls.status.textContent = "Subscribed";
          // Avoid duplicate page notifications on browsers that support both.
          preferences.systemNotificationsEnabled = false;
          preferences.saveBrowserSetting(preferences.systemNotificationsStorageKey, false);
        }
        detail.textContent = description;
      } catch {
        detail.textContent = "Could not change background notifications. Check notification permissions and your connection, then try again.";
      } finally { update(); }
    });
  } catch {
    button.textContent = "Unavailable";
    detail.textContent = "Could not prepare Web Push. Check HTTPS and sign-in, then reopen Settings.";
  }
}

export async function updatePushCommands(platform, owner, commands) {
  await request(platform, "PATCH", { owner, commands });
}

export async function openPushTarget(navigation, terminal, target) {
  if (!target?.pane || target.user !== navigation.currentUser) return;
  if (target.session !== navigation.currentSessionID) {
    await navigation.switchSession({ id: target.session });
  }
  if (target.user === navigation.currentUser && target.session === navigation.currentSessionID) {
    terminal.openPaneFromNotice(target.pane);
  }
}

export function startPushNavigation(win, navigation, terminal, startup) {
  const workers = win.navigator.serviceWorker;
  if (!workers) return;
  const clear = () => {
    if (!win.document.hidden) win.navigator.clearAppBadge?.().catch(() => {});
  };
  win.document.addEventListener("visibilitychange", clear);
  clear();
  const route = navigation.parseSessionRoute();
  const pane = new URL(win.location.href).searchParams.get("noticePane");
  if (route && pane) {
    void startup.then(() => openPushTarget(navigation, terminal, { user: route.userID, session: route.sessionID, pane }));
  }
  workers.addEventListener("message", async event => {
    if (event.origin !== win.location.origin) return;
    if (event.data?.type === "push-received") {
      win.document.getElementById("push-history")?.dispatchEvent(new Event("push-received"));
      return;
    }
    if (event.data?.type !== "open-terminal") return;
    await startup;
    clear();
    await openPushTarget(navigation, terminal, event.data);
  });
}
