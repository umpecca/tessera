import assert from "node:assert/strict";
import test from "node:test";
import { bindCapsLockWarning, bindSignInFocus } from "./assets/sign-in-focus.mjs";

function fixture(modal = false) {
  let keydown, focused;
  const elements = ["name", "password", "remember", "submit"].map(name => ({
    name, tabIndex: 0, getClientRects: () => [{}], focus() { focused = name; },
  }));
  bindSignInFocus({ elements, addEventListener(type, handler) {
    assert.equal(type, "keydown");
    keydown = handler;
  } }, { modal });
  function press(index, options = {}) {
    focused = undefined;
    let prevented = false;
    keydown({ key: "Tab", target: elements[index], preventDefault() { prevented = true; }, ...options });
    assert.equal(prevented, focused !== undefined);
    return focused;
  }
  return { elements, press };
}

test("login Tab follows form order and leaves the page boundaries to the browser", () => {
  const { press } = fixture();
  assert.equal(press(0), "password");
  assert.equal(press(1, { shiftKey: true }), "name");
  assert.equal(press(1), "remember");
  assert.equal(press(2), "submit");
  assert.equal(press(3), undefined);
  assert.equal(press(0, { shiftKey: true }), undefined);
});

test("reauthentication wraps and skips a fixed username and temporarily disabled submit", () => {
  const { elements, press } = fixture(true);
  elements[0].getClientRects = () => [];
  elements[3].disabled = true;
  assert.equal(press(1, { shiftKey: true }), "remember");
  assert.equal(press(2), "password");
  elements[3].disabled = false;
  assert.equal(press(2), "submit");
  assert.equal(press(3), "password");
});

test("login leaves Enter, browser shortcuts, composition and handled events alone", () => {
  const { press } = fixture();
  for (const option of [{ key: "Enter" }, { ctrlKey: true }, { metaKey: true },
    { altKey: true }, { isComposing: true }, { defaultPrevented: true }]) {
    assert.equal(press(0, option), undefined);
  }
});

test("Caps Lock status updates on press and release without repeating announcements", () => {
  const handlers = {};
  const messages = [];
  const warning = {
    get textContent() { return messages.at(-1) ?? ""; },
    set textContent(value) { messages.push(value); },
    setAttribute(name, value) { assert.deepEqual([name, value], ["role", "status"]); },
  };
  bindCapsLockWarning({
    ownerDocument: { createElement: () => warning },
    closest: () => ({ after: node => assert.equal(node, warning) }),
    addEventListener(type, handler) { handlers[type] = handler; },
  });
  const on = { getModifierState: key => key === "CapsLock" };
  handlers.keydown({});
  handlers.keydown(on);
  handlers.keyup(on);
  handlers.keydown(on);
  assert.deepEqual(messages, ["Caps Lock is on"]);
  handlers.keyup({ getModifierState: () => false });
  assert.equal(warning.textContent, "");
  handlers.keyup(on);
  assert.equal(warning.textContent, "Caps Lock is on");
  handlers.blur();
  assert.equal(warning.textContent, "");
});
