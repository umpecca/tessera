import { asciiBytes, asciiText } from "./tn3270-ebcdic.mjs";

// Telnet negotiation and record framing for TN3270 (RFC 1576) and TN3270E
// (RFC 2355). Bytes from the host go in through receive(); complete 3270
// records come out through onRecord, and everything this side must say goes
// out through send. No I/O happens here, so tests drive it byte by byte.

export const IAC = 255, DONT = 254, DO = 253, WONT = 252, WILL = 251, SB = 250, SE = 240, EOR = 239, IP = 244;
export const OPT_BINARY = 0, OPT_ECHO = 1, OPT_SGA = 3, OPT_TTYPE = 24, OPT_EOR = 25, OPT_TN3270E = 40;
const TTYPE_IS = 0, TTYPE_SEND = 1;

// TN3270E subnegotiation vocabulary.
export const E_CONNECT = 1, E_DEVICE_TYPE = 2, E_FUNCTIONS = 3, E_IS = 4, E_REASON = 5, E_REJECT = 6, E_REQUEST = 7, E_SEND = 8;
export const FN_BIND_IMAGE = 0, FN_RESPONSES = 2;
// TN3270E header data types.
export const DT_3270 = 0x00, DT_SCS = 0x01, DT_RESPONSE = 0x02, DT_BIND = 0x03, DT_UNBIND = 0x04, DT_NVT = 0x05, DT_SSCP_LU = 0x07;
const RESPONSE_ALWAYS = 0x02;

const requestedFunctions = [FN_BIND_IMAGE, FN_RESPONSES];

export class TN3270Telnet {
  /**
   * @param {{ terminalType: string, send: (bytes: Uint8Array) => void,
   *   onRecord: (record: { dataType: number, data: Uint8Array }) => void,
   *   onNVT?: (text: string) => void, onMode?: (mode: string) => void,
   *   tn3270e?: boolean }} options
   */
  constructor({ terminalType, send, onRecord, onNVT = () => {}, onMode = () => {}, tn3270e = true }) {
    Object.assign(this, { terminalType, sendBytes: send, onRecord, onNVT, onMode });
    this.allowTN3270E = tn3270e;
    this.local = new Set();   // options this side WILL do
    this.remote = new Set();  // options the host WILL do
    this.functions = null;    // agreed TN3270E functions, once negotiated
    this.deviceType = "";
    this.luName = "";
    this.state = "data";
    this.command = 0;
    this.subnegotiation = [];
    this.record = [];
    this.mode = "nvt";
  }

  get tn3270e() {
    return this.local.has(OPT_TN3270E) && this.functions !== null;
  }

  receive(bytes) {
    for (const byte of bytes) this.receiveByte(byte);
    this.flushNVT();
  }

  receiveByte(byte) {
    switch (this.state) {
      case "data":
        if (byte === IAC) this.state = "iac";
        else this.record.push(byte);
        return;
      case "iac":
        this.state = "data";
        if (byte === IAC) this.record.push(IAC);
        else if (byte === EOR) this.endRecord();
        else if (byte === SB) { this.subnegotiation = []; this.state = "sb"; }
        else if (byte >= WILL && byte <= DONT) { this.command = byte; this.state = "option"; }
        return;
      case "option":
        this.state = "data";
        this.negotiate(this.command, byte);
        return;
      case "sb":
        if (byte === IAC) this.state = "sb-iac";
        else this.subnegotiation.push(byte);
        return;
      case "sb-iac":
        if (byte === SE) { this.state = "data"; this.subnegotiate(this.subnegotiation); }
        else { this.subnegotiation.push(byte); this.state = "sb"; }
        return;
    }
  }

  // NVT text arrives without EOR; deliver it as it comes so a host that
  // talks plain telnet before (or instead of) 3270 can be seen.
  flushNVT() {
    if (this.mode !== "nvt" || !this.record.length) return;
    const text = asciiText(this.record.map((byte) => byte & 0x7f));
    this.record = [];
    this.onNVT(text);
  }

  endRecord() {
    if (this.mode === "nvt") { this.flushNVT(); return; }
    const bytes = Uint8Array.from(this.record);
    this.record = [];
    if (this.tn3270e) {
      if (bytes.length < 5) return;
      const dataType = bytes[0], responseFlag = bytes[2], sequence = (bytes[3] << 8) | bytes[4];
      this.onRecord({ dataType, data: bytes.subarray(5) });
      if (dataType === DT_3270 && responseFlag === RESPONSE_ALWAYS && this.functions.includes(FN_RESPONSES)) {
        // Positive response, "device end".
        this.sendRecord([0x00], DT_RESPONSE, sequence);
      }
      return;
    }
    this.onRecord({ dataType: DT_3270, data: bytes });
  }

