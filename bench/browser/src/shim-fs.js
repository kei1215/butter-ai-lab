// Browser stand-in for node:fs (volunteer runner, 2026-12-07): files come from globalThis.__VOLFILES, keyed by base name.
const get = (p) => { const k = String(p).split("/").pop(), f = globalThis.__VOLFILES && globalThis.__VOLFILES[k]; if (f == null) throw Error("no file " + k); return f; };
const fs = {
  readFileSync(p, enc) { const f = get(p); if (enc) return typeof f === "string" ? f : new TextDecoder().decode(f); return typeof f === "string" ? new TextEncoder().encode(f) : f; },
  appendFileSync(p, d) { console.log("#APPEND " + String(d).trimEnd()); }, writeFileSync() {}, existsSync: (p) => { try { get(p); return true; } catch { return false; } },
};
export default fs; export const readFileSync = fs.readFileSync, appendFileSync = fs.appendFileSync, writeFileSync = fs.writeFileSync, existsSync = fs.existsSync;
