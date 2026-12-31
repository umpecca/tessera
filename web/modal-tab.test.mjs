import assert from "node:assert/strict";
import test from "node:test";
import { createEvents } from "./application-events.mjs";

function fixture() {
  const document = new EventTarget(), window = new EventTarget();
  const overlays = [];
  document.querySelectorAll = () => overlays;
  document.querySelector = () => document.dialog;
  window.getComputedStyle = node => ({ visibility: node.visibility || "visible", zIndex: node.zIndex });
  const node = () => ({
    tabIndex: 0,
    focus() { document.activeElement = this; },
    closest() { return this.inert; },
    matches() { return this.disabled; },
    getClientRects() { return this.hidden ? [] : [{}]; },
  });
  const overlay = (zIndex, ...controls) => {
    const modal = { ...node(), zIndex, querySelectorAll: () => controls };
    overlays.push(modal);
    return modal;
  };
  createEvents({}, { document, window }).registerFocus();
  const tab = (options = {}) => {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { key: "Tab" }, options);
    document.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { document, node, overlay, tab };
}

test("Tab cycles name and both action buttons, including reverse and disabled states", () => {
  const { document, node, overlay, tab } = fixture();
  const name = node(), cancel = node(), confirm = node();
  overlay(2, name, cancel, confirm);
  name.focus();
  for (const target of [cancel, confirm, name]) {
    assert.ok(tab());
    assert.equal(document.activeElement, target);
  }
  assert.ok(tab({ shiftKey: true }));
  assert.equal(document.activeElement, confirm);
  confirm.disabled = true;
  assert.ok(tab({ shiftKey: true }));
  assert.equal(document.activeElement, cancel);
  tab();
  assert.equal(document.activeElement, name);
});

test("the uppermost dialog owns Tab even when focus is on the underlying page", () => {
  const { document, node, overlay, tab } = fixture();
  const lower = node(), cancel = node(), destroy = node(), top = node();
  overlay(2, lower);
  overlay(2, cancel, destroy);
  overlay(1, node());
  lower.focus();
  tab();
  assert.equal(document.activeElement, cancel);
  tab();
  assert.equal(document.activeElement, destroy);
  tab();
  assert.equal(document.activeElement, cancel);
  document.dialog = { querySelectorAll: () => [top] };
  tab();
  assert.equal(document.activeElement, top);
});

test("hidden, inert and excluded controls are skipped even while a modal is busy", () => {
  const { document, node, overlay, tab } = fixture();
  const button = node();
  overlay(1, ...[{ hidden: true }, { inert: true }, { visibility: "hidden" }, { tabIndex: -1 }]
    .map(flags => Object.assign(node(), flags)), button);
  overlay(2, node()).hidden = true;
  tab();
  assert.equal(document.activeElement, button);
  button.disabled = true;
  document.activeElement = null;
  assert.ok(tab());
  assert.equal(document.activeElement, null);
});

test("terminal Tab, other keys, composition and modified shortcuts stay untouched", () => {
  const { node, overlay, tab } = fixture();
  assert.equal(tab(), false);
  overlay(1, node());
  for (const options of [{ key: "Enter" }, { key: "Escape" }, { isComposing: true },
    { ctrlKey: true }, { altKey: true }, { metaKey: true }]) assert.equal(tab(options), false);
});

test("Find cycles enabled controls only while it owns focus", () => {
  const { document, node, tab } = fixture();
  const input = node(), older = node(), newer = node(), close = node();
  const controls = [input, older, newer, close];
  const find = { querySelectorAll: () => controls };
  for (const control of controls) control.closest = selector => selector === ".terminal-find" ? find : null;
  newer.disabled = true;
  input.focus();
  for (const target of [older, close, input]) {
    assert.ok(tab());
    assert.equal(document.activeElement, target);
  }
  assert.ok(tab({ shiftKey: true }));
  assert.equal(document.activeElement, close);
  node().focus();
  assert.equal(tab(), false);
});
