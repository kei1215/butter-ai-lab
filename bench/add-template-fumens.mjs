// add-template-fumens.mjs — (re)generate the per-template `fumen` /
// `mirrorFumen` fields of tools/butter/wiki-templates.json from the checked
// book coordinates (bench/template-fumen.mjs for the conventions, including
// derivation parent prefixes).
//
// Every generated fumen is round-trip verified (check 9) before anything is
// written; if any entry cannot be encoded exactly it is listed and the file
// is left untouched. `source.fumen` is never modified. Idempotent: fields
// are deleted and re-added at the end of each entry, in the file's existing
// JSON formatting (JSON.stringify(entries, null, 1)).
//
// Usage: node bench/add-template-fumens.mjs [path-to-wiki-templates.json]
import { readFileSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateFumen, verifyGenerated, derivationParents, derivationChain } from "./template-fumen.mjs";

const fumenMod = await import("tetris-fumen");
const file = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tools", "butter", "wiki-templates.json");
const entries = JSON.parse(readFileSync(file, "utf8"));
const sizeBefore = statSync(file).size;

const exceptions = [];
let pages = 0, lenSum = 0, lenMax = 0;
// parent pointers identify the parent entry by its generated fumen
// (bench/add-derived-parents.mjs); regeneration can change that fumen
// (e.g. a typed startFrom base redraws a prefix segment), so resolve each
// pointer to an entry index now and rewrite it after regeneration.
const parentRefs = entries.map((e, idx) => {
  if (!e.parent) return null;
  const hits = entries.map((p, j) => [p, j]).filter(([p, j]) => j !== idx && p.fumen === e.parent.fumen);
  if (hits.length !== 1) exceptions.push(`${e.name}: parent fumen resolves to ${hits.length} entries before regeneration`);
  return hits.length === 1 ? hits[0][1] : null;
});
entries.forEach((e, idx) => {
  delete e.fumen; delete e.mirrorFumen;
  for (const mirror of [false, true]) {
    try {
      const code = generateFumen(entries, idx, fumenMod, mirror);
      const fails = verifyGenerated(entries, idx, code, fumenMod, mirror);
      if (fails.length) { exceptions.push(`${e.name}${mirror ? " [mirror]" : ""}: ${fails.join("; ")}`); continue; }
      e[mirror ? "mirrorFumen" : "fumen"] = code;
      pages += fumenMod.decoder.decode(code.replace(/\?/g, "")).length;
      lenSum += code.length; lenMax = Math.max(lenMax, code.length);
    } catch (err) {
      exceptions.push(`${e.name}${mirror ? " [mirror]" : ""}: ${String(err).slice(0, 120)}`);
    }
  }
});
entries.forEach((e, idx) => {
  if (parentRefs[idx] !== null) e.parent.fumen = entries[parentRefs[idx]].fumen;
});
if (exceptions.length) {
  console.error(`${exceptions.length} exception(s); file NOT written:`);
  for (const x of exceptions) console.error("  " + x);
  process.exit(1);
}
writeFileSync(file, JSON.stringify(entries, null, 1) + "\n");
const sizeAfter = statSync(file).size;

const parents = derivationParents(entries);
const byStatus = {};
parents.forEach((p) => { byStatus[p.status] = (byStatus[p.status] || 0) + 1; });
const withPrefix = parents.filter((p) => p.status === "parent").length;
const cycles = entries.filter((_, i) => derivationChain(entries, i).cycle).length;
console.log(`${entries.length} entries: fumen + mirrorFumen generated and round-trip verified (${pages} pages total)`);
console.log(`fumen length: avg ${(lenSum / (entries.length * 2)).toFixed(1)} chars, max ${lenMax}`);
console.log(`file size: ${sizeBefore} -> ${sizeAfter} bytes (+${sizeAfter - sizeBefore})`);
console.log(`derivations: ${withPrefix} entries carry a parent prefix; statuses ${JSON.stringify(byStatus)}; cycle-truncated chains ${cycles}`);
entries.forEach((e, i) => {
  if (parents[i].status === "parent-not-in-file") console.log(`  parent-not-in-file: ${e.name} -> ${parents[i].parentName}`);
});
