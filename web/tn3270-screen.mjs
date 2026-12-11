import { ebcdicToChar } from "./tn3270-ebcdic.mjs";

// The 3270 display buffer: host data stream in (writes, orders, reads,
// structured fields), operator editing, and the inbound records the host
// reads back. Pure state, no DOM and no I/O; tn3270-session.mjs wires it to
// telnet, and the view draws screenRuns().

/** Screen sizes by 3278 model: [rows, columns] of the alternate size. */
export const tn3270Models = Object.freeze({ "2": [24, 80], "3": [32, 80], "4": [43, 80], "5": [27, 132] });
export const defaultTN3270Model = "2";

export function normalizeTN3270Model(value) {
  return Object.hasOwn(tn3270Models, String(value)) ? String(value) : defaultTN3270Model;
}

export function tn3270TerminalType(model) {
  return `IBM-3278-${normalizeTN3270Model(model)}-E`;
}

// Commands, in both their CCW (local) and SNA forms.
const CMD = {
  write: [0x01, 0xf1], eraseWrite: [0x05, 0xf5], eraseWriteAlternate: [0x0d, 0x7e],
  readBuffer: [0x02, 0xf2], readModified: [0x06, 0xf6], readModifiedAll: [0x0e, 0x6e],
  eraseAllUnprotected: [0x0f, 0x6f], writeStructuredField: [0x11, 0xf3],
};
const commandName = new Map(Object.entries(CMD).flatMap(([name, codes]) => codes.map((code) => [code, name])));

// Orders.
const ORDER_PT = 0x05, ORDER_GE = 0x08, ORDER_SBA = 0x11, ORDER_EUA = 0x12, ORDER_IC = 0x13,
  ORDER_SF = 0x1d, ORDER_SA = 0x28, ORDER_SFE = 0x29, ORDER_MF = 0x2c, ORDER_RA = 0x3c;

// WCC bits.
const WCC_RESET_MDT = 0x01, WCC_RESTORE = 0x02, WCC_ALARM = 0x04;

// Field attribute bits.
const FA_PROTECTED = 0x20, FA_NUMERIC = 0x10, FA_DISPLAY = 0x0c, FA_INTENSIFIED = 0x08, FA_HIDDEN = 0x0c, FA_MDT = 0x01;

// Extended attribute types.
const XA_ALL = 0x00, XA_HIGHLIGHT = 0x41, XA_COLOR = 0x42, XA_FIELD = 0xc0;

// AIDs.
export const AID = Object.freeze({
  none: 0x60, enter: 0x7d, clear: 0x6d, pa1: 0x6c, pa2: 0x6e, pa3: 0x6b, structuredField: 0x88,
  pf1: 0xf1, pf2: 0xf2, pf3: 0xf3, pf4: 0xf4, pf5: 0xf5, pf6: 0xf6, pf7: 0xf7, pf8: 0xf8, pf9: 0xf9,
  pf10: 0x7a, pf11: 0x7b, pf12: 0x7c, pf13: 0xc1, pf14: 0xc2, pf15: 0xc3, pf16: 0xc4, pf17: 0xc5,
  pf18: 0xc6, pf19: 0xc7, pf20: 0xc8, pf21: 0xc9, pf22: 0x4a, pf23: 0x4b, pf24: 0x4c,
});
const shortReadAIDs = new Set([AID.clear, AID.pa1, AID.pa2, AID.pa3]);

// Six-bit values as graphic bytes, for 12-bit addresses and field attributes
// sent back to the host.
const codeTable = [
  0x40, 0xc1, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f,
  0x50, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0x5a, 0x5b, 0x5c, 0x5d, 0x5e, 0x5f,
  0x60, 0x61, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0x6a, 0x6b, 0x6c, 0x6d, 0x6e, 0x6f,
  0xf0, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0x7a, 0x7b, 0x7c, 0x7d, 0x7e, 0x7f,
];

const EBCDIC_NULL = 0x00, EBCDIC_SPACE = 0x40, EBCDIC_DUP = 0x1c, EBCDIC_FM = 0x1e;
// Format controls a host may write as data; any other byte below 0x40 that
// isn't an order is dropped.
const formatControls = new Set([0x00, 0x0c, 0x0d, 0x15, 0x19, 0x1c, 0x1e, 0x3f, 0xff]);
// Characters a numeric field accepts: digits, period, minus and DUP.
const numericBytes = new Set([0xf0, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0x4b, 0x60, EBCDIC_DUP]);

