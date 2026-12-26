import assert from "node:assert/strict";
import test from "node:test";
import { featureFixture } from "./application.test-support.mjs";

import {
  browseLocalPortHelpCommand,
  browserHelpAddress,
  browserLocalPortExamples,
  isLoopbackBrowserHost,
  normalizeBrowserAddress,
  normalizePaneAddress,
} from "./browser-pane.mjs";

test("normalizes loopback development-server addresses", () => {
  assert.equal(normalizeBrowserAddress("localhost:5000"), "http://localhost:5000/");
  assert.equal(normalizeBrowserAddress("127.0.0.1:5173/app?q=1"), "http://127.0.0.1:5173/app?q=1");
  assert.equal(normalizeBrowserAddress("http://[::1]:8080/"), "http://[::1]:8080/");
  assert.equal(normalizeBrowserAddress("https://localhost:8443/#secret"), "https://localhost:8443/");
  assert.equal(normalizeBrowserAddress("0.0.0.0:3000"), "http://127.0.0.1:3000/");
  assert.equal(normalizeBrowserAddress("http://0.0.0.0:3000/x?q=1"), "http://127.0.0.1:3000/x?q=1");
  assert.equal(normalizeBrowserAddress("http://user:pw@0.0.0.0:3000/"), "");
});

test("rejects non-loopback and non-HTTP browser addresses", () => {
  assert.equal(normalizeBrowserAddress("https://example.com"), "");
  assert.equal(normalizeBrowserAddress("file:///tmp/index.html"), "");
  assert.equal(normalizeBrowserAddress("http://user:pass@localhost:5000"), "");
  assert.equal(normalizeBrowserAddress("not a url"), "");
  assert.equal(normalizeBrowserAddress(""), "");
  assert.equal(isLoopbackBrowserHost("127.255.10.4"), true);
  assert.equal(isLoopbackBrowserHost("128.0.0.1"), false);
});

test("local-port help uses the current valid address or localhost:8080", () => {
  assert.equal(browserHelpAddress("localhost:5173/app"), "http://localhost:5173/app");
  assert.equal(browserHelpAddress("https://example.com"), "localhost:8080");
  assert.equal(browserHelpAddress(""), "localhost:8080");
});

test("local-port help examples are valid and expose the command-palette route", () => {
  assert.equal(browseLocalPortHelpCommand.id, "browse-local-port-help");
  assert.equal(browseLocalPortHelpCommand.label, "Browse Local Port Help");
  assert.equal(browserLocalPortExamples.length, 3);
  for (const example of browserLocalPortExamples) {
    assert.ok(example.label);
    assert.ok(example.command);
    assert.ok(normalizeBrowserAddress(example.address), `${example.address} should be a valid Browser address`);
  }
});

function openTerminalLinkWith(rectangles) {
  const calls = { tabs: [], created: [], navigated: [], raised: [] };
  const { openTerminalLink: open } = featureFixture(["openTerminalLink"], {
    normalizeBrowserAddress, rectangles, browserPaneKind: "browser",
    window: { open: (url) => calls.tabs.push(url) },
    paneSpawnPoint: () => ({ x: 48, y: 80 }),
    createBrowserPane: (x, y) => { const pane = { x, y }; calls.created.push(pane); return pane; },
    navigateBrowserPane: async (pane, url) => { calls.navigated.push([pane, url]); },
    setActivePane: (rect) => calls.raised.push(rect),
  });
  return { open, calls };
}

test("a terminal link to the host's loopback opens in a Browser window", () => {
  const { open, calls } = openTerminalLinkWith([]);
  open("http://localhost:5173/app");
  open("http://127.0.0.1:8000/");
  assert.deepEqual(calls.navigated.map(([, url]) => url), ["http://localhost:5173/app", "http://127.0.0.1:8000/"]);
  assert.equal(calls.created.length, 2);
  assert.deepEqual(calls.tabs, []);
});

