import fs from "node:fs/promises";
import { createHash } from "node:crypto";

import { build } from "esbuild";

import { fixGhosttyMouseCleanup } from "./ghostty-web-mouse-cleanup.mjs";
import { markGhosttyPaintRows } from "./ghostty-web-paint-rows.mjs";
import { guardGhosttyWebCodepoints } from "./ghostty-web-unicode-guard.mjs";
import { alignGhosttyWebCanvasSizing } from "./ghostty-web-canvas-sizing.mjs";
import { decodeGhosttyWebUnderlines } from "./ghostty-web-underlines.mjs";
const core = await fs.readFile("internal/terminalcore/ghostty-vt.wasm");
const coreID = createHash("sha256").update(core).digest("hex");

await build({
  entryPoints: ["web/terminal-opus-entry.js"], bundle: true, format: "esm",
  minify: true, outfile: "web/vendor/terminal-opus.js", legalComments: "eof",
});

const ghosttyWebUnicodeGuard = {
  name: "ghostty-web-unicode-guard",
  setup(buildContext) {
    buildContext.onLoad(
      { filter: /ghostty-web[\\/]dist[\\/]ghostty-web\.js$/ },
      async ({ path }) => {
        const source = fixGhosttyMouseCleanup(markGhosttyPaintRows(await fs.readFile(path, "utf8")));
        const pattern = /data:application\/wasm;base64,[A-Za-z0-9+/=]+/g;
        if ([...source.matchAll(pattern)].length !== 1) throw new Error("Pinned ghostty-web WASM bundle changed");
        return {
          contents: decodeGhosttyWebUnderlines(alignGhosttyWebCanvasSizing(guardGhosttyWebCodepoints(source.replace(pattern, `data:application/wasm;base64,${core.toString("base64")}`)))),
          loader: "js",
        };
      },
    );
  },
};

await build({
  entryPoints: ["web/terminal-entry.js"],
  bundle: true,
  format: "esm",
  minify: true,
  outfile: "web/vendor/terminal.js",
  plugins: [ghosttyWebUnicodeGuard],
  define: { __TESSERA_CORE_ID__: JSON.stringify(coreID) },
});

await build({
  entryPoints: ["web/vnc-entry.js"],
  bundle: true,
  format: "esm",
  minify: true,
  legalComments: "eof",
  outfile: "web/vendor/vnc.js",
});

for (const license of ["LICENSE.MPL-2.0", "LICENSE.BSD-2-Clause", "LICENSE.BSD-3-Clause", "LICENSE.OFL-1.1"]) {
  await fs.copyFile(`node_modules/@novnc/novnc/docs/${license}`, `web/vendor/noVNC-${license}.txt`);
}
