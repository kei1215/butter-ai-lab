// 2026-12-12 (user: Butter の .ttrm を作る — 書いたリプレイが同じ試合として再生されるかの確認)
// Replays a .ttrm made by bench/ttrm.mjs with the same rules engine as bench/vs.mjs, using only what is in the
// file (options, key events, garbage events), and checks each player places the same number of pieces and
// clears the same lines as the file says, and that the loser tops out and the winner does not.
// This checks the file against the bench's engine, not against TETR.IO's own client.
// Usage: node bench/ttrm-check.mjs <file.ttrm>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const file = path.resolve(process.argv[2] || "");
const json = JSON.parse(fs.readFileSync(file, "utf8"));
// vs.mjs as a library: no bots ("none" sides), main switched off (VS_LIB), engine helpers exported
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "butter-ttrm-check-"));
fs.writeFileSync(path.join(tmp, "vs-lib.mjs"), fs.readFileSync(path.join(HERE, "vs.mjs"), "utf8") + "\nexport { createEngine as __createEngine, resolveOptions as __resolveOptions };\n");
process.env.VS_LIB = "1";
process.argv = [process.argv[0], path.join(tmp, "vs-lib.mjs"), file, "none", "none", "1", "1"];
const lib = await import(pathToFileURL(path.join(tmp, "vs-lib.mjs")).href);
fs.rmSync(tmp, { recursive: true, force: true });

let ok = true;
for (const [ri, round] of json.replay.rounds.entries()) for (const p of round) {
  const rep = p.replay, e = lib.__createEngine(lib.__resolveOptions(rep), new Date(json.ts));
  const by = new Map();
  for (const ev of rep.events) {
    if (ev.type === "keydown" || ev.type === "keyup" || ev.type === "ige" && /^interaction/.test(ev.data.type)) {
      if (!by.has(ev.frame)) by.set(ev.frame, []);
      by.get(ev.frame).push(ev);
    }
  }
  let pieces = 0, lines = 0, topout = false, topAt = null;
  e.events.on("falling.lock", (r) => { pieces++; lines += r.lines || 0; if (r.topout && !topout) { topout = true; topAt = e.frame; } });
  for (let f = 0; f <= rep.frames && !topout; f++) { e.tick(by.get(f) || []); if (e.toppedOut && !topout) { topout = true; topAt = f; } }
  const want = rep.results.stats, lost = rep.results.gameoverreason === "topout";
  const good = pieces === want.piecesplaced && lines === want.lines && topout === lost;
  ok &&= good;
  console.log(`round ${ri + 1} ${p.username}: pieces ${pieces}/${want.piecesplaced}, lines ${lines}/${want.lines}, ` +
    `topout ${topout ? "yes @" + topAt : "no"} (file: ${rep.results.gameoverreason}, ${rep.frames} frames) ${good ? "OK" : "MISMATCH"}`);
}
console.log(ok ? "ALL OK" : "MISMATCH");
process.exit(ok ? 0 : 1);
