import assert from "node:assert/strict";
import test from "node:test";
import { charToEbcdic } from "./tn3270-ebcdic.mjs";
import { AID, decodeAddress, encodeAddress, screenRuns, screenText, TN3270Screen } from "./tn3270-screen.mjs";

const ebc = (text) => Array.from(text, (char) => charToEbcdic(char));
const sba = (address, size = 1920) => [0x11, ...encodeAddress(address, size)];
const SF = 0x1d, IC = 0x13;
// Field attributes as hosts send them (graphic-encoded).
const PROTECTED = 0x60, UNPROTECTED = 0x40, NUMERIC = 0x50, HIDDEN = 0x4c, INTENSE_PROTECTED = 0xe8, SKIP = 0xf0;

// A logon panel: a protected prompt, an 18-position input field, a
// protected stopper at 30.
function logon() {
  const screen = new TN3270Screen();
  screen.processRecord(Uint8Array.from([
    0xf5, 0xc3, ...sba(0), SF, PROTECTED, ...ebc("USERID ==>"), SF, UNPROTECTED, IC, ...sba(30), SF, PROTECTED,
  ]));
  return screen;
}

test("addresses decode in 12- and 14-bit forms and encode by buffer size", () => {
  assert.equal(decodeAddress(0x40, 0x40), 0);
  assert.equal(decodeAddress(0xc1, 0x50), 80);
  assert.equal(decodeAddress(0x0d, 0xdb), 3547);
  assert.deepEqual(encodeAddress(80, 1920), [0xc1, 0x50]);
  assert.deepEqual(encodeAddress(3547, 3564), [0xf7, 0x5b]);
  assert.equal(decodeAddress(0xf7, 0x5b), 3547);
  assert.deepEqual(encodeAddress(5000, 5000), [0x13, 0x88]);
});

test("Erase/Write lays out fields, text and the inserted cursor", () => {
  const screen = logon();
  assert.equal(screenText(screen).split("\n")[0].slice(0, 12), " USERID ==> ");
  assert.equal(screen.cursor, 12);
  assert.equal(screen.locked, false);
  assert.equal(screen.isProtectedAt(5), true);
  assert.equal(screen.isProtectedAt(12), false);
  assert.equal(screen.fieldEnd(12), 29);
});

test("typing fills the input field, sets its MDT and Enter reads it back", () => {
  const screen = logon();
  for (const byte of ebc("IBMUSER")) assert.equal(screen.typeByte(byte), true);
  assert.equal(screen.cursor, 19);
  const request = screen.attention(AID.enter);
  assert.deepEqual([...request.data], [AID.enter, ...encodeAddress(19, 1920), 0x11, ...encodeAddress(12, 1920), ...ebc("IBMUSER")]);
  assert.equal(screen.locked, true);
  assert.equal(screen.attention(AID.enter), null, "a locked keyboard sends nothing");
  // The host's reply restores the keyboard.
  screen.processRecord(Uint8Array.from([0xf1, 0x02]));
  assert.equal(screen.locked, false);
});

test("protected and numeric fields refuse input, and the error clears on the next good key", () => {
  const screen = logon();
  screen.setCursor(3);
  assert.equal(screen.typeByte(charToEbcdic("X")), false);
  assert.equal(screen.inputError, "protected");
  screen.processRecord(Uint8Array.from([0xf1, 0x02, ...sba(40), SF, NUMERIC, IC]));
  assert.equal(screen.typeByte(charToEbcdic("A")), false);
  assert.equal(screen.inputError, "numeric");
  assert.equal(screen.typeByte(charToEbcdic("7")), true);
  assert.equal(screen.inputError, "");
});

test("filling a field before an autoskip attribute jumps to the next input field", () => {
  const screen = new TN3270Screen();
  screen.processRecord(Uint8Array.from([0xf5, 0x02, ...sba(0), SF, UNPROTECTED, IC, ...sba(3), SF, SKIP, ...sba(10), SF, UNPROTECTED]));
  screen.typeByte(charToEbcdic("A"));
  screen.typeByte(charToEbcdic("B"));
  assert.equal(screen.cursor, 11);
});

