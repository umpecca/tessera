function positiveScale(value) {
  const scale = Number(value);
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

function formatScale(value) {
  return `${Number(value.toFixed(2))}×`;
}

export function browserName(userAgent = "") {
  const candidates = [
    // The native Apple app's web view (apple/), which names itself instead
    // of Safari.
    ["Tessera app", /TesseraApp\/([\d.]+)/],
    ["Firefox", /Firefox\/([\d.]+)/],
    ["Edge", /Edg\/([\d.]+)/],
    ["Chrome", /(?:Chrome|CriOS)\/([\d.]+)/],
    ["Safari", /Version\/([\d.]+).*Safari\//],
  ];
  for (const [name, pattern] of candidates) {
    const match = String(userAgent).match(pattern);
    if (match) return `${name} ${match[1]}`;
  }
  return "Unknown browser";
}

export function detectCompatibility({
  userAgent = "",
  platform = "Unknown",
  secureContext = false,
  clipboard = null,
  extension = null,
  displayPixelRatio = 1,
  olderMacMode = false,
  experimentalTerminalRenderer = false,
  online = true,
  serverHealthy = null,
  serverState = "",
} = {}) {
  const displayScale = positiveScale(displayPixelRatio);
  const renderScale = olderMacMode ? Math.min(displayScale, 1) : displayScale;
  const nativeClipboard = Boolean(
    secureContext
    && clipboard
    && typeof clipboard.readText === "function"
    && typeof clipboard.writeText === "function"
  );
  let connection = "Checking";
  if (!online || serverState === "offline") connection = "Browser offline";
  else if (serverHealthy === true) connection = "Connected";
  else if (serverHealthy === false || serverState === "unreachable") connection = "Tessera unreachable";

  return {
    browser: browserName(userAgent),
    platform: String(platform || "Unknown"),
    secureContext: Boolean(secureContext),
    nativeClipboard,
    extension: extension?.native ? `Native iPad app (v${extension.version})` : extension ? `Connected (v${extension.version || "unknown"})` : "Not connected",
    terminalClipboard: extension ? (extension.terminal ? "Enabled" : "Disabled") : "Bridge unavailable",
    performanceProfile: olderMacMode ? "Older Mac" : "Standard",
    terminalRenderer: experimentalTerminalRenderer ? "Experimental" : "Stable",
    displayScale: formatScale(displayScale),
    renderScale: formatScale(renderScale),
    renderScaleDetail: olderMacMode && renderScale < displayScale ? `Capped from ${formatScale(displayScale)}` : "Native display scale",
    online: Boolean(online),
    connection,
  };
}

export function compatibilityDiagnostics(info) {
  return [
    "Tessera compatibility diagnostics",
    `Browser: ${info.browser}`,
    `Platform: ${info.platform}`,
    `Secure context: ${info.secureContext ? "Yes" : "No"}`,
    `Native clipboard API: ${info.nativeClipboard ? "Available" : "Unavailable"}`,
    `Clipboard bridge: ${info.extension}`,
    `Terminal clipboard writes: ${info.terminalClipboard}`,
    `Enhanced copy/paste: ${info.enhancedClipboard || "Not checked"}`,
    `Performance profile: ${info.performanceProfile}`,
    `Terminal renderer: ${info.terminalRenderer}`,
    `Painting limit: ${info.performanceProfile === "Older Mac" ? "30 FPS; input temporarily bypasses cap" : "Display refresh rate"}`,
    `Paint coalescing: ${info.paintCoalescing ? "On" : "Off"}`,
    `Server output coalescing: ${info.outputCoalescing ? "On" : "Off"}`,
    `Typing prediction: ${info.typingPrediction?.join("; ") || "No terminals open"}`,
    "Renderer row paths:",
    ...(info.rendererRows || ["Not collected"]),
    "Rendering costs (sampled while Settings is open; recent rates use the last 5 seconds):",
    ...(info.renderingCosts || []),
    "Output timing (intervals and delays are p50/p95/max ms; network jitter is transit above the fastest sample):",
    ...(info.outputTiming?.length ? info.outputTiming : ["Not captured"]),
    `Display pixel ratio: ${info.displayScale}`,
    `Terminal render ratio: ${info.renderScale} (${info.renderScaleDetail})`,
    `Browser network: ${info.online ? "Online" : "Offline"}`,
    `Tessera connection: ${info.connection}`,
    ...(info.recovery ? [`Last recovery: ${JSON.stringify(info.recovery)}`] : []),
  ].join("\n");
}