test("a terminal link to 0.0.0.0 opens the host's loopback in a Browser window", () => {
  const { open, calls } = openTerminalLinkWith([]);
  open("http://0.0.0.0:3000/app");
  assert.deepEqual(calls.navigated.map(([, url]) => url), ["http://127.0.0.1:3000/app"]);
  assert.deepEqual(calls.tabs, []);

  const showing = { kind: "browser", browser: {}, browserUrl: "http://127.0.0.1:3000/app" };
  const again = openTerminalLinkWith([showing]);
  again.open("http://0.0.0.0:3000/app");
  assert.deepEqual(again.calls.raised, [showing]);
  assert.equal(again.calls.created.length, 0);
});

test("a terminal link already showing in a Browser window brings that window forward", () => {
  const showing = { kind: "browser", browser: {}, browserUrl: "http://localhost:5173/" };
  const { open, calls } = openTerminalLinkWith([{ kind: "terminal" }, showing]);
  open("http://localhost:5173/");
  assert.deepEqual(calls.raised, [showing]);
  assert.equal(calls.created.length, 0);
});

test("other terminal links open in a new tab", () => {
  const { open, calls } = openTerminalLinkWith([]);
  for (const url of ["https://example.com/", "http://192.168.1.5:3000/", "http://user:pw@localhost:5000/"]) open(url);
  assert.deepEqual(calls.tabs, ["https://example.com/", "http://192.168.1.5:3000/", "http://user:pw@localhost:5000/"]);
  assert.equal(calls.created.length, 0);
});

test("an escaped frame navigation goes back through the pane's proxy session", () => {
  const ctx = featureFixture(["handleBrowserPaneEscape"], { browserPaneKind: "browser", rectangles: [] });
  const replaced = [];
  const frameWindow = { location: { replace: url => replaced.push(url) } };
  ctx.rectangles.push({ kind: "browser", browser: { sessionID: "abc", frame: { contentWindow: frameWindow } } });

  ctx.handleBrowserPaneEscape({ source: frameWindow, data: { type: "tessera-browser-escape", path: "/games/?p=1#top" } });
  ctx.handleBrowserPaneEscape({ source: frameWindow, data: { type: "tessera-browser-escape", path: "https://example.com/" } });
  ctx.handleBrowserPaneEscape({ source: { location: frameWindow.location }, data: { type: "tessera-browser-escape", path: "/other" } });
  assert.deepEqual(replaced, ["/browser-proxy/abc/games/?p=1#top"]);
});

test("relayed keys from a frame inside a page belong to the pane holding it", () => {
  const ctx = featureFixture(["browserPaneHoldingWindow"], { browserPaneKind: "browser", rectangles: [] });
  const top = {};
  top.parent = top;
  const page = { parent: top }, inner = { parent: page }, deeper = { parent: inner };
  const other = { parent: top };
  const pane = { kind: "browser", browser: { frame: { contentWindow: page } } };
  ctx.rectangles.push({ kind: "terminal" }, pane);

  assert.equal(ctx.browserPaneHoldingWindow(page), pane);
  assert.equal(ctx.browserPaneHoldingWindow(deeper), pane);
  assert.equal(ctx.browserPaneHoldingWindow(other), null);
  assert.equal(ctx.browserPaneHoldingWindow(top), null);
  assert.equal(ctx.browserPaneHoldingWindow(null), null);
});

test("only explicit pane addresses accept local HTML files", () => {
  assert.equal(normalizePaneAddress("C:\\site\\my #1.HTML"), "file:///C:/site/my%20%231.HTML");
  assert.equal(normalizePaneAddress("D:/site/index.htm"), "file:///D:/site/index.htm");
  assert.equal(normalizePaneAddress("file:///C:/site/index.html"), "file:///C:/site/index.html");
  assert.equal(normalizePaneAddress("\\\\server\\site\\index.html"), "");
  assert.equal(normalizePaneAddress("C:relative.html"), "");
  assert.equal(normalizePaneAddress("file:///tmp/My%20Page.HTM"), "file:///tmp/My%20Page.HTM");
  assert.equal(normalizePaneAddress("localhost:5000"), "http://localhost:5000/");
  for (const input of ["file://remote/tmp/x.html", "//server/index.html", "/tmp/key", "/tmp/a.js", "page.html"]) {
    assert.equal(normalizePaneAddress(input), "");
  }
});
