// Volunteer bench queue server. Node standard library only, no npm dependencies.
//
// The owner's Mac runs this server and ONLY distributes matches and collects results —
// it never plays a game itself (owner rule). Volunteers' browsers fetch one match at a
// time, play it with bench/browser/runner.js + vs-browser.js, and post the result back.
//
// State lives in JSON files under the data dir (env VOLUNTEER_DATA, default ./data next
// to this file) and is rewritten atomically (tmp + rename) after every change, so a
// restart resumes mid-job. No secrets, addresses or tokens are stored in this repo;
// all configuration is through environment variables (see README.md).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CFG = {
  port: Number(process.env.VOLUNTEER_PORT || 8787),
  dataDir: path.resolve(process.env.VOLUNTEER_DATA || path.join(HERE, "data")),
  // Fraction of matches that are independently played by a second device and compared.
  // Designated deterministically (every Nth match) so the rate is exact, not sampled.
  spotRate: Number(process.env.VOLUNTEER_SPOTCHECK ?? 0.1),
  leaseMs: Number(process.env.VOLUNTEER_LEASE_MS || 15 * 60 * 1000),
  deviceCap: Number(process.env.VOLUNTEER_DEVICE_CAP || 400), // accepted+held results per device per job
  seedCap: Number(process.env.VOLUNTEER_SEED_CAP || 400),
  maxVariants: 16, // per the request: 8-16 tree_a variants per job (+1 mirror, added here)
  maxGames: Number(process.env.VOLUNTEER_MAX_GAMES || 400 * 17 * 2),
};

// ---------- persistence ----------
fs.mkdirSync(CFG.dataDir, { recursive: true });
const STATE_FILE = path.join(CFG.dataDir, "state.json");
let state = { jobs: {} };
try { state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { /* fresh start */ }
function save() {
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, STATE_FILE);
}

