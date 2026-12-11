import assert from "node:assert/strict";
import test from "node:test";
import { asciiBytes, charToEbcdic } from "./tn3270-ebcdic.mjs";
import { AID, encodeAddress, screenText } from "./tn3270-screen.mjs";
import { TN3270Session } from "./tn3270-session.mjs";
import { DO, EOR, IAC, OPT_TN3270E, SB, SE } from "./tn3270-telnet.mjs";
import { TN3270Controller } from "./tn3270-controller.mjs";
import {
  nextTN3270Zoom, normalizeTN3270Target, tn3270FitFontSize, tn3270KeyAction, tn3270StatusLine,
} from "./tn3270-pane.mjs";

const ebc = (text) => Array.from(text, (char) => charToEbcdic(char));

function negotiatedSession(changes = []) {
  const sent = [];
  const session = new TN3270Session({ model: "2", send: (bytes) => sent.push([...bytes]), changed: () => changes.push(true) });
  session.receive([IAC, DO, OPT_TN3270E]);
  session.receive([IAC, SB, OPT_TN3270E, 2, 4, ...asciiBytes("IBM-3278-2-E"), IAC, SE]);
  session.receive([IAC, SB, OPT_TN3270E, 3, 4, IAC, SE]);
  sent.length = 0;
  return { session, sent };
}

test("a TN3270E session draws the host's screen and sends Enter with the header", () => {
  const changes = [];
  const { session, sent } = negotiatedSession(changes);
  assert.equal(session.mode, "tn3270e");
  session.receive([0, 0, 0, 0, 1, 0xf5, 0xc3, 0x1d, 0x60, ...ebc("LOGON ==>"), 0x1d, 0x40, 0x13, IAC, EOR]);
  assert.match(screenText(session.screen), /^ LOGON ==>/);
  assert.ok(changes.length > 0);
  assert.equal(session.type("TSO"), true);
  assert.equal(session.key("enter"), true);
  assert.deepEqual(sent.pop(), [0, 0, 0, 0, 0, AID.enter, ...encodeAddress(14, 1920), 0x11, ...encodeAddress(11, 1920), ...ebc("TSO"), IAC, EOR]);
  assert.equal(session.key("enter"), false, "Enter again waits for the host");
  session.key("reset");
  assert.equal(session.screen.locked, false);
});

test("a query from the host is answered without operator action", () => {
  const { session, sent } = negotiatedSession();
  // Partition 0xFF goes over the wire doubled, as IAC IAC.
  session.receive([0, 0, 0, 0, 2, 0xf3, 0x00, 0x05, 0x01, IAC, IAC, 0x02, IAC, EOR]);
  const reply = sent.pop();
  assert.deepEqual(reply.slice(0, 6), [0, 0, 0, 0, 0, AID.structuredField]);
  assert.deepEqual(reply.slice(-2), [IAC, EOR]);
});

test("pasted text stops at a protected field, and newlines move to the next line's input", () => {
  const { session } = negotiatedSession();
  session.receive([0, 0, 0, 0, 1, 0xf5, 0xc3, 0x1d, 0x40, 0x13, 0x11, ...encodeAddress(5, 1920), 0x1d, 0x60,
    0x11, ...encodeAddress(80, 1920), 0x1d, 0x40, IAC, EOR]);
  session.screen.setCursor(1);
  assert.equal(session.type("ab\ncd"), true);
  assert.match(screenText(session.screen), /^ ab {77}\n cd/);
  session.screen.setCursor(1);
  assert.equal(session.type("12345678"), false);
  assert.match(screenText(session.screen), /^ 1234 /);
});

test("SSCP-LU text shows unformatted, and Enter sends only what was typed after it", () => {
  const { session, sent } = negotiatedSession();
  session.receive([0x07, 0, 0, 0, 0, ...ebc("ENTER COMMAND"), 0x15, IAC, EOR]);
  assert.match(screenText(session.screen), /^ENTER COMMAND/);
  session.type("LOGON");
  session.key("enter");
  assert.deepEqual(sent.pop(), [0x07, 0, 0, 0, 0, ...ebc("LOGON"), IAC, EOR]);
});

test("TN3270 addresses default their port by TLS and reject non-hosts", () => {
  assert.equal(normalizeTN3270Target("MVS.example"), "mvs.example:23");
  assert.equal(normalizeTN3270Target("mvs.example", true), "mvs.example:992");
  assert.equal(normalizeTN3270Target("tn3270://10.1.1.1:3270"), "10.1.1.1:3270");
  for (const bad of ["", "user@host", "host/path", "vnc://host", "host:70000"]) assert.equal(normalizeTN3270Target(bad), "");
});

test("keys map to 3270 actions and leave copy, paste and Tessera shortcuts alone", () => {
  const key = (key, modifiers = {}) => tn3270KeyAction({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers });
  assert.equal(key("Enter"), "enter");
  assert.equal(key("Enter", { shiftKey: true }), "newline");
  assert.equal(key("F3"), "pf3");
  assert.equal(key("F12", { shiftKey: true }), "pf24");
  assert.equal(key("F2", { altKey: true }), "pa2");
  assert.equal(key("Escape"), "reset");
  assert.equal(key("Escape", { shiftKey: true }), "clear");
  assert.equal(key("Tab", { shiftKey: true }), "backtab");
  assert.equal(key("End"), "field-end");
  assert.equal(key("Delete", { ctrlKey: true }), "erase-eof");
  assert.deepEqual(key("a"), { char: "a" });
  assert.equal(key("c", { metaKey: true }), null);
  assert.equal(key("v", { ctrlKey: true }), null);
  assert.equal(key("Shift"), null);
});

