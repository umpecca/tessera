import { TN3270Controller } from "./tn3270-controller.mjs";
import {
  nextTN3270Zoom, normalizeTN3270Model, tn3270FitFontSize, tn3270KeyAction, tn3270LineHeight,
  tn3270PaneKind, tn3270StatusLine,
} from "./tn3270-pane.mjs";
import { screenRuns, tn3270Models } from "./tn3270-screen.mjs";

// TN3270 pane mounting, drawing, input and fit-to-pane scaling. The host's
// screen size is fixed (24x80 up to 27x132), so the pane never resizes it:
// the font is sized so the whole grid and status line fit, and Ctrl/Cmd
// +/-/0 zooms past that fit.
/**
 * @param {{
 *   browser: () => ReturnType<typeof import("./browser-view.mjs").createBrowser>,
 *   clipboard: () => ReturnType<typeof import("./clipboard-access.mjs").createClipboard>,
 *   desktop: () => ReturnType<typeof import("./desktop-panes.mjs").createDesktop>,
 *   navigation: () => ReturnType<typeof import("./session-navigation.mjs").createNavigation>,
 *   workspace: () => ReturnType<typeof import("./workspace-lifecycle.mjs").createWorkspace>,
 * }} dependencies
 * @param {typeof globalThis} [platform] Browser capabilities; injectable for tests.
 */