// ---------- bundle files (candidate build + baseline + room) ----------
// bundleRef values are local paths or http(s) URLs. Texts are cached in memory only
// (never written into the state file); on restart they are re-read from bundleRef.
const bundleCache = new Map(); // jobId -> { files, bundle }
async function loadBundle(job) {
  if (bundleCache.has(job.id)) return bundleCache.get(job.id);
  const ref = job.bundleRef || {};
  const read = async (v, name) => {
    if (!v) throw new Error(`bundleRef.${name} is required`);
    if (/^https?:\/\//.test(v)) { const r = await fetch(v); if (!r.ok) throw new Error(`fetch ${name}: HTTP ${r.status}`); return r.text(); }
    return fs.readFileSync(path.resolve(v), "utf8");
  };
  const files = {
    "butter.js": await read(ref.butter, "butter"),
    "baseline.js": await read(ref.baseline, "baseline"),
    "room.json": await read(ref.room, "room"),
  };
  const out = { files, bundle: ref.bundle || "" };
  bundleCache.set(job.id, out);
  return out;
}

// ---------- job model ----------
function fail(status, msg) { const e = new Error(msg); e.status = status; return e; }

function createJob(input) {
  if (!input || typeof input !== "object") throw fail(400, "job must be a JSON object");
  const variants = input.variants;
  if (!Array.isArray(variants) || variants.length < 1 || variants.length > CFG.maxVariants)
    throw fail(400, `variants must be an array of 1..${CFG.maxVariants} tree_a objects`);
  for (const v of variants) if (!v || typeof v !== "object" || Array.isArray(v)) throw fail(400, "each variant must be a tree_a object");
  const seeds = Number(input.seeds);
  if (!Number.isInteger(seeds) || seeds < 1 || seeds > CFG.seedCap)
    throw fail(400, `seeds must be 1..${CFG.seedCap} (got ${input.seeds})`);
  const allVariants = [...variants, {}]; // mirror control is appended automatically, always last
  const total = seeds * allVariants.length * 2;
  if (total > CFG.maxGames)
    throw fail(400, `job too large: ${total} games exceeds cap ${CFG.maxGames} (seeds x variants incl. mirror x 2)`);
  const firstSeed = Number(input.firstSeed ?? 1);
  if (!Number.isInteger(firstSeed)) throw fail(400, "firstSeed must be an integer");
  const job = {
    id: input.id || crypto.randomUUID().slice(0, 8),
    commit: String(input.commit || ""),
    tree_b: input.tree_b || {},
    seeds, firstSeed,
    iters: Number(input.iters || 400), pps: Number(input.pps || 4), maxf: Number(input.maxf || 108000),
    bundleRef: input.bundleRef || {},
    status: "active", // active | complete | invalid
    invalidReason: null,
    mismatches: 0, flaggedDiscards: 0,
    createdAt: new Date().toISOString(),
    variants: allVariants.map((tree_a, i) => ({ index: i, tree_a, mirror: i === allVariants.length - 1 })),
    matches: [],
    devices: {}, // deviceId -> { submitted, accepted }
  };
  if (state.jobs[job.id]) throw fail(409, `job ${job.id} already exists`);
  const spotEvery = CFG.spotRate > 0 ? Math.max(1, Math.round(1 / CFG.spotRate)) : 0;
  let idx = 0;
  for (const v of job.variants) for (let s = 0; s < seeds; s++) for (const candIsA of [true, false]) {
    job.matches.push({
      id: `v${v.index}/s${firstSeed + s}/${candIsA ? "A" : "B"}`, index: idx,
      variant: v.index, mirror: v.mirror, seed: firstSeed + s, candIsA,
      spotcheck: spotEvery > 0 && idx % spotEvery === 0,
      status: "pending", // pending | held (1st spot-check result in) | complete
      leases: {}, submissions: [], attempts: 0,
    });
    idx++;
  }
  state.jobs[job.id] = job;
  save();
  return job;
}

// The deterministic projection used to compare two devices' results for the same match.
// Two honest runs of the same build/seed in the same browser engine agree on all of this.
function project(r) {
  const s = (x) => x && { pieces: x.pieces, app: x.app, apm: x.apm, topB2B: x.topB2B, breaks: (x.breaks || []).map((b) => [b.lvl, b.lines, b.h, b.hPre, b.pend]) };
  return JSON.stringify({ winner: r.winner, frames: r.frames, A: s(r.A), B: s(r.B) });
}

function deviceCount(job, deviceId) { return (job.devices[deviceId] || {}).submitted || 0; }

function requeue(job, m) { m.status = "pending"; m.submissions = []; m.leases = {}; m.attempts++; }

// Discard every not-yet-verified result a device contributed to this job (documented
// trust rule, see README): after a mismatch, that device's single-source results and
// held spot-check submissions in this job are thrown away and their matches re-queued.
function flagDevice(job, deviceId) {
  for (const m of job.matches) {
    if (m.status === "complete" && !m.verified && m.submissions.some((s) => s.deviceId === deviceId)) { requeue(job, m); job.flaggedDiscards++; }
    else if (m.status === "held" && m.submissions.some((s) => s.deviceId === deviceId)) { requeue(job, m); job.flaggedDiscards++; }
  }
}

function checkMirrorAndCompletion(job) {
  if (job.status !== "active") return;
  const mirror = job.matches.filter((m) => m.mirror);
  const bad = mirror.find((m) => m.status === "complete" && (m.raw.winner === "A" || m.raw.winner === "B"));
  if (bad) {
    job.status = "invalid";
    job.invalidReason = `mirror control failed: match ${bad.id} was decided (winner ${bad.raw.winner}); a no-weights mirror must be all draws, so this build does not play like the baseline`;
    return;
  }
  if (job.matches.every((m) => m.status === "complete")) job.status = "complete";
}

function statusOf(job) {
  const done = job.matches.filter((m) => m.status === "complete");
  const spot = job.matches.filter((m) => m.spotcheck);
  const spotDone = spot.filter((m) => m.status === "complete");
  const mirror = job.matches.filter((m) => m.mirror);
  const mirrorDone = mirror.filter((m) => m.status === "complete");
  return {
    id: job.id, commit: job.commit, status: job.status, invalidReason: job.invalidReason,
    totals: { matches: job.matches.length, completed: done.length, verified: done.filter((m) => m.verified).length },
    perVariant: job.variants.map((v) => ({
      index: v.index, tree_a: v.tree_a, mirror: v.mirror,
      total: job.matches.filter((m) => m.variant === v.index).length,
      completed: done.filter((m) => m.variant === v.index).length,
    })),
    spotcheck: {
      designated: spot.length, completed: spotDone.length,
      // share of completed matches that were independently double-checked
      rateSoFar: done.length ? +(spotDone.length / done.length).toFixed(3) : 0,
    },
    mismatches: job.mismatches, flaggedDiscards: job.flaggedDiscards,
    mirror: {
      total: mirror.length, completed: mirrorDone.length,
      decided: mirrorDone.filter((m) => m.raw.winner === "A" || m.raw.winner === "B").length,
      status: job.status === "invalid" ? "fail" : mirrorDone.length === mirror.length ? "pass" : "pending",
    },
    devices: job.devices,
  };
}

// ---------- match distribution ----------
async function nextMatch(job, deviceId) {
  if (job.status !== "active") throw fail(409, `job is ${job.status}`);
  if (deviceCount(job, deviceId) >= CFG.deviceCap) throw fail(429, `device cap reached for this job (${CFG.deviceCap})`);
  const now = Date.now();
  const m = job.matches.find((mm) =>
    mm.status !== "complete" &&
    !mm.submissions.some((s) => s.deviceId === deviceId) && // a spot-check must go to a DIFFERENT device
    !Object.entries(mm.leases).some(([d, exp]) => d !== deviceId && exp > now));
  if (!m) return null;
  m.leases[deviceId] = now + CFG.leaseMs;
  save();
  const { files, bundle } = await loadBundle(job);
  const v = job.variants[m.variant];
  const cand = JSON.stringify(v.tree_a), base = JSON.stringify(job.tree_b);
  return {
    jobId: job.id, matchId: m.id, variantIndex: m.variant, mirror: m.mirror,
    seed: m.seed, candIsA: m.candIsA, spotcheck: m.spotcheck,
    leaseExpiresAt: new Date(m.leases[deviceId]).toISOString(),
    // Exactly the shape bench/browser/runner.js consumes (see bench/browser/demo.html):
    task: {
      files, bundle,
      env: {
        BUTTER_JS_A: m.candIsA ? "/x/butter.js" : "/x/baseline.js",
        BUTTER_JS_B: m.candIsA ? "/x/baseline.js" : "/x/butter.js",
        ITERS: String(job.iters), PPS: String(job.pps), MAXF: String(job.maxf),
        TREE_A: m.candIsA ? cand : base, TREE_B: m.candIsA ? base : cand,
      },
      argv: ["node", "vs", "/x/room.json", "butter", "butter", "1", String(m.seed)],
    },
  };
}

function postResult(job, deviceId, matchId, body) {
  if (job.status === "invalid") throw fail(409, "job is invalid (mirror control failed)");
  const m = job.matches.find((mm) => mm.id === matchId);
  if (!m) throw fail(404, `unknown match ${matchId}`);
  if (m.status === "complete") throw fail(409, `match ${matchId} already complete`);
  if (m.submissions.some((s) => s.deviceId === deviceId)) throw fail(409, "this device already submitted for this match");
  if (deviceCount(job, deviceId) >= CFG.deviceCap) throw fail(429, `device cap reached for this job (${CFG.deviceCap})`);
  const line = body.result || body.line;
  if (!line || typeof line !== "object" || line.seed !== m.seed || !line.A || !line.B)
    throw fail(400, "result must be the JSON object vs.mjs prints (with matching seed, A and B)");
  // Raw per-game record in bench MATCH_RAW shape (breaks keep lvl/lines/h/hPre/pend).
  const raw = body.raw || { seed: m.seed, candIsA: m.candIsA, winner: line.winner, A: line.A, B: line.B };
  job.devices[deviceId] = job.devices[deviceId] || { submitted: 0, accepted: 0 };
  job.devices[deviceId].submitted++;
  delete m.leases[deviceId];
  m.submissions.push({ deviceId, raw, proj: project(line), at: new Date().toISOString() });

  if (!m.spotcheck) {
    m.status = "complete"; m.verified = false; m.raw = raw;
    job.devices[deviceId].accepted++;
    checkMirrorAndCompletion(job); save();
    return { accepted: true, verified: false };
  }
  if (m.submissions.length === 1) {
    m.status = "held"; save();
    return { accepted: false, held: true, reason: "spot-check match: waiting for a second device" };
  }
  // Second submission for a spot-check match: compare deterministically.
  const [s1, s2] = m.submissions;
  if (s1.proj === s2.proj) {
    m.status = "complete"; m.verified = true; m.raw = s1.raw;
    job.devices[s1.deviceId].accepted++; job.devices[s2.deviceId].accepted++;
    checkMirrorAndCompletion(job); save();
    return { accepted: true, verified: true };
  }
  job.mismatches++;
  const badDevices = [s1.deviceId, s2.deviceId];
  requeue(job, m);
  for (const d of badDevices) flagDevice(job, d); // discards their other unverified results in this job
  save();
  return { accepted: false, mismatch: true, reason: "spot-check mismatch: both results discarded, match re-queued, both devices' unverified results in this job discarded" };
}

// ---------- HTTP ----------
function send(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { "content-type": "application/json" }); res.end(b); }
async function bodyJson(req) { let s = ""; for await (const c of req) s += c; return s ? JSON.parse(s) : {}; }

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://x");
    const parts = u.pathname.split("/").filter(Boolean);
    if (req.method === "GET" && u.pathname === "/health") return send(res, 200, { ok: true, jobs: Object.keys(state.jobs).length });
    if (req.method === "POST" && u.pathname === "/api/jobs") {
      const job = createJob(await bodyJson(req));
      return send(res, 201, { id: job.id, status: job.status, matches: job.matches.length, variants: job.variants.length });
    }
    if (parts[0] === "api" && parts[1] === "jobs" && parts[2]) {
      const job = state.jobs[parts[2]];
      if (!job) throw fail(404, "unknown job");
      if (req.method === "GET" && parts[3] === "status") return send(res, 200, statusOf(job));
      if (req.method === "GET" && parts[3] === "results")
        return send(res, 200, job.matches.filter((m) => m.status === "complete").map((m) => ({ ...m.raw, verified: !!m.verified })));
      if (req.method === "GET" && parts[3] === "next") {
        const deviceId = u.searchParams.get("deviceId");
        if (!deviceId) throw fail(400, "deviceId query parameter is required");
        const out = await nextMatch(job, deviceId);
        return out ? send(res, 200, out) : send(res, 204, {});
      }
      if (req.method === "POST" && parts[3] === "results") {
        const b = await bodyJson(req);
        if (!b.deviceId || !b.matchId) throw fail(400, "deviceId and matchId are required");
        return send(res, 200, postResult(job, String(b.deviceId), String(b.matchId), b));
      }
    }
    if (req.method === "GET" && u.pathname === "/api/jobs") return send(res, 200, Object.values(state.jobs).map(statusOf));
    throw fail(404, "not found");
  } catch (e) {
    send(res, e.status || 500, { error: String(e.message || e) });
  }
});

// CLI: `node server.mjs --add-job job.json` loads a job file into the data dir and exits
// (the GitHub-Issue intake automation that calls this comes in a later PR).
if (process.argv[2] === "--add-job") {
  const job = createJob(JSON.parse(fs.readFileSync(process.argv[3], "utf8")));
  console.log(JSON.stringify({ id: job.id, matches: job.matches.length, variants: job.variants.length }));
} else {
  server.listen(CFG.port, () => console.log(`volunteer queue on :${CFG.port}, data ${CFG.dataDir}, spotcheck ${CFG.spotRate}, lease ${CFG.leaseMs}ms, device cap ${CFG.deviceCap}`));
}
