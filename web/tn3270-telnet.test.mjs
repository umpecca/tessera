import assert from "node:assert/strict";
import test from "node:test";
import { asciiBytes } from "./tn3270-ebcdic.mjs";
import {
  DO, DONT, DT_3270, E_CONNECT, E_DEVICE_TYPE, E_FUNCTIONS, E_IS, E_REJECT, E_REQUEST, E_SEND, EOR,
  IAC, IP, OPT_BINARY, OPT_ECHO, OPT_EOR, OPT_TN3270E, OPT_TTYPE, SB, SE, TN3270Telnet, WILL, WONT,
} from "./tn3270-telnet.mjs";

function harness(options = {}) {
  const sent = [], records = [], modes = [], nvt = [];
  const telnet = new TN3270Telnet({
    terminalType: "IBM-3278-2-E",
    send: (bytes) => sent.push([...bytes]),
    onRecord: (record) => records.push({ dataType: record.dataType, data: [...record.data] }),
    onMode: (mode) => modes.push(mode),
    onNVT: (text) => nvt.push(text),
    ...options,
  });
  return { telnet, sent, records, modes, nvt };
}

const sb = (...bytes) => [IAC, SB, ...bytes, IAC, SE];

test("TN3270E negotiation requests the device type, then functions, and acknowledges records that ask", () => {
  const { telnet, sent, records, modes } = harness();
  telnet.receive([IAC, DO, OPT_TN3270E]);
  assert.deepEqual(sent.shift(), [IAC, WILL, OPT_TN3270E]);
  telnet.receive(sb(OPT_TN3270E, E_SEND, E_DEVICE_TYPE));
  assert.deepEqual(sent.shift(), sb(OPT_TN3270E, E_DEVICE_TYPE, E_REQUEST, ...asciiBytes("IBM-3278-2-E")));
  telnet.receive(sb(OPT_TN3270E, E_DEVICE_TYPE, E_IS, ...asciiBytes("IBM-3278-2-E"), E_CONNECT, ...asciiBytes("LU0001")));
  assert.equal(telnet.luName, "LU0001");
  assert.deepEqual(sent.shift(), sb(OPT_TN3270E, E_FUNCTIONS, E_REQUEST, 0, 2));
  telnet.receive(sb(OPT_TN3270E, E_FUNCTIONS, E_IS, 0, 2));
  assert.deepEqual(modes, ["tn3270e"]);

  // A 3270-DATA record with ALWAYS-RESPONSE and sequence 7.
  telnet.receive([0x00, 0x00, 0x02, 0x00, 0x07, 0xf5, 0xc3, IAC, EOR]);
  assert.deepEqual(records, [{ dataType: DT_3270, data: [0xf5, 0xc3] }]);
  assert.deepEqual(sent.shift(), [0x02, 0x00, 0x00, 0x00, 0x07, 0x00, IAC, EOR]);

  telnet.sendRecord([0x7d, 0x40, 0x40]);
  assert.deepEqual(sent.shift(), [0x00, 0x00, 0x00, 0x00, 0x00, 0x7d, 0x40, 0x40, IAC, EOR]);
});

test("a host's counter-request for fewer functions is accepted", () => {
  const { telnet, sent } = harness();
  telnet.receive([IAC, DO, OPT_TN3270E]);
  telnet.receive(sb(OPT_TN3270E, E_DEVICE_TYPE, E_IS, ...asciiBytes("IBM-3278-2-E")));
  sent.length = 0;
  telnet.receive(sb(OPT_TN3270E, E_FUNCTIONS, E_REQUEST, 2));
  assert.deepEqual(sent.shift(), sb(OPT_TN3270E, E_FUNCTIONS, E_IS, 2));
  assert.equal(telnet.mode, "tn3270e");
});

test("a rejected device type falls back to classic TN3270 over TERMINAL-TYPE, BINARY and EOR", () => {
  const { telnet, sent, modes } = harness();
  telnet.receive([IAC, DO, OPT_TN3270E]);
  telnet.receive(sb(OPT_TN3270E, E_DEVICE_TYPE, E_REJECT, 5, 1));
  sent.length = 0;
  assert.equal(telnet.local.has(OPT_TN3270E), false);
  telnet.receive([IAC, DO, OPT_TTYPE]);
  assert.deepEqual(sent.shift(), [IAC, WILL, OPT_TTYPE]);
  telnet.receive(sb(OPT_TTYPE, 1));
  assert.deepEqual(sent.shift(), sb(OPT_TTYPE, 0, ...asciiBytes("IBM-3278-2-E")));
  telnet.receive([IAC, DO, OPT_EOR, IAC, WILL, OPT_EOR, IAC, DO, OPT_BINARY, IAC, WILL, OPT_BINARY]);
  assert.deepEqual(sent.splice(0), [[IAC, WILL, OPT_EOR], [IAC, DO, OPT_EOR], [IAC, WILL, OPT_BINARY], [IAC, DO, OPT_BINARY]]);
  assert.deepEqual(modes, ["tn3270"]);
  // Without TN3270E there is no header on either side.
  telnet.sendRecord([0x7d]);
  assert.deepEqual(sent.shift(), [0x7d, IAC, EOR]);
});

test("the rejection reply is WONT TN3270E", () => {
  const { telnet, sent } = harness();
  telnet.receive([IAC, DO, OPT_TN3270E]);
  sent.length = 0;
  telnet.receive(sb(OPT_TN3270E, E_DEVICE_TYPE, E_REJECT, 5, 1));
  assert.deepEqual(sent, [[IAC, WONT, OPT_TN3270E]]);
});

test("data bytes of 255 are doubled on the wire both ways", () => {
  const { telnet, sent, records } = harness({ tn3270e: false });
  telnet.receive([IAC, DO, OPT_EOR, IAC, WILL, OPT_EOR, IAC, DO, OPT_BINARY, IAC, WILL, OPT_BINARY]);
  sent.length = 0;
  telnet.receive([0xf1, IAC, IAC, 0x02]);
  telnet.receive([IAC, EOR]);
  assert.deepEqual(records, [{ dataType: DT_3270, data: [0xf1, 0xff, 0x02] }]);
  telnet.sendRecord([0x7d, 0xff]);
  assert.deepEqual(sent.shift(), [0x7d, IAC, IAC, IAC, EOR]);
});

test("unwanted options are refused, ECHO is accepted, and ATTN is Interrupt Process", () => {
  const { telnet, sent } = harness({ tn3270e: false });
  telnet.receive([IAC, DO, 31, IAC, DO, OPT_TN3270E, IAC, WILL, OPT_ECHO, IAC, WILL, 34]);
  assert.deepEqual(sent.splice(0), [[IAC, WONT, 31], [IAC, WONT, OPT_TN3270E], [IAC, DO, OPT_ECHO], [IAC, DONT, 34]]);
  telnet.sendAttention();
  assert.deepEqual(sent.shift(), [IAC, IP]);
});

test("plain telnet text before 3270 starts is delivered as NVT text", () => {
  const { telnet, nvt, records } = harness();
  telnet.receive(asciiBytes("Welcome\r\n"));
  assert.deepEqual(nvt, ["Welcome\r\n"]);
  assert.equal(records.length, 0);
});