export function decodeAddress(first, second) {
  if ((first & 0xc0) === 0) return ((first & 0x3f) << 8) | second;
  return ((first & 0x3f) << 6) | (second & 0x3f);
}

export function encodeAddress(address, size) {
  if (size > 4096) return [(address >> 8) & 0x3f, address & 0xff];
  return [codeTable[(address >> 6) & 0x3f], codeTable[address & 0x3f]];
}

export class TN3270Screen {
  constructor({ model = defaultTN3270Model } = {}) {
    this.model = normalizeTN3270Model(model);
    [this.alternateRows, this.alternateCols] = tn3270Models[this.model];
    this.defaultRows = 24;
    this.defaultCols = 80;
    const capacity = this.alternateRows * this.alternateCols;
    this.chars = new Uint8Array(capacity);
    this.fieldAttr = new Int16Array(capacity).fill(-1);
    this.fieldColor = new Uint8Array(capacity);
    this.fieldHighlight = new Uint8Array(capacity);
    this.charColor = new Uint8Array(capacity);
    this.charHighlight = new Uint8Array(capacity);
    this.rows = this.defaultRows;
    this.cols = this.defaultCols;
    this.cursor = 0;
    this.locked = false;
    this.inputError = "";
    this.insertMode = false;
    this.aid = AID.none;
    this.alarm = false;
    this.sscpStart = -1;
  }

  get size() {
    return this.rows * this.cols;
  }

  inc(address) {
    return (address + 1) % this.size;
  }

  dec(address) {
    return (address + this.size - 1) % this.size;
  }

  clear(alternate = false) {
    this.rows = alternate ? this.alternateRows : this.defaultRows;
    this.cols = alternate ? this.alternateCols : this.defaultCols;
    this.chars.fill(0);
    this.fieldAttr.fill(-1);
    this.fieldColor.fill(0);
    this.fieldHighlight.fill(0);
    this.charColor.fill(0);
    this.charHighlight.fill(0);
    this.cursor = 0;
    this.sscpStart = -1;
  }

  isFormatted() {
    for (let address = 0; address < this.size; address += 1) {
      if (this.fieldAttr[address] >= 0) return true;
    }
    return false;
  }

  /** Address of the attribute that governs address, or -1 when unformatted. */
  fieldStart(address) {
    let position = address;
    for (let step = 0; step < this.size; step += 1) {
      if (this.fieldAttr[position] >= 0) return position;
      position = this.dec(position);
    }
    return -1;
  }

  isProtectedAt(address) {
    if (this.fieldAttr[address] >= 0) return true;
    const start = this.fieldStart(address);
    return start >= 0 && (this.fieldAttr[start] & FA_PROTECTED) !== 0;
  }

  /** Last character position of the field holding address. */
  fieldEnd(address) {
    let position = address;
    for (let step = 0; step < this.size; step += 1) {
      const next = this.inc(position);
      if (this.fieldAttr[next] >= 0) return position;
      position = next;
    }
    return this.dec(address);
  }

  /** First character of the next unprotected field after address, or -1. */
  nextUnprotected(address) {
    let position = address;
    for (let step = 0; step < this.size; step += 1) {
      position = this.inc(position);
      const attr = this.fieldAttr[position];
      if (attr >= 0 && (attr & FA_PROTECTED) === 0 && this.fieldAttr[this.inc(position)] < 0) {
        return this.inc(position);
      }
    }
    return -1;
  }

  setModified(address) {
    const start = this.fieldStart(address);
    if (start >= 0) this.fieldAttr[start] |= FA_MDT;
  }

  resetMDT() {
    for (let address = 0; address < this.size; address += 1) {
      if (this.fieldAttr[address] >= 0) this.fieldAttr[address] &= ~FA_MDT;
    }
  }

  // ---- Host to terminal ---------------------------------------------------