test("the font fits the whole grid and status line, and zoom steps past the fit", () => {
  const charWidth = 0.6;
  const size = tn3270FitFontSize({ width: 960, height: 600, rows: 24, cols: 80, charWidth });
  assert.ok(80 * charWidth * size <= 960 && 25 * 1.2 * size <= 600);
  assert.ok(80 * charWidth * (size + 0.1) > 960 || 25 * 1.2 * (size + 0.1) > 600, "the fit is tight");
  const wide = tn3270FitFontSize({ width: 960, height: 600, rows: 27, cols: 132, charWidth });
  assert.ok(132 * charWidth * wide <= 960, "no clipped columns at 132");
  assert.ok(wide < size);
  assert.equal(tn3270FitFontSize({ width: 0, height: 600, rows: 24, cols: 80, charWidth }), 0);
  assert.equal(tn3270FitFontSize({ width: 960, height: 600, rows: 24, cols: 80, charWidth, zoom: 2 }), Math.floor(size * 200) / 100);
  assert.equal(nextTN3270Zoom(1, "zoom-in"), 1.25);
  assert.equal(nextTN3270Zoom(1, "zoom-out"), 1);
  assert.equal(nextTN3270Zoom(4, "zoom-in"), 4);
  assert.equal(nextTN3270Zoom(2.5, "zoom-fit"), 1);
});

test("the status line reports protocol, keyboard state, insert mode and cursor position", () => {
  const { session } = negotiatedSession();
  session.screen.setCursor(81);
  assert.deepEqual(tn3270StatusLine({ screen: session.screen, mode: session.mode, connected: true }),
    { protocol: "TN3270E 2", state: "", insert: "", position: "002/002" });
  session.screen.locked = true;
  session.screen.insertMode = true;
  assert.equal(tn3270StatusLine({ screen: session.screen, mode: "tn3270", connected: true }).state, "X SYSTEM");
  assert.equal(tn3270StatusLine({ screen: session.screen, mode: "tn3270", connected: true }).insert, "INS");
  assert.equal(tn3270StatusLine({ screen: session.screen, mode: "nvt", connected: false }).state, "X Not Connected");
});

// ---- Controller ---------------------------------------------------------------

class FakeSocket extends EventTarget {
  static last = null;
  constructor(url, protocols) {
    super();
    Object.assign(this, { url, protocols, readyState: 0, sent: [], closed: null });
    FakeSocket.last = this;
  }
  send(bytes) { this.sent.push([...bytes]); }
  close(code) { this.closed = code; }
  emit(type, properties = {}) { this.dispatchEvent(Object.assign(new Event(type), properties)); }
}

function fakeRect() {
  const field = () => ({ value: "", disabled: false, textContent: "", hidden: false, classList: { toggle() {} } });
  const view = {
    address: field(), connect: field(), tls: field(), insecure: field(), model: field(), keys: field(), paste: field(),
    message: field(), screen: { hidden: true }, socket: null, session: null, focus() { this.focused = true; },
  };
  view.address.value = "mvs.example";
  return { tn3270: view, tn3270Tls: true, tn3270InsecureTls: true, tn3270Model: "2", tn3270Target: "" };
}

test("connecting asks the server for a proxy, opens the WebSocket and relays the host", async () => {
  const rect = fakeRect();
  const requests = [], renders = [];
  const controller = new TN3270Controller({
    workspaceID: () => "default", containsPane: () => true, changed() {}, render: (pane) => renders.push(pane),
    location: { protocol: "https:", host: "tessera.test" }, WebSocket: FakeSocket,
    fetch: async (url, options) => {
      requests.push([url, JSON.parse(options.body)]);
      return { ok: true, json: async () => ({ path: "/api/tn3270-proxy/connect?session=abc", target: "mvs.example:992" }) };
    },
  });
  await controller.connect(rect);
  assert.deepEqual(requests, [["/api/tn3270-proxy", { workspaceId: "default", target: "mvs.example:992", tls: true, insecureTls: true }]]);
  const socket = FakeSocket.last;
  assert.equal(socket.url, "wss://tessera.test/api/tn3270-proxy/connect?session=abc");
  assert.deepEqual(socket.protocols, ["binary"]);
  assert.equal(rect.tn3270Target, "mvs.example:992");
  assert.equal(rect.tn3270.connect.textContent, "Disconnect");
  socket.readyState = 1;
  socket.emit("open");
  assert.equal(rect.tn3270.screen.hidden, false);
  socket.emit("message", { data: Uint8Array.of(IAC, DO, OPT_TN3270E).buffer });
  assert.deepEqual(socket.sent, [[IAC, 251, OPT_TN3270E]]);
  controller.disconnect(rect);
  assert.equal(socket.closed, 1000);
  socket.emit("close", { code: 1000, reason: "" });
  assert.equal(rect.tn3270.message.textContent, "Disconnected.");
  assert.equal(rect.tn3270.socket, null);
});

test("server-side connection errors are shown in the pane", async () => {
  const rect = fakeRect();
  const controller = new TN3270Controller({
    workspaceID: () => "default", containsPane: () => true, changed() {}, render() {},
    location: { protocol: "http:", host: "tessera.test" }, WebSocket: FakeSocket,
    fetch: async () => ({ ok: false, status: 502, json: async () => ({ error: "TN3270 target certificate is not trusted: x509: unknown authority" }) }),
  });
  FakeSocket.last = null;
  await controller.connect(rect);
  assert.equal(FakeSocket.last, null);
  assert.match(rect.tn3270.message.textContent, /not trusted/);
  rect.tn3270.address.value = "bad host/";
  await controller.connect(rect);
  assert.match(rect.tn3270.message.textContent, /Enter a host/);
});
