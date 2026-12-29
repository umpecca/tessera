import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  localHTTPSConfigWithCurrentHostname,
  localHTTPSDraft,
  localHTTPSNextURL,
  splitLocalHTTPSNames,
  validateLocalHTTPSDraft,
} from "./local-https-settings.mjs";

test("prefills the current DNS hostname without replacing saved names", () => {
  const config = { dnsNames: ["saved.example.test"] };
  assert.deepEqual(localHTTPSConfigWithCurrentHostname(config, "Tessera.Home.Arpa"), {
    dnsNames: ["tessera.home.arpa", "saved.example.test"],
  });
  assert.deepEqual(config, { dnsNames: ["saved.example.test"] });
});

test("does not prefill IP literals, localhost, or an existing hostname", () => {
  const config = { dnsNames: ["tessera.home.arpa"] };
  assert.equal(localHTTPSConfigWithCurrentHostname(config, "tessera.home.arpa"), config);
  assert.equal(localHTTPSConfigWithCurrentHostname(config, "localhost"), config);
  assert.equal(localHTTPSConfigWithCurrentHostname(config, "192.168.1.20"), config);
  assert.equal(localHTTPSConfigWithCurrentHostname(config, "[fd7a:115c:a1e0::1]"), config);
});

test("splits and de-duplicates certificate names", () => {
  assert.deepEqual(splitLocalHTTPSNames("tessera.local, localhost\ntessera.local"), ["tessera.local", "localhost"]);
});

test("builds and validates an enabled Local HTTPS draft", () => {
  const draft = localHTTPSDraft({
    enabled: true,
    httpsAddress: " 0.0.0.0:7332 ",
    dnsNames: "tessera.local",
    ipAddresses: "192.168.1.20",
  });
  assert.equal(validateLocalHTTPSDraft(draft), "");
  assert.equal(draft.httpsAddress, "0.0.0.0:7332");
});

test("Local HTTPS rejects missing, malformed and out-of-range ports before enrollment", () => {
  const draft = localHTTPSDraft({ enabled: true, dnsNames: "tessera.local" });
  for (const address of ["", "host", "host:", "host:7332:1", "::1:7332", "[::1]"]) {
    assert.match(validateLocalHTTPSDraft({ ...draft, httpsAddress: address }), /host:port/, address);
  }
  for (const port of ["abc", "-1", "+5", " 80", "80.5", "0x50", "1e3", "65536", "99999"]) {
    assert.match(validateLocalHTTPSDraft({ ...draft, httpsAddress: "host:" + port }), /port number/, port);
  }
  assert.equal(validateLocalHTTPSDraft({ ...draft, enabled: false }), "");
});

test("Local HTTPS accepts numeric boundaries and preserves active named listeners", () => {
  const draft = localHTTPSDraft({ enabled: true, dnsNames: "tessera.local" });
  for (const address of [":7332", "localhost:8443", "127.0.0.1:0", "[::]:1", "[fd00::1]:65535"]) {
    assert.equal(validateLocalHTTPSDraft({ ...draft, httpsAddress: address }), "", address);
  }
  const current = { ...draft, httpsAddress: "host:https" };
  assert.equal(validateLocalHTTPSDraft({ ...current, dnsNames: ["new.local"] }, current), "");
  assert.match(validateLocalHTTPSDraft({ ...current, httpsAddress: "host:abc" }, current), /port number/);
});

test("requires a certificate identity", () => {
  const noNames = localHTTPSDraft({ enabled: true, httpsAddress: "0.0.0.0:7331" });
  assert.match(validateLocalHTTPSDraft(noNames), /DNS name or IP/);
  noNames.dnsNames = ["tessera.local"];
});

test("chooses enrollment, HTTPS, or HTTP after a restart", () => {
  assert.equal(localHTTPSNextURL({ config: { enabled: true }, enrollmentURL: "http://setup/", httpsURL: "https://app/" }, "http://old/"), "http://setup/");
  assert.equal(localHTTPSNextURL({ config: { enabled: true }, httpsURL: "https://app/" }, "http://old/"), "https://app/");
  assert.equal(localHTTPSNextURL({ config: { enabled: false }, httpURL: "http://app/" }, "https://old/"), "http://app/");
});

test("the command palette opens the Local HTTPS modal and saves host settings", () => {
  const source = ["command-palette.mjs", "local-https-dialog.mjs"].map(name => readFileSync(new URL(name, import.meta.url), "utf8")).join("\n");
  assert.match(source, /id: "local-https", label: "Local HTTPS\.\.\."/);
  assert.match(source, /function renderLocalHTTPSModal\(/);
  assert.match(source, /fetch\("\/api\/host\/https", \{/);
  assert.match(source, /Saving host settings and preparing certificates/);
  assert.match(source, /enrollment\.textContent = "Open HTTP enrollment page"/);
  assert.match(source, /enrollment\.target = "_blank"/);
  assert.match(source, /window\.open\("about:blank", "tessera-enrollment"\)/);
  assert.match(source, /identityTitle\.textContent = state\.rootName/);
  assert.match(source, /profile\.href = "\/api\/host\/https\/ca\.mobileconfig"/);
});
