import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire("/home/user/butter-ai-lab/tools/butter/x.js");
const TP = require("../patch/ai-src/engine/ai-tree-planner.js");
const f = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), mix = Number(process.argv[3] || 1), extra = JSON.parse(process.argv[4] || "{}");
const w = {}; for (const k in f.fitted) w[k] = Math.round((f.vbeta[k] + mix * (f.fitted[k] - f.vbeta[k])) * 10) / 10;
// guards (as learn-core): ICLY plays fewer RENs than Butter (0.89 vs 2.6 REN 4+ per 100 pieces), so the REN value is not raised
w.comboW = Math.min(w.comboW, f.vbeta.comboW); w.tMiniSolo = Math.min(w.tMiniSolo, -60); w.spinKeep = Math.max(0, w.spinKeep); w.wastedT = Math.min(w.wastedT, f.vbeta.wastedT);
const o = { ...TP.optionsOf(w), gWellOpen: w.gWellOpen, gWellCov: w.gWellCov, ...extra };
console.log(JSON.stringify(o));