  /** Sends one inbound 3270 record, framed for the negotiated protocol. */
  sendRecord(data, dataType = DT_3270, sequence = 0) {
    const out = [];
    if (this.tn3270e) out.push(dataType, 0, 0, (sequence >> 8) & 0xff, sequence & 0xff);
    out.push(...data);
    const escaped = [];
    for (const byte of out) {
      escaped.push(byte);
      if (byte === IAC) escaped.push(IAC);
    }
    escaped.push(IAC, EOR);
    this.sendBytes(Uint8Array.from(escaped));
  }

  /** Telnet Interrupt Process, which 3270 hosts take as ATTN. */
  sendAttention() {
    this.sendBytes(Uint8Array.of(IAC, IP));
  }

  reply(command, option) {
    this.sendBytes(Uint8Array.of(IAC, command, option));
  }

  subnegotiationReply(bytes) {
    this.sendBytes(Uint8Array.from([IAC, SB, ...bytes, IAC, SE]));
  }

  negotiate(command, option) {
    if (command === DO) {
      const wanted = option === OPT_BINARY || option === OPT_EOR || option === OPT_TTYPE
        || (option === OPT_TN3270E && this.allowTN3270E);
      if (!wanted) { this.reply(WONT, option); return; }
      if (!this.local.has(option)) { this.local.add(option); this.reply(WILL, option); }
    } else if (command === DONT) {
      if (this.local.delete(option)) this.reply(WONT, option);
      if (option === OPT_TN3270E) { this.allowTN3270E = false; this.functions = null; }
    } else if (command === WILL) {
      const wanted = option === OPT_BINARY || option === OPT_EOR || option === OPT_SGA || option === OPT_ECHO;
      if (!wanted) { this.reply(DONT, option); return; }
      if (!this.remote.has(option)) { this.remote.add(option); this.reply(DO, option); }
    } else if (command === WONT) {
      if (this.remote.delete(option)) this.reply(DONT, option);
    }
    this.updateMode();
  }

  subnegotiate(bytes) {
    const [option, verb] = bytes;
    if (option === OPT_TTYPE && verb === TTYPE_SEND) {
      this.subnegotiationReply([OPT_TTYPE, TTYPE_IS, ...asciiBytes(this.terminalType)]);
      return;
    }
    if (option !== OPT_TN3270E || !this.local.has(OPT_TN3270E)) return;
    const operation = bytes[1];
    if (operation === E_SEND && bytes[2] === E_DEVICE_TYPE) {
      this.subnegotiationReply([OPT_TN3270E, E_DEVICE_TYPE, E_REQUEST, ...asciiBytes(this.terminalType)]);
    } else if (operation === E_DEVICE_TYPE && bytes[2] === E_IS) {
      const rest = bytes.slice(3);
      const connect = rest.indexOf(E_CONNECT);
      this.deviceType = asciiText(connect >= 0 ? rest.slice(0, connect) : rest);
      this.luName = connect >= 0 ? asciiText(rest.slice(connect + 1)) : "";
      this.subnegotiationReply([OPT_TN3270E, E_FUNCTIONS, E_REQUEST, ...requestedFunctions]);
    } else if (operation === E_DEVICE_TYPE && bytes[2] === E_REJECT) {
      // The host won't take this device type: fall back to plain TN3270,
      // which it then negotiates through TERMINAL-TYPE.
      this.allowTN3270E = false;
      this.local.delete(OPT_TN3270E);
      this.reply(WONT, OPT_TN3270E);
    } else if (operation === E_FUNCTIONS && bytes[2] === E_IS) {
      this.functions = bytes.slice(3);
    } else if (operation === E_FUNCTIONS && bytes[2] === E_REQUEST) {
      const offered = bytes.slice(3);
      const agreed = offered.filter((fn) => requestedFunctions.includes(fn));
      if (agreed.length === offered.length) {
        this.functions = agreed;
        this.subnegotiationReply([OPT_TN3270E, E_FUNCTIONS, E_IS, ...agreed]);
      } else {
        this.subnegotiationReply([OPT_TN3270E, E_FUNCTIONS, E_REQUEST, ...agreed]);
      }
    }
    this.updateMode();
  }

  updateMode() {
    let mode = "nvt";
    if (this.tn3270e) mode = "tn3270e";
    else if (this.local.has(OPT_BINARY) && this.remote.has(OPT_BINARY) && this.local.has(OPT_EOR) && this.remote.has(OPT_EOR)) mode = "tn3270";
    if (mode === this.mode) return;
    this.mode = mode;
    this.record = [];
    this.onMode(mode);
  }
}