  /**
   * Processes one outbound record and returns the inbound records it
   * produces (read replies, query replies), each to be sent as is.
   * @returns {Uint8Array[]}
   */
  processRecord(data) {
    if (!data.length) return [];
    const name = commandName.get(data[0]);
    switch (name) {
      case "write": case "eraseWrite": case "eraseWriteAlternate":
        this.write(name, data, 1);
        return [];
      case "eraseAllUnprotected":
        this.eraseAllUnprotected();
        return [];
      case "readBuffer":
        return [this.readBuffer(this.aid)];
      case "readModified":
        return [this.readModified(this.aid, false)];
      case "readModifiedAll":
        return [this.readModified(this.aid, true)];
      case "writeStructuredField":
        return this.structuredFields(data, 1);
      default:
        return [];
    }
  }

  /** Text an SSCP-LU (pre-session) record writes, shown unformatted. */
  processSSCP(data) {
    if (this.sscpStart < 0 || this.isFormatted()) {
      this.clear(false);
      this.sscpStart = 0;
    }
    let address = this.cursor;
    for (const byte of data) {
      if (byte === 0x15 || byte === 0x0d) {
        address = (Math.floor(address / this.cols) + 1) * this.cols % this.size;
      } else if (byte >= 0x40) {
        this.chars[address] = byte;
        address = this.inc(address);
      }
    }
    this.cursor = address;
    this.sscpStart = address;
    this.locked = false;
  }

  write(name, data, offset) {
    let index = offset;
    const wcc = index < data.length ? data[index++] : 0;
    if (name === "eraseWrite" || name === "eraseWriteAlternate") this.clear(name === "eraseWriteAlternate");
    this.sscpStart = -1;
    if (wcc & WCC_RESET_MDT) this.resetMDT();
    let address = name === "write" ? this.cursor : 0;
    let cursor = name === "write" ? this.cursor : 0;
    let color = 0, highlight = 0, lastWasText = false;
    const putChar = (byte) => {
      this.fieldAttr[address] = -1;
      this.chars[address] = byte;
      this.charColor[address] = color;
      this.charHighlight[address] = highlight;
      address = this.inc(address);
    };
    const setField = (attr, fieldColor = 0, fieldHighlight = 0) => {
      this.fieldAttr[address] = attr;
      this.chars[address] = 0;
      this.fieldColor[address] = fieldColor;
      this.fieldHighlight[address] = fieldHighlight;
      this.charColor[address] = 0;
      this.charHighlight[address] = 0;
      address = this.inc(address);
    };
    const readAddress = () => {
      const value = decodeAddress(data[index], data[index + 1]) % this.size;
      index += 2;
      return value;
    };
    while (index < data.length) {
      const byte = data[index++];
      let text = false;
      switch (byte) {
        case ORDER_SF:
          setField(data[index++] ?? 0);
          break;
        case ORDER_SFE: {
          const count = data[index++] ?? 0;
          let attr = 0, fieldColor = 0, fieldHighlight = 0;
          for (let pair = 0; pair < count && index + 1 < data.length; pair += 1, index += 2) {
            const [type, value] = [data[index], data[index + 1]];
            if (type === XA_FIELD) attr = value;
            else if (type === XA_COLOR) fieldColor = value;
            else if (type === XA_HIGHLIGHT) fieldHighlight = value;
          }
          setField(attr, fieldColor, fieldHighlight);
          break;
        }
        case ORDER_MF: {
          const count = data[index++] ?? 0;
          for (let pair = 0; pair < count && index + 1 < data.length; pair += 1, index += 2) {
            if (this.fieldAttr[address] < 0) continue;
            const [type, value] = [data[index], data[index + 1]];
            if (type === XA_FIELD) this.fieldAttr[address] = value;
            else if (type === XA_COLOR) this.fieldColor[address] = value;
            else if (type === XA_HIGHLIGHT) this.fieldHighlight[address] = value;
            else if (type === XA_ALL) { this.fieldColor[address] = 0; this.fieldHighlight[address] = 0; }
          }
          if (this.fieldAttr[address] >= 0) address = this.inc(address);
          break;
        }
        case ORDER_SBA:
          address = readAddress();
          break;
        case ORDER_IC:
          cursor = address;
          break;
        case ORDER_PT: {
          const start = this.fieldStart(address);
          if (lastWasText && this.fieldAttr[address] < 0 && (start < 0 || !(this.fieldAttr[start] & FA_PROTECTED))) {
            while (this.fieldAttr[address] < 0) {
              this.chars[address] = EBCDIC_NULL;
              address = this.inc(address);
              if (address === 0) break;
            }
          }
          for (;;) {
            const attr = this.fieldAttr[address];
            if (attr >= 0 && !(attr & FA_PROTECTED)) { address = this.inc(address); break; }
            address = this.inc(address);
            if (address === 0) break;
          }
          break;
        }
        case ORDER_RA: {
          const stop = readAddress();
          let fill = data[index++] ?? 0;
          if (fill === ORDER_GE) fill = data[index++] ?? 0;
          do putChar(fill); while (address !== stop);
          break;
        }
        case ORDER_EUA: {
          const stop = readAddress();
          do {
            if (!this.isProtectedAt(address)) this.chars[address] = EBCDIC_NULL;
            address = this.inc(address);
          } while (address !== stop);
          break;
        }
        case ORDER_SA: {
          const [type, value] = [data[index], data[index + 1]];
          index += 2;
          if (type === XA_ALL) { color = 0; highlight = 0; }
          else if (type === XA_COLOR) color = value;
          else if (type === XA_HIGHLIGHT) highlight = value;
          break;
        }
        case ORDER_GE:
          putChar(data[index++] ?? EBCDIC_SPACE);
          text = true;
          break;
        default:
          if (byte >= 0x40 || formatControls.has(byte)) {
            putChar(byte);
            text = true;
          }
      }
      lastWasText = text;
    }
    this.cursor = cursor;
    if (wcc & WCC_RESTORE) {
      this.locked = false;
      this.aid = AID.none;
      this.inputError = "";
    }
    if (wcc & WCC_ALARM) this.alarm = true;
  }

