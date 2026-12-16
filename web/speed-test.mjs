const sampleCount = 10;
const firstSize = 64 * 1024;
const maxSize = 64 * 1024 * 1024;
const targetMs = 2000;

export function latencyStats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  let variation = 0;
  for (let i = 1; i < samples.length; i++) variation += Math.abs(samples[i] - samples[i - 1]);
  return {
    min: sorted[0],
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    max: sorted.at(-1),
    jitter: variation / Math.max(1, samples.length - 1),
  };
}

export function nextTransferSize(bytes, elapsedMs) {
  if (bytes >= maxSize || elapsedMs >= targetMs) return 0;
  const factor = elapsedMs > 0 ? Math.min(4, targetMs / elapsedMs) : 4;
  return Math.min(maxSize, Math.ceil(bytes * factor));
}

export function megabitsPerSecond(bytes, elapsedMs) {
  return bytes * 8 / (1000 * elapsedMs);
}

function echoLatency(platform, signal) {
  return new Promise((resolve, reject) => {
    const url = new URL("/api/speed-test/ws", platform.location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const socket = new platform.WebSocket(url);
    const times = [];
    let start;
    const timeout = platform.setTimeout(() => finish(new Error("WebSocket timed out")), 15000);
    const abort = () => finish(signal.reason);
    function finish(error) {
      platform.clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      socket.onclose = socket.onerror = socket.onmessage = socket.onopen = null;
      socket.close();
      if (error) reject(error);
      else resolve(latencyStats(times));
    }
    function send() {
      start = platform.performance.now();
      socket.send(String(times.length));
    }
    signal.addEventListener("abort", abort, { once: true });
    socket.onerror = socket.onclose = () => finish(new Error("WebSocket unavailable"));
    socket.onopen = send;
    socket.onmessage = event => {
      if (event.data !== String(times.length)) return finish(new Error("Unexpected echo"));
      times.push(platform.performance.now() - start);
      if (times.length === sampleCount) finish();
      else send();
    };
  });
}

async function request(platform, path, signal, body) {
  const response = await platform.fetch("/api/speed-test/" + path, {
    method: body ? "POST" : "GET", body, cache: "no-store", signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

async function transfer(platform, direction, signal, update) {
  let bytes = firstSize;
  let finalSample = false;
  while (bytes) {
    signal.throwIfAborted();
    update({ status: `Testing ${direction} · ${formatSize(bytes)}` });
    let body;
    if (direction === "upload") {
      body = new Uint8Array(bytes);
      // getRandomValues accepts at most 64 KiB per call. Prepare outside the timed interval.
      for (let i = 0; i < bytes; i += firstSize) platform.crypto.getRandomValues(body.subarray(i, i + firstSize));
    }
    const start = platform.performance.now();
    let received = 0;
    if (body) {
      const response = await request(platform, "upload", signal, body);
      received = (await response.json()).bytes;
    } else {
      const response = await request(platform, "download?bytes=" + bytes, signal);
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
      }
    }
    const ms = platform.performance.now() - start;
    if (received !== bytes) throw new Error("Incomplete transfer");
    const next = nextTransferSize(bytes, ms);
    if (finalSample || !next) {
      if (ms <= 0) throw new Error("Below timer resolution");
      return { bytes, rate: megabitsPerSecond(bytes, ms) };
    }
    // Once the next sample can target two seconds, measure it once. Do
    // not chase small timing fluctuations with more large transfers.
    finalSample = ms >= targetMs / 4;
    bytes = next;
  }
}

export async function runSpeedTest(signal, update, platform = globalThis) {
  const stages = {
    http: async () => {
      const times = [];
      for (let i = 0; i < sampleCount; i++) {
        const start = platform.performance.now();
        const response = await request(platform, "ping", signal);
        const { version } = await response.json();
        times.push(platform.performance.now() - start);
        if (!i || i === sampleCount - 1) {
          const protocol = platform.performance.getEntriesByName?.(response.url).at(-1)?.nextHopProtocol;
          update({ version, protocol: protocol || "Unavailable" });
        }
      }
      return latencyStats(times);
    },
    websocket: () => echoLatency(platform, signal),
    download: () => transfer(platform, "download", signal, update),
    upload: () => transfer(platform, "upload", signal, update),
  };
  for (const [name, measure] of Object.entries(stages)) {
    signal.throwIfAborted();
    update({ status: "Testing " + ({ http: "HTTP latency", websocket: "WebSocket latency" }[name] || name) });
    try {
      update({ [name]: await measure() });
    } catch (error) {
      signal.throwIfAborted();
      update({ [name]: { error: error.message || "Unavailable" } });
    }
  }
}

function formatSize(bytes) {
  const [unit, scale] = bytes < 1048576 ? ["KiB", 1024] : ["MiB", 1048576];
  return Math.round(bytes / scale * 100) / 100 + " " + unit;
}

const metrics = { http: "HTTP", websocket: "WebSocket", download: "Download", upload: "Upload" };
const stats = ["min", "median", "max", "jitter"];

export function speedReport(result) {
  const lines = ["Tessera Connection Speed Test", result.origin,
    "Server " + (result.version || "unknown"), "HTTP protocol " + (result.protocol || "unknown")];
  for (const [key, label] of Object.entries(metrics)) {
    const value = result[key];
    if (!value) continue;
    const text = value.error || (value.rate != null
      ? `${value.rate.toFixed(2)} Mbit/s (${formatSize(value.bytes)})`
      : stats.map(stat => `${stat} ${value[stat].toFixed(1)} ms`).join(", "));
    lines.push(label + "  " + text);
  }
  return lines.join("\n");
}

export function openSpeedTest(platform, clipboard, onClose) {
  const element = (tag, text = "", className = "") => {
    const node = platform.document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const dialog = element("dialog", "", "settings-panel speed-test");
  dialog.setAttribute("aria-labelledby", "speed-test-title");
  const bar = element("div", "", "settings-title");
  const title = element("h2", "Connection Speed Test");
  title.id = "speed-test-title";
  const close = element("button", "X", "settings-close");
  close.setAttribute("aria-label", "Close");
  close.onclick = () => dialog.close();
  bar.append(title, close);

  const content = element("div", "", "speed-test-body");
  const origin = platform.location.origin;
  const details = element("div");
  const table = element("table");
  const header = table.createTHead().insertRow();
  for (const label of ["Latency (ms)", "Min", "Median", "Max", "Jitter"]) header.append(element("th", label));
  const body = table.createTBody();
  const rows = {};
  for (const name of ["http", "websocket"]) {
    const row = body.insertRow();
    row.append(element("th", metrics[name]));
    rows[name] = row;
  }
  const rates = element("div", "", "speed-test-rates");
  const values = {};
  for (const name of ["download", "upload"]) {
    const box = element("div");
    values[name] = element("strong");
    box.append(element("span", metrics[name]), values[name]);
    rates.append(box);
  }
  const status = element("div");
  status.setAttribute("role", "status");
  const actions = element("div", "", "rename-window-actions");
  const copy = element("button", "Copy Results", "settings-background-button");
  const action = element("button", "Start Test", "settings-background-button");
  action.autofocus = true;
  actions.append(copy, action);
  content.append(element("strong", origin), details, rates, table,
    element("div", "Each run can use up to 171 MiB of test data."), status, actions);
  dialog.append(bar, content);

  let controller;
  let result = { origin, status: "Ready" };
  function render() {
    details.textContent = `Server ${result.version || "—"} · HTTP protocol ${result.protocol || "—"}`;
    for (const [name, row] of Object.entries(rows)) {
      const value = result[name];
      while (row.cells.length > 1) row.deleteCell(1);
      if (value?.error) {
        const cell = row.insertCell();
        cell.colSpan = 4;
        cell.textContent = value.error;
      } else {
        for (const stat of stats) row.insertCell().textContent = value ? value[stat].toFixed(1) : "—";
      }
    }
    for (const [name, field] of Object.entries(values)) {
      const value = result[name];
      field.textContent = value?.error || (value ? value.rate.toFixed(2) + " Mbit/s" : "—");
    }
    status.textContent = result.status;
    copy.disabled = !!controller || !Object.keys(metrics).some(key => result[key]);
  }
  copy.onclick = async () => {
    const report = result;
    const copied = await clipboard.writeClipboardText(speedReport(report));
    if (report === result) status.textContent = copied ? "Results copied" : "Results available in Tessera Paste";
  };
  action.onclick = async () => {
    if (controller) {
      controller.abort();
      return;
    }
    controller = new AbortController();
    result = { origin };
    action.textContent = "Cancel";
    try {
      await runSpeedTest(controller.signal, change => {
        Object.assign(result, change);
        render();
      }, platform);
      result.status = Object.keys(metrics).some(key => result[key]?.error) ? "Finished with errors" : "Complete";
    } catch (error) {
      result.status = controller.signal.aborted ? "Cancelled" : error.message;
    } finally {
      controller = null;
      action.textContent = "Run Again";
      render();
    }
  };
  dialog.onclose = () => {
    controller?.abort();
    dialog.hidden = true;
    dialog.remove();
    onClose(dialog);
  };
  render();
  platform.document.body.appendChild(dialog);
  dialog.showModal();
  return dialog;
}
