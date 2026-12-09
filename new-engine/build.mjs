// Build the new engine into a single browser JS file:
//   node new-engine/build.mjs   ->   new-engine/dist/new-engine.js
// Uses the repo root's esbuild (devDependency), same bundling flags as
// build.sh uses for Butter.
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [path.join(HERE, "package-entry.js")],
  bundle: true,
  format: "iife",
  platform: "browser",
  outfile: path.join(HERE, "dist", "new-engine.js"),
  logLevel: "warning",
});
console.log("built new-engine/dist/new-engine.js");