  eraseAllUnprotected() {
    for (let address = 0; address < this.size; address += 1) {
      const attr = this.fieldAttr[address];
      if (attr >= 0) {
        if (!(attr & FA_PROTECTED)) this.fieldAttr[address] &= ~FA_MDT;
      } else if (!this.isProtectedAt(address)) {
        this.chars[address] = EBCDIC_NULL;
      }
    }
    this.cursor = this.firstUnprotected();
    this.locked = false;
    this.aid = AID.none;
  }

  firstUnprotected() {
    if (!this.isFormatted()) return 0;
    const found = this.nextUnprotected(this.size - 1);
    return found < 0 ? 0 : found;
  }

  structuredFields(data, offset) {
    const replies = [];
    let index = offset;
    while (index + 2 < data.length) {
      let length = (data[index] << 8) | data[index + 1];
      if (length === 0) length = data.length - index;
      if (length < 3) break;
      const field = data.subarray(index, index + length);
      index += length;
      const id = field[2];
      if (id === 0x01 && field.length >= 5) {
        // Read Partition: Query, Query List, or a read of the partition.
        const type = field[4];
        if (type === 0x02 || type === 0x03) replies.push(this.queryReply());
        else if (type === 0xf2) replies.push(this.readBuffer(this.aid));
        else if (type === 0xf6) replies.push(this.readModified(this.aid, false));
        else if (type === 0x6e) replies.push(this.readModified(this.aid, true));
      } else if (id === 0x03 && field.length >= 4) {
        // Erase/Reset: 0x80 selects the alternate (implicit partition) size.
        this.clear((field[3] & 0x80) !== 0);
      } else if (id === 0x40 && field.length >= 5) {
        // Outbound 3270DS: partition ID, then an ordinary command.
        replies.push(...this.processRecord(field.subarray(4)));
      }
    }
    return replies;
  }

  // ---- Terminal to host ---------------------------------------------------

  readModified(aid, all) {
    const out = [aid];
    if (!all && shortReadAIDs.has(aid)) return Uint8Array.from(out);
    out.push(...encodeAddress(this.cursor, this.size));
    if (this.isFormatted()) {
      for (let address = 0; address < this.size; address += 1) {
        const attr = this.fieldAttr[address];
        if (attr < 0 || !(attr & FA_MDT)) continue;
        // The field runs to the next attribute, wrapping past the last
        // position if need be; the attribute at address always ends it.
        let position = this.inc(address);
        out.push(ORDER_SBA, ...encodeAddress(position, this.size));
        while (this.fieldAttr[position] < 0) {
          if (this.chars[position] !== EBCDIC_NULL) out.push(this.chars[position]);
          position = this.inc(position);
        }
      }
    } else {
      for (let address = 0; address < this.size; address += 1) {
        if (this.chars[address] !== EBCDIC_NULL) out.push(this.chars[address]);
      }
    }
    return Uint8Array.from(out);
  }

