// Browser stand-in for node:vm (volunteer runner): a context is a plain object used as the scope (with), with its own Math and
// Date so the harness can fix Math.random / Date.now per Butter like it does in Node. Names a Node vm context does not have
// (process, window, self, fetch ...) are shadowed so the packages take the same paths as in Node.
const HIDE = ["process", "require", "module", "exports", "window", "self", "document", "navigator", "location", "localStorage", "sessionStorage", "fetch", "importScripts", "postMessage", "Worker", "onmessage", "caches", "indexedDB", "__VOLFILES"];
function createContext(ctx) {
  if (!Object.prototype.hasOwnProperty.call(ctx, "Math")) ctx.Math = Object.create(Math);
  if (!Object.prototype.hasOwnProperty.call(ctx, "Date")) ctx.Date = class extends Date {};
  // 2026-12-08: Butter's safety cuts (openMs, hard end) read performance.now(). A Mac runs a tuner game far under them, a phone
  // can be several times slower and would cut the search, giving a different game. A slowed clock (1/20 speed) keeps every
  // device on the Mac's path; ITERS still bounds the search.
 
  if (ctx.performance && !Object.prototype.hasOwnProperty.call(ctx, "URL")) { const real = ctx.performance, t0 = real.now(); ctx.performance = { now: () => t0 + (real.now() - t0) / 20, timeOrigin: real.timeOrigin }; }
  // 2026-12-08 (user: 同じ性能のPCなのに進行度が遅い): inside with(ctx) a call like atob(x) runs with this = ctx, and the
  // browser's own functions (atob, setTimeout ...) throw "Illegal invocation" then. Butter's WASM loader died on that and fell back
  // to the ~4x slower JS search (same moves, just slow). Bind the global functions to the real global like Node does not need.
  for (const k of Object.keys(ctx)) { const v = ctx[k]; if (typeof v === "function" && v === globalThis[k] && !/^[A-Z]/.test(k)) ctx[k] = v.bind(globalThis); }
  for (const k of HIDE) if (!Object.prototype.hasOwnProperty.call(ctx, k)) ctx[k] = undefined;
  return ctx;
}
function runInContext(code, ctx) { return new Function("__vmctx", "with (__vmctx) {\n" + code + "\n}")(ctx); }
export default { createContext, runInContext }; export { createContext, runInContext };
