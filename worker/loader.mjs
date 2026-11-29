// Lets the worker run the app's TypeScript (src/lib) directly with Node, the way Next's bundler
// would resolve it: "./money" -> ./money.ts, "./db" -> ./db/index.ts, "@/lib/x" -> src/lib/x,
// "next/server" -> next/server.js.
//
// Two things Node can't do on its own:
// - `import "server-only"` throws outside a bundler, so it resolves to an empty module here. (Not
//   --conditions=react-server: that also swaps react-dom/server for a stub, and the emails need it.)
// - .tsx files (the emails in src/lib/emails) are compiled with sucrase. Node strips types from
//   .ts files itself but has no JSX support.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { transform } from "sucrase";

const SRC = pathToFileURL(new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")).href;
const EMPTY = "data:text/javascript,export{}";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: EMPTY, shortCircuit: true };
    const spec = specifier.startsWith("@/") ? SRC + specifier.slice(2) : specifier;
    if (/^(\.\.?\/|file:)/.test(spec) && !/\.[a-z]+$/.test(spec)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        try {
          return nextResolve(spec + ext, context);
        } catch {
          // try the next one
        }
      }
    }
    try {
      return nextResolve(spec, context);
    } catch (e) {
      // Packages without an exports map, e.g. "next/server" -> next/server.js
      if (/^[@a-z]/.test(spec) && spec.includes("/") && !/\.[a-z]+$/.test(spec)) return nextResolve(spec + ".js", context);
      throw e;
    }
  },
  load(url, context, nextLoad) {
    if (!url.startsWith("file:") || !url.endsWith(".tsx")) return nextLoad(url, context);
    const filePath = fileURLToPath(url);
    const { code } = transform(readFileSync(filePath, "utf8"), {
      transforms: ["typescript", "jsx"],
      jsxRuntime: "automatic",
      production: true,
      filePath,
    });
    return { format: "module", source: code, shortCircuit: true };
  },
});