  readBuffer(aid) {
    const out = [aid, ...encodeAddress(this.cursor, this.size)];
    for (let address = 0; address < this.size; address += 1) {
      const attr = this.fieldAttr[address];
      if (attr >= 0) out.push(ORDER_SF, codeTable[attr & 0x3f]);
      else out.push(this.chars[address]);
    }
    return Uint8Array.from(out);
  }

  queryReply() {
    const field = (qcode, body) => {
      const length = body.length + 4;
      return [(length >> 8) & 0xff, length & 0xff, 0x81, qcode, ...body];
    };
    const word = (value) => [(value >> 8) & 0xff, value & 0xff];
    const qcodes = [0x80, 0x81, 0x84, 0x85, 0x86, 0x87, 0x88, 0xa6];
    const capacity = this.alternateRows * this.alternateCols;
    const out = [AID.structuredField];
    out.push(...field(0x80, qcodes));
    // Usable Area: 12/14-bit addressing, size, millimetre units with a
    // 3279-2's resolution, cell size and buffer size.
    out.push(...field(0x81, [0x01, 0x00, ...word(this.alternateCols), ...word(this.alternateRows), 0x01,
      0x00, 0x0a, 0x02, 0xe5, 0x00, 0x02, 0x00, 0x6f, 0x09, 0x0c, ...word(capacity)]));
    // Alphanumeric Partitions: one partition the size of the buffer.
    out.push(...field(0x84, [0x00, ...word(capacity), 0x00]));
    // Character Sets: one non-loadable set, CGCSGID 697/37.
    out.push(...field(0x85, [0x82, 0x00, 0x09, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x07,
      0x00, 0x10, 0x00, 0x02, 0xb9, 0x00, 0x25]));
    // Color: default green plus the seven base colours.
    out.push(...field(0x86, [0x00, 0x08, 0x00, 0xf4, 0xf1, 0xf1, 0xf2, 0xf2, 0xf3, 0xf3, 0xf4, 0xf4, 0xf5, 0xf5, 0xf6, 0xf6, 0xf7, 0xf7]));
    // Highlighting: default, blink, reverse, underscore.
    out.push(...field(0x87, [0x04, 0x00, 0xf0, 0xf1, 0xf1, 0xf2, 0xf2, 0xf4, 0xf4]));
    // Reply Modes: field, extended field, character.
    out.push(...field(0x88, [0x00, 0x01, 0x02]));
    // Implicit Partition: default and alternate sizes.
    out.push(...field(0xa6, [0x00, 0x00, 0x0b, 0x01, 0x00, ...word(this.defaultCols), ...word(this.defaultRows),
      ...word(this.alternateCols), ...word(this.alternateRows)]));
    return Uint8Array.from(out);
  }

  // ---- Operator input -----------------------------------------------------

  rejectInput(reason) {
    this.inputError = reason;
    return false;
  }

  /** Types one EBCDIC graphic at the cursor. Returns false when refused. */
  typeByte(byte) {
    if (this.locked) return this.rejectInput("locked");
    const address = this.cursor;
    const formatted = this.isFormatted();
    let start = -1;
    if (formatted) {
      if (this.fieldAttr[address] >= 0) return this.rejectInput("protected");
      start = this.fieldStart(address);
      const attr = this.fieldAttr[start];
      if (attr & FA_PROTECTED) return this.rejectInput("protected");
      if ((attr & FA_NUMERIC) && !numericBytes.has(byte)) return this.rejectInput("numeric");
    }
    if (this.insertMode) {
      const end = formatted ? this.fieldEnd(address) : this.size - 1;
      if (this.chars[end] !== EBCDIC_NULL && this.chars[end] !== EBCDIC_SPACE) return this.rejectInput("overflow");
      for (let position = end; position !== address; position = this.dec(position)) {
        const previous = this.dec(position);
        this.chars[position] = this.chars[previous];
        this.charColor[position] = this.charColor[previous];
        this.charHighlight[position] = this.charHighlight[previous];
      }
    }
    this.chars[address] = byte;
    this.charColor[address] = 0;
    this.charHighlight[address] = 0;
    if (formatted) this.fieldAttr[start] |= FA_MDT;
    this.inputError = "";
    let next = this.inc(address);
    if (formatted && this.fieldAttr[next] >= 0) {
      const attr = this.fieldAttr[next];
      if ((attr & FA_PROTECTED) && (attr & FA_NUMERIC)) {
        const found = this.nextUnprotected(address);
        next = found < 0 ? next : found;
      } else {
        while (this.fieldAttr[next] >= 0 && next !== address) next = this.inc(next);
      }
    }
    this.cursor = next;
    return true;
  }

