// Explicitly move focus for hardware keyboards when WebKit skips form controls.
// Leave the page edges to the browser, but keep modal focus in the workspace dialog.
export function bindSignInFocus(form, { modal = false } = {}) {
  form.addEventListener("keydown", event => {
    if (event.key !== "Tab" || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.altKey || event.metaKey) return;
    const controls = [...form.elements].filter(control =>
      control.tabIndex >= 0 && !control.disabled && control.getClientRects().length);
    const index = controls.indexOf(event.target);
    if (index < 0) return;
    const next = index + (event.shiftKey ? -1 : 1);
    const target = controls[next] ?? (modal && (event.shiftKey ? controls.at(-1) : controls[0]));
    if (!target) return;
    event.preventDefault();
    target.focus();
  });
}

export function bindCapsLockWarning(password) {
  const warning = password.ownerDocument.createElement("p");
  warning.className = "sign-in-caps-lock";
  warning.setAttribute("role", "status");
  password.closest("label").after(warning);

  function update(event) {
    const message = event.getModifierState?.("CapsLock") ? "Caps Lock is on" : "";
    // Avoid repeating the same live announcement on every keystroke.
    if (warning.textContent !== message) warning.textContent = message;
  }
  password.addEventListener("keydown", update);
  password.addEventListener("keyup", update);
  password.addEventListener("blur", () => { warning.textContent = ""; });
}

const login = globalThis.document?.querySelector('form[action="/login"]');
if (login) {
  bindSignInFocus(login);
  bindCapsLockWarning(login.elements.password);
}
