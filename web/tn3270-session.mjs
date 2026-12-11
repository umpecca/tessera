import { charToEbcdic } from "./tn3270-ebcdic.mjs";
import { AID, TN3270Screen, tn3270TerminalType } from "./tn3270-screen.mjs";
import { DT_3270, DT_SSCP_LU, DT_UNBIND, TN3270Telnet } from "./tn3270-telnet.mjs";

// One TN3270 conversation: the telnet layer and the screen, joined. Bytes
// from the host go in through receive(); bytes for the host leave through
// send. changed() runs whenever the screen should be redrawn.

const attentionKeys = new Map([
  ["enter", AID.enter], ["clear", AID.clear], ["pa1", AID.pa1], ["pa2", AID.pa2], ["pa3", AID.pa3],
  ...Array.from({ length: 24 }, (_, index) => [`pf${index + 1}`, AID[`pf${index + 1}`]]),
]);

export const tn3270KeyNames = Object.freeze([...attentionKeys.keys(), "attn", "reset", "erase-eof", "erase-input",
  "erase", "delete", "insert", "tab", "backtab", "home", "newline", "field-end", "left", "right", "up", "down"]);

export class TN3270Session {
  constructor({ model, send, changed = () => {}, onMode = () => {}, onNVT = () => {} }) {
    this.screen = new TN3270Screen({ model });
    this.changed = changed;
    this.telnet = new TN3270Telnet({
      terminalType: tn3270TerminalType(this.screen.model),
      send,
      onMode,
      onNVT,
      onRecord: (record) => this.record(record),
    });
  }

  get mode() {
    return this.telnet.mode;
  }

  receive(bytes) {
    this.telnet.receive(bytes);
  }

  record({ dataType, data }) {
    if (dataType === DT_3270) {
      for (const reply of this.screen.processRecord(data)) this.telnet.sendRecord(reply);
    } else if (dataType === DT_SSCP_LU) {
      this.screen.processSSCP(data);
    } else if (dataType === DT_UNBIND) {
      this.screen.clear(false);
      this.screen.locked = false;
    }
    this.changed();
  }

  /** Performs a named 3270 key. Returns false when the screen refused it. */
  key(name) {
    const screen = this.screen;
    let accepted = true;
    if (attentionKeys.has(name)) {
      const request = screen.attention(attentionKeys.get(name));
      if (request) this.telnet.sendRecord(request.data, request.sscp ? DT_SSCP_LU : DT_3270);
      accepted = Boolean(request);
    } else {
      switch (name) {
        case "attn": this.telnet.sendAttention(); break;
        case "reset": screen.reset(); break;
        case "erase-eof": accepted = screen.eraseEOF(); break;
        case "erase-input": accepted = screen.eraseInput(); break;
        case "erase": accepted = screen.erase(); break;
        case "delete": accepted = screen.deleteAt(screen.cursor); break;
        case "insert": screen.insertMode = !screen.insertMode; break;
        case "tab": screen.tab(); break;
        case "backtab": screen.backtab(); break;
        case "home": screen.home(); break;
        case "newline": screen.newline(); break;
        case "field-end": screen.endOfField(); break;
        case "left": screen.moveCursor(0, -1); break;
        case "right": screen.moveCursor(0, 1); break;
        case "up": screen.moveCursor(-1, 0); break;
        case "down": screen.moveCursor(1, 0); break;
        default: return false;
      }
    }
    this.changed();
    return accepted;
  }

  /** Types text at the cursor; stops at the first character refused. */
  type(text) {
    let accepted = true;
    for (const char of String(text)) {
      if (char === "\r") continue;
      if (char === "\n") { this.screen.newline(); continue; }
      if (char === "\t") { this.screen.tab(); continue; }
      const byte = charToEbcdic(char);
      if (byte < 0 || !this.screen.typeByte(byte)) { accepted = false; break; }
    }
    this.changed();
    return accepted;
  }
}