  canEditAt(address) {
    if (this.locked) return this.rejectInput("locked");
    if (this.isFormatted() && this.isProtectedAt(address)) return this.rejectInput("protected");
    return true;
  }

  deleteAt(address) {
    if (!this.canEditAt(address)) return false;
    const end = this.isFormatted() ? this.fieldEnd(address) : this.size - 1;
    for (let position = address; position !== end; position = this.inc(position)) {
      const next = this.inc(position);
      this.chars[position] = this.chars[next];
      this.charColor[position] = this.charColor[next];
      this.charHighlight[position] = this.charHighlight[next];
    }
    this.chars[end] = EBCDIC_NULL;
    this.setModified(address);
    this.inputError = "";
    return true;
  }

  /** Backspace: back one position within the field, deleting what's there. */
  erase() {
    if (this.locked) return this.rejectInput("locked");
    const previous = this.dec(this.cursor);
    if (this.isFormatted() && (this.fieldAttr[previous] >= 0 || this.fieldAttr[this.cursor] >= 0)) {
      return this.rejectInput("protected");
    }
    if (!this.canEditAt(previous)) return false;
    this.cursor = previous;
    return this.deleteAt(previous);
  }

  eraseEOF() {
    const address = this.cursor;
    if (!this.canEditAt(address)) return false;
    const end = this.isFormatted() ? this.fieldEnd(address) : this.size - 1;
    for (let position = address; ; position = this.inc(position)) {
      this.chars[position] = EBCDIC_NULL;
      if (position === end) break;
    }
    this.setModified(address);
    this.inputError = "";
    return true;
  }

  eraseInput() {
    if (this.locked) return this.rejectInput("locked");
    if (!this.isFormatted()) {
      this.chars.fill(0, 0, this.size);
      this.cursor = 0;
      return true;
    }
    for (let address = 0; address < this.size; address += 1) {
      const attr = this.fieldAttr[address];
      if (attr >= 0) {
        if (!(attr & FA_PROTECTED)) this.fieldAttr[address] &= ~FA_MDT;
      } else if (!this.isProtectedAt(address)) {
        this.chars[address] = EBCDIC_NULL;
      }
    }
    this.cursor = this.firstUnprotected();
    this.inputError = "";
    return true;
  }

  tab() {
    if (!this.isFormatted()) { this.cursor = 0; return; }
    const found = this.nextUnprotected(this.cursor);
    this.cursor = found < 0 ? 0 : found;
  }

  backtab() {
    if (!this.isFormatted()) { this.cursor = 0; return; }
    const original = this.cursor;
    let position = original;
    for (let step = 0; step < this.size; step += 1) {
      position = this.dec(position);
      const attr = this.fieldAttr[position];
      const first = this.inc(position);
      if (attr >= 0 && !(attr & FA_PROTECTED) && this.fieldAttr[first] < 0 && first !== original) {
        this.cursor = first;
        return;
      }
    }
  }

  home() {
    this.cursor = this.firstUnprotected();
  }

  newline() {
    const nextRow = (Math.floor(this.cursor / this.cols) + 1) % this.rows;
    const address = nextRow * this.cols;
    if (!this.isFormatted() || !this.isProtectedAt(address)) { this.cursor = address; return; }
    // An input field whose attribute opens the line counts as on that line.
    const found = this.nextUnprotected(this.dec(address));
    this.cursor = found < 0 ? address : found;
  }

  /** End: just past the last character in the current input field. */
  endOfField() {
    if (!this.isFormatted() || this.isProtectedAt(this.cursor)) return;
    const start = this.fieldStart(this.cursor);
    const end = this.fieldEnd(this.cursor);
    let position = end;
    while (position !== start && this.chars[position] === EBCDIC_NULL) position = this.dec(position);
    this.cursor = position === start ? this.inc(start) : (position === end ? end : this.inc(position));
  }

