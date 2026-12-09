// Package instance: adapts the search to the external-AI job contract.
// begin(input) -> job { step(ms), result(), stop(), done, spent }.
// The harness drives step(50) until it returns true; the search is internally
// time-boxed (config budgetMs), so the first step() does the work and every
// step() after that returns true immediately.
import { DEFAULT_CONFIG } from "./eval.js";
import { chooseMove } from "./search.js";
import { createTemplateLayer } from "./templates.js";
import { SHAPES, SPAWN_X } from "./pieces.js";

function makeConfig() {
  const cfg = { ...DEFAULT_CONFIG };
  try {
    const ovr = globalThis.__BUTTER_OVR;
    if (ovr && typeof ovr === "object") {
      for (const k of Object.keys(cfg)) {
        if (typeof ovr[k] === "number" && Number.isFinite(ovr[k])) cfg[k] = ovr[k];
      }
    }
  } catch { /* overrides are optional */ }
  return cfg;
}

function fallbackMove(input) {
  const current = String((input && input.current) || "t").toLowerCase();
  const shape = SHAPES[current] || SHAPES.t;
  const sx = SPAWN_X[current] ?? 3;
  return { piece: current, usedHold: false, cells: shape[0].map(([dx, dy]) => [sx + dx, dy + 2]), spin: 0 };
}

export async function create() {
  const cfg = makeConfig();
  const layer = createTemplateLayer();
  return {
    begin(input) {
      let result = null;
      let spentMs = 0;
      const job = {
        step() {
          if (result) return true;
          const t0 = performance.now();
          try {
            result = chooseMove(input, cfg, layer);
          } catch {
            result = fallbackMove(input);
          }
          spentMs = performance.now() - t0;
          return true;
        },
        result() {
          if (!result) job.step();
          return result;
        },
        stop() {},
        get done() { return result !== null; },
        get spent() { return spentMs; },
      };
      return job;
    },
  };
}
