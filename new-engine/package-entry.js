// New engine — external-AI package entry.
// Registers under the id "va-tree-v3": the bench harness instantiates
// defs[BUTTER_ID || "va-tree-v3"], and the bench workflow never sets
// BUTTER_ID, so this id is what makes the package a true drop-in candidate
// for `CAND=new-engine/dist/new-engine.js node bench/match.mjs`.
import { create } from "./src/index.js";

LocalExternalAI.register({
  id: "va-tree-v3",
  label: "New Engine (from scratch, 2026-12-09)",
  create,
});