  moveCursor(rowDelta, colDelta) {
    const size = this.size;
    this.cursor = ((this.cursor + rowDelta * this.cols + colDelta) % size + size) % size;
  }

  setCursor(address) {
    if (address >= 0 && address < this.size) this.cursor = address;
  }

  /** Builds the record an attention key sends, and locks the keyboard. */
  attention(aid) {
    if (this.locked) {
      this.inputError = "locked";
      return null;
    }
    if (aid === AID.clear) {
      this.clear(false);
    }
    this.aid = aid;
    this.locked = true;
    this.insertMode = false;
    this.inputError = "";
    if (this.sscpStart >= 0 && aid === AID.enter) {
      // Before a session is bound the host reads only what was typed since
      // its last message, with no AID or cursor address.
      const out = [];
      for (let address = this.sscpStart; address < this.size; address += 1) {
        if (this.chars[address] !== EBCDIC_NULL) out.push(this.chars[address]);
      }
      return { sscp: true, data: Uint8Array.from(out) };
    }
    return { sscp: false, data: this.readModified(aid, false) };
  }

  reset() {
    this.locked = false;
    this.insertMode = false;
    this.inputError = "";
  }
}

// ---- Display ----------------------------------------------------------------

const colorNames = new Map([
  [0xf0, "white"], [0xf1, "blue"], [0xf2, "red"], [0xf3, "pink"], [0xf4, "green"], [0xf5, "turquoise"],
  [0xf6, "yellow"], [0xf7, "white"], [0xf8, "black"], [0xf9, "blue"], [0xfa, "yellow"], [0xfb, "pink"],
  [0xfc, "green"], [0xfd, "turquoise"], [0xfe, "white"], [0xff, "white"],
]);

function baseColor(attr) {
  if (attr < 0) return "green";
  const intensified = (attr & FA_DISPLAY) === FA_INTENSIFIED;
  if (attr & FA_PROTECTED) return intensified ? "white" : "blue";
  return intensified ? "red" : "green";
}

function displayChar(byte) {
  if (byte === EBCDIC_DUP) return "*";
  if (byte === EBCDIC_FM) return ";";
  if (byte < 0x40) return " ";
  return ebcdicToChar(byte);
}

/**
 * The screen as rows of styled runs: { text, color, reverse, underline,
 * blink, intense, cursor }. The cursor cell is always a run of its own.
 */
export function screenRuns(screen) {
  const rows = [];
  const formatted = screen.isFormatted();
  // The attribute governing position 0 may sit at the end of the buffer.
  let fieldAddress = formatted ? screen.fieldStart(screen.size - 1) : -1;
  for (let row = 0; row < screen.rows; row += 1) {
    const runs = [];
    let current = null;
    for (let col = 0; col < screen.cols; col += 1) {
      const address = row * screen.cols + col;
      let text = " ", color = "green", highlight = 0, attr = -1;
      if (screen.fieldAttr[address] >= 0) {
        fieldAddress = address;
      } else {
        attr = fieldAddress >= 0 ? screen.fieldAttr[fieldAddress] : -1;
        color = colorNames.get(screen.charColor[address]) || (fieldAddress >= 0 ? colorNames.get(screen.fieldColor[fieldAddress]) : undefined) || baseColor(attr);
        highlight = screen.charHighlight[address] || (fieldAddress >= 0 ? screen.fieldHighlight[fieldAddress] : 0);
        const hidden = attr >= 0 && (attr & FA_DISPLAY) === FA_HIDDEN;
        text = hidden ? " " : displayChar(screen.chars[address]);
      }
      const style = {
        color,
        reverse: highlight === 0xf2,
        underline: highlight === 0xf4,
        blink: highlight === 0xf1,
        intense: highlight === 0xf8 || (attr >= 0 && (attr & FA_DISPLAY) === FA_INTENSIFIED),
        cursor: address === screen.cursor,
      };
      if (current && !style.cursor && !current.cursor && current.color === style.color && current.reverse === style.reverse
        && current.underline === style.underline && current.blink === style.blink && current.intense === style.intense) {
        current.text += text;
      } else {
        current = { text, ...style };
        runs.push(current);
      }
    }
    rows.push(runs);
  }
  return rows;
}

/** Plain text of the screen as displayed, one line per row. */
export function screenText(screen) {
  return screenRuns(screen).map((runs) => runs.map((run) => run.text).join("")).join("\n");
}