test("insert mode shifts the field right and refuses when the field is full", () => {
  const screen = logon();
  for (const byte of ebc("AC")) screen.typeByte(byte);
  screen.setCursor(13);
  screen.insertMode = true;
  screen.typeByte(charToEbcdic("B"));
  assert.match(screenText(screen), /==> ABC/);
  screen.setCursor(12);
  for (let count = 0; count < 15; count += 1) screen.typeByte(charToEbcdic("Z"));
  assert.equal(screen.cursor, 27);
  screen.setCursor(12);
  assert.equal(screen.typeByte(charToEbcdic("Q")), false);
  assert.equal(screen.inputError, "overflow");
});

test("backspace, delete and Erase EOF edit within the field only", () => {
  const screen = logon();
  for (const byte of ebc("ABCD")) screen.typeByte(byte);
  screen.erase();
  assert.match(screenText(screen), /==> ABC /);
  screen.setCursor(12);
  screen.deleteAt(12);
  assert.match(screenText(screen), /==> BC /);
  screen.setCursor(12);
  assert.equal(screen.erase(), false, "backspace stops at the start of the field");
  screen.setCursor(13);
  screen.eraseEOF();
  assert.match(screenText(screen), /==> B {10}/);
});

test("tab, backtab and home move between input fields", () => {
  const screen = new TN3270Screen();
  screen.processRecord(Uint8Array.from([0xf5, 0x02, ...sba(0), SF, PROTECTED, ...sba(10), SF, UNPROTECTED,
    ...sba(20), SF, PROTECTED, ...sba(100), SF, UNPROTECTED, ...sba(110), SF, PROTECTED]));
  screen.home();
  assert.equal(screen.cursor, 11);
  screen.tab();
  assert.equal(screen.cursor, 101);
  screen.tab();
  assert.equal(screen.cursor, 11, "tab wraps to the first input field");
  screen.setCursor(105);
  screen.backtab();
  assert.equal(screen.cursor, 101, "backtab goes to the start of the current field first");
  screen.backtab();
  assert.equal(screen.cursor, 11);
});

test("Repeat to Address, Erase Unprotected to Address and Program Tab", () => {
  const screen = new TN3270Screen();
  screen.processRecord(Uint8Array.from([0xf5, 0x02, 0x3c, ...encodeAddress(80, 1920), charToEbcdic("-")]));
  assert.equal(screenText(screen).split("\n")[0], "-".repeat(80));
  screen.processRecord(Uint8Array.from([0xf5, 0x02, ...sba(0), SF, UNPROTECTED, ...ebc("KEEP? NO"), ...sba(20), SF, PROTECTED, ...ebc("LABEL"),
    ...sba(1), 0x12, ...encodeAddress(30, 1920)]));
  assert.equal(screenText(screen).split("\n")[0].trimEnd(), "                     LABEL");
  // PT after text nulls the rest of the field, then moves to the next input field.
  screen.processRecord(Uint8Array.from([0xf5, 0x02, ...sba(0), SF, UNPROTECTED, ...ebc("ABCDEFG"), ...sba(1), ...ebc("X"), 0x05,
    ...sba(10), SF, PROTECTED, ...sba(20), SF, UNPROTECTED, ...sba(1), ...ebc("Y"), 0x05, ...ebc("Z")]));
  const line = screenText(screen).split("\n")[0];
  assert.equal(line.slice(1, 3), "Y ");
  assert.equal(line[21], "Z");
});

test("extended attributes and Set Attribute colour the runs; hidden fields show blanks", () => {
  const screen = new TN3270Screen();
  screen.processRecord(Uint8Array.from([0xf5, 0x02,
    0x29, 0x02, 0xc0, PROTECTED, 0x42, 0xf2, ...ebc("RED"),
    0x28, 0x42, 0xf6, ...ebc("YEL"), 0x28, 0x00, 0x00,
    0x29, 0x02, 0xc0, PROTECTED, 0x41, 0xf2, ...ebc("REV"),
    SF, HIDDEN, ...ebc("SECRET"),
    SF, INTENSE_PROTECTED, ...ebc("HI"),
  ]));
  const runs = screenRuns(screen)[0];
  const textOf = (color) => runs.filter((run) => run.color === color && run.text.trim()).map((run) => run.text.trim()).join("|");
  assert.equal(textOf("red"), "RED");
  assert.equal(textOf("yellow"), "YEL");
  assert.ok(runs.some((run) => run.reverse && run.text.includes("REV")));
  assert.doesNotMatch(screenText(screen), /SECRET/);
  assert.ok(runs.some((run) => run.color === "white" && run.intense && run.text.includes("HI")));
  assert.equal(runs.filter((run) => run.cursor).length, 1);
});