export function createTn3270(dependencies, platform = globalThis) {
  // Initialize fields in the explicit startup phases below; factories are inert.
  const feature = {
    tn3270Controller: undefined,
    tn3270PaneKind,
  };

  const keyMenu = [
    ["", "Keys..."], ["pa1", "PA1"], ["pa2", "PA2"], ["pa3", "PA3"], ["clear", "Clear"], ["attn", "Attn"],
    ["reset", "Reset"], ["erase-eof", "Erase EOF"], ["erase-input", "Erase Input"], ["insert", "Insert"],
    ...Array.from({ length: 24 }, (_, index) => [`pf${index + 1}`, `PF${index + 1}`]),
  ];

  function element(tag, className, properties = {}) {
    const node = platform.document.createElement(tag);
    if (className) node.className = className;
    return Object.assign(node, properties);
  }

  function checkbox(label, checked, title) {
    const wrapper = element("label", "vnc-toggle", { title });
    const input = element("input", "", { type: "checkbox", checked });
    wrapper.append(input, label);
    return { wrapper, input };
  }

  function mountTN3270Pane(rect) {
    rect.body.classList.add("is-tn3270");
    const pane = element("div", "tn3270-pane");
    const toolbar = element("div", "vnc-toolbar");
    const address = element("input", "vnc-address", { type: "text", placeholder: "host:23", value: rect.tn3270Target, spellcheck: false });
    address.setAttribute("aria-label", "TN3270 host");
    const connect = dependencies.browser().browserToolbarButton("Connect", "Connect or disconnect TN3270");
    connect.classList.add("vnc-connect");
    const tls = checkbox("TLS", rect.tn3270Tls, "Connect with TLS (usually port 992)");
    const insecure = checkbox("Skip verify", rect.tn3270InsecureTls, "Don't verify the host's TLS certificate");
    const model = element("select", "vnc-select");
    model.setAttribute("aria-label", "3270 model");
    for (const [value, [rows, cols]] of Object.entries(tn3270Models)) {
      model.appendChild(element("option", "", { value, textContent: `${rows}x${cols} (model ${value})` }));
    }
    model.value = rect.tn3270Model;
    const keys = element("select", "vnc-select");
    keys.setAttribute("aria-label", "Send a 3270 key");
    for (const [value, label] of keyMenu) keys.appendChild(element("option", "", { value, textContent: label }));
    const paste = dependencies.browser().browserToolbarButton("Paste", "Type the local clipboard at the cursor");
    const message = element("div", "tn3270-message", { textContent: rect.tn3270Target ? "Ready to connect." : "Enter a TN3270 host address." });
    const screen = element("div", "tn3270-screen", { tabIndex: -1, hidden: true });
    const grid = element("div", "tn3270-grid");
    const rows = element("div", "tn3270-rows");
    const oia = element("div", "tn3270-oia");
    grid.append(rows, oia);
    // Keystrokes land in a hidden text field: it brings up the on-screen
    // keyboard on touch devices and receives composed (IME) text.
    const input = element("textarea", "tn3270-input", { spellcheck: false, autocapitalize: "off", autocomplete: "off" });
    input.setAttribute("autocorrect", "off");
    input.setAttribute("aria-label", "3270 keyboard input");
    screen.append(grid, input);
    toolbar.append(address, connect, tls.wrapper, insecure.wrapper, model, keys, paste);
    pane.append(toolbar, message, screen);
    rect.body.appendChild(pane);

    const view = rect.tn3270 = {
      pane, address, connect, tls: tls.input, insecure: insecure.input, model, keys, paste, message, screen, grid, rows, oia, input,
      socket: null, session: null, nvtText: "", zoom: 1, fitted: "", frame: 0, intentionalDisconnect: false, resizeObserver: null,
      focus: () => input.focus({ preventScroll: true }),
    };
    feature.tn3270Controller.controls(rect);

    const saveSettings = () => {
      if (rect.tn3270StatusInput) rect.tn3270StatusInput.value = rect.tn3270Target;
      dependencies.workspace().scheduleWorkspaceSave();
    };
    address.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void feature.connectTN3270Pane(rect);
      }
    });
    address.addEventListener("input", () => {
      rect.tn3270Target = address.value;
      saveSettings();
    });
    tls.input.addEventListener("change", () => {
      rect.tn3270Tls = tls.input.checked;
      feature.tn3270Controller.controls(rect);
      saveSettings();
    });
    insecure.input.addEventListener("change", () => {
      rect.tn3270InsecureTls = insecure.input.checked;
      saveSettings();
    });
    model.addEventListener("change", () => {
      rect.tn3270Model = normalizeTN3270Model(model.value);
      saveSettings();
    });
    connect.addEventListener("click", () => {
      if (view.socket) feature.disconnectTN3270Pane(rect);
      else void feature.connectTN3270Pane(rect);
    });
    keys.addEventListener("change", () => {
      const name = keys.value;
      keys.value = "";
      if (name) view.session?.key(name);
      view.focus();
    });
    paste.addEventListener("click", () => void feature.pasteIntoTN3270Pane(rect));

    screen.addEventListener("keydown", (event) => feature.handleTN3270Keydown(rect, event));
    input.addEventListener("input", () => {
      const text = input.value;
      input.value = "";
      if (text) view.session?.type(text);
    });
    screen.addEventListener("paste", (event) => {
      const text = event.clipboardData?.getData("text/plain");
      if (!text || !view.session) return;
      event.preventDefault();
      view.session.type(text);
    });
    // A click places the cursor; a drag selects text to copy, and keeps the
    // selection by leaving focus on the screen rather than the input field.
    screen.addEventListener("pointerup", (event) => {
      if (!view.session) return;
      const selection = platform.getSelection?.();
      if (selection && !selection.isCollapsed && screen.contains(selection.anchorNode)) {
        screen.focus({ preventScroll: true });
        return;
      }
      const address = feature.tn3270AddressAt(rect, event.clientX, event.clientY);
      if (address >= 0) {
        view.session.screen.setCursor(address);
        feature.renderTN3270Pane(rect);
      }
      view.focus();
    });
    if (platform.ResizeObserver) {
      view.resizeObserver = new platform.ResizeObserver(() => feature.fitTN3270Pane(rect, { force: true }));
      view.resizeObserver.observe(screen);
    }
  }

  function tn3270AddressAt(rect, clientX, clientY) {
    const view = rect.tn3270, screen = view?.session?.screen;
    if (!screen) return -1;
    const box = view.rows.getBoundingClientRect();
    if (!box.width || !box.height) return -1;
    const col = Math.floor((clientX - box.left) / (box.width / screen.cols));
    const row = Math.floor((clientY - box.top) / (box.height / screen.rows));
    if (col < 0 || row < 0 || col >= screen.cols || row >= screen.rows) return -1;
    return row * screen.cols + col;
  }

  function handleTN3270Keydown(rect, event) {
    const view = rect.tn3270;
    if (!view?.session || event.defaultPrevented || event.isComposing) return;
    const action = tn3270KeyAction(event);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (typeof action === "string") view.session.key(action);
    else view.session.type(action.char);
  }

  async function pasteIntoTN3270Pane(rect) {
    const view = rect.tn3270, session = view?.session;
    if (!session) return;
    try {
      const text = await dependencies.clipboard().readClipboardText();
      if (rect.tn3270?.session === session && text) session.type(text);
    } catch {
      dependencies.workspace().setWorkspaceStatus("error", "Clipboard blocked", "Paste with Ctrl/Cmd+V in the 3270 screen instead.");
    }
    rect.tn3270?.focus();
  }

  // Coalesce redraws: one host write may arrive as several records.
  function renderTN3270Pane(rect) {
    const view = rect.tn3270;
    if (!view || view.frame) return;
    const draw = () => {
      view.frame = 0;
      feature.drawTN3270Pane(rect);
    };
    if (platform.requestAnimationFrame) view.frame = platform.requestAnimationFrame(draw);
    else draw();
  }

  function drawTN3270Pane(rect) {
    const view = rect.tn3270, session = view?.session;
    if (!session) return;
    const screen = session.screen;
    if (session.mode === "nvt" && view.nvtText) {
      view.rows.classList.add("is-nvt");
      view.rows.textContent = view.nvtText;
    } else {
      view.rows.classList.remove("is-nvt");
      const lines = screenRuns(screen).map((runs) => {
        const line = element("div", "tn3270-row");
        for (const run of runs) {
          let className = `is-${run.color}`;
          if (run.reverse) className += " is-reverse";
          if (run.underline) className += " is-underline";
          if (run.blink) className += " is-blink";
          if (run.intense) className += " is-intense";
          if (run.cursor) className += screen.insertMode ? " is-cursor is-insert" : " is-cursor";
          line.appendChild(element("span", className, { textContent: run.text }));
        }
        return line;
      });
      view.rows.replaceChildren(...lines);
    }
    const status = tn3270StatusLine({ screen, mode: session.mode, connected: Boolean(view.socket) });
    view.oia.replaceChildren(...[
      ["tn3270-oia-protocol", status.protocol], ["tn3270-oia-state", status.state],
      ["tn3270-oia-insert", status.insert], ["tn3270-oia-position", status.position],
    ].map(([className, textContent]) => element("span", className, { textContent })));
    if (screen.alarm) {
      screen.alarm = false;
      view.screen.classList.remove("is-alarm");
      void view.screen.offsetWidth;
      view.screen.classList.add("is-alarm");
    }
    feature.fitTN3270Pane(rect);
  }

  let measuredCharWidth = 0;
  function characterWidth(view) {
    if (measuredCharWidth) return measuredCharWidth;
    const context = platform.document.createElement("canvas").getContext?.("2d");
    if (!context) return 0.6;
    context.font = `100px ${platform.getComputedStyle(view.rows).fontFamily || "monospace"}`;
    const width = context.measureText("M".repeat(10)).width / 1000;
    // Fonts may still be loading; only keep a measurement taken with them.
    if (platform.document.fonts?.status !== "loading") measuredCharWidth = width;
    return width || 0.6;
  }

  function fitTN3270Pane(rect, { force = false } = {}) {
    const view = rect.tn3270, screen = view?.session?.screen;
    if (!screen || view.screen.hidden) return;
    const style = platform.getComputedStyle(view.screen);
    const width = view.screen.clientWidth - parseFloat(style.paddingLeft || 0) - parseFloat(style.paddingRight || 0);
    const height = view.screen.clientHeight - parseFloat(style.paddingTop || 0) - parseFloat(style.paddingBottom || 0);
    const key = `${screen.rows}x${screen.cols}@${width}x${height}*${view.zoom}`;
    if (!force && key === view.fitted) return;
    view.fitted = key;
    const charWidth = characterWidth(view);
    const fontSize = tn3270FitFontSize({ width, height, rows: screen.rows, cols: screen.cols, charWidth, zoom: view.zoom });
    if (!fontSize) return;
    view.grid.style.fontSize = `${fontSize}px`;
    view.grid.style.lineHeight = `${fontSize * tn3270LineHeight}px`;
    view.grid.style.width = `${Math.ceil(screen.cols * charWidth * fontSize)}px`;
    view.screen.classList.toggle("is-zoomed", view.zoom > 1);
  }

  /** Ctrl/Cmd +, - and 0 on a 3270 pane: zoom past the fit, or back to it. */
  function zoomTN3270Pane(rect, action) {
    const view = rect?.tn3270;
    if (!view) return;
    view.zoom = nextTN3270Zoom(view.zoom, action);
    feature.fitTN3270Pane(rect, { force: true });
  }

  async function connectTN3270Pane(rect) {
    return feature.tn3270Controller.connect(rect);
  }

  function disconnectTN3270Pane(rect) {
    feature.tn3270Controller.disconnect(rect);
  }

  function disposeTN3270Pane(rect) {
    if (rect?.tn3270?.frame) platform.cancelAnimationFrame?.(rect.tn3270.frame);
    feature.tn3270Controller.dispose(rect);
  }

  function initializeTn3270Controller() {
    feature.tn3270Controller = new TN3270Controller({
      location: platform.window.location,
      fetch: (...args) => platform.fetch(...args),
      WebSocket: platform.WebSocket,
      workspaceID: () => dependencies.navigation().workspaceID,
      containsPane: (rect) => dependencies.desktop().rectangles.includes(rect),
      changed: dependencies.workspace().scheduleWorkspaceSave,
      render: feature.renderTN3270Pane,
    });
  }

  Object.assign(feature, {
    mountTN3270Pane,
    tn3270AddressAt,
    handleTN3270Keydown,
    pasteIntoTN3270Pane,
    renderTN3270Pane,
    drawTN3270Pane,
    fitTN3270Pane,
    zoomTN3270Pane,
    connectTN3270Pane,
    disconnectTN3270Pane,
    disposeTN3270Pane,
    initializeTn3270Controller,
  });
  return feature;
}