test("Erase/Write Alternate switches to the model's size and Clear returns to 24x80", () => {
  const screen = new TN3270Screen({ model: "5" });
  screen.processRecord(Uint8Array.from([0x7e, 0x02, ...ebc("WIDE")]));
  assert.deepEqual([screen.rows, screen.cols], [27, 132]);
  assert.equal(screenText(screen).split("\n").length, 27);
  assert.equal(screenText(screen).split("\n")[0].length, 132);
  const request = screen.attention(AID.clear);
  assert.deepEqual([...request.data], [AID.clear], "Clear is a short read");
  assert.deepEqual([screen.rows, screen.cols], [24, 80]);
  assert.match(screenText(screen), /^[ \n]+$/);
});

test("PA keys send a short read; Read Modified All includes modified fields anyway", () => {
  const screen = logon();
  screen.typeByte(charToEbcdic("Q"));
  assert.deepEqual([...screen.attention(AID.pa1).data], [AID.pa1]);
  const [reply] = screen.processRecord(Uint8Array.from([0x6e]));
  assert.deepEqual([...reply], [AID.pa1, ...encodeAddress(13, 1920), 0x11, ...encodeAddress(12, 1920), charToEbcdic("Q")]);
});

test("Read Buffer returns every position with field attributes as SF orders", () => {
  const screen = new TN3270Screen();
  screen.processRecord(Uint8Array.from([0xf5, 0x02, SF, PROTECTED, ...ebc("A")]));
  const [reply] = screen.processRecord(Uint8Array.from([0xf2]));
  assert.equal(reply.length, 3 + 1 + 1920);
  assert.deepEqual([...reply.subarray(0, 6)], [AID.none, 0x40, 0x40, SF, PROTECTED, charToEbcdic("A")]);
});

test("unformatted screens read back every non-null character", () => {
  const screen = new TN3270Screen();
  screen.processRecord(Uint8Array.from([0xf5, 0x02]));
  for (const byte of ebc("LOGON")) screen.typeByte(byte);
  assert.deepEqual([...screen.attention(AID.enter).data], [AID.enter, ...encodeAddress(5, 1920), ...ebc("LOGON")]);
});

test("a Read Partition Query gets well-formed query replies with the model's alternate size", () => {
  const screen = new TN3270Screen({ model: "4" });
  const [reply] = screen.processRecord(Uint8Array.from([0xf3, 0x00, 0x05, 0x01, 0xff, 0x02]));
  assert.equal(reply[0], AID.structuredField);
  const codes = [];
  let index = 1;
  while (index < reply.length) {
    const length = (reply[index] << 8) | reply[index + 1];
    assert.equal(reply[index + 2], 0x81);
    codes.push(reply[index + 3]);
    if (reply[index + 3] === 0x81) {
      assert.deepEqual([...reply.subarray(index + 6, index + 10)], [0, 80, 0, 43], "usable area is 80x43");
    }
    index += length;
  }
  assert.equal(index, reply.length, "lengths cover the reply exactly");
  assert.deepEqual(codes, [0x80, 0x81, 0x84, 0x85, 0x86, 0x87, 0x88, 0xa6]);
  assert.deepEqual([...reply.subarray(5, 5 + codes.length)], codes, "the summary lists every reply");
});

test("Outbound 3270DS and Erase/Reset structured fields act like their commands", () => {
  const screen = new TN3270Screen({ model: "3" });
  screen.processRecord(Uint8Array.from([0xf3, 0x00, 0x04, 0x03, 0x80]));
  assert.deepEqual([screen.rows, screen.cols], [32, 80]);
  screen.processRecord(Uint8Array.from([0xf3, 0x00, 0x00, 0x40, 0x00, 0xf1, 0x02, ...ebc("HELLO")]));
  assert.match(screenText(screen), /^HELLO/);
});

test("Erase All Unprotected clears input, unlocks and homes the cursor", () => {
  const screen = logon();
  for (const byte of ebc("ABC")) screen.typeByte(byte);
  screen.attention(AID.enter);
  screen.processRecord(Uint8Array.from([0x6f]));
  assert.equal(screen.locked, false);
  assert.equal(screen.cursor, 12);
  assert.doesNotMatch(screenText(screen), /ABC/);
  assert.match(screenText(screen), /USERID/);
});
