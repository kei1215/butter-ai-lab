// Volunteer bench queue server. Node standard library only, no npm dependencies.
//
// The owner's Mac runs this server and ONLY distributes matches and collects results —
// it never plays a game itself (owner rule). Volunteers' browsers fetch one match at a
// time, play it with bench/browser/runner.js + vs-browser.js, and post the result back.
//
// Security model (this server sits behind a PUBLIC page on the owner's Mac):
//  - Two listeners. The PUBLIC port (the one the tunnel connects to) serves only:
//    device issuance, next-match, result posts, counts-only status, file downloads
//    and the browser bundle. Job creation and detailed status DO NOT EXIST on the
//    public port — they live on a separate ADMIN port bound to 127.0.0.1 only and
//    never tunnelled (the --add-job CLI is the other path). Behind a tunnel every
//    connection appears to come from loopback, so no "source is loopback => admin"
//    judgment is used anywhere.
//  - The client IP used for rate limits and the different-IP spot-check rule comes
//    from the socket, or — with VOLUNTEER_PROXY=cloudflare — from CF-Connecting-IP,
//    which Cloudflare always overwrites, so clients cannot name their own IP.
//  - A job may name ONLY its candidate butter.js, as a plain file name inside the single
//    directory given by VOLUNTEER_FILES. No absolute paths, no "..", no URLs are read.
//    baseline.js and room.json are the fixed repo-main versions from the same directory,
//    and vs-browser.js / runner.js are served by this server from the repo — a job can
//    never substitute code that runs in volunteers' browsers.
//  - Device IDs are issued by the server (POST /api/device); self-invented IDs are
//    rejected. Per-IP rate limits apply to device issuance and result posts.
//  - Spot-checks are chosen by a server-side random draw keyed by a per-job secret, and
//    are NEVER revealed in the next-match response. The second device for a spot-check
//    must come from a different IP than the first.
//
// Persistence: results are appended to results.jsonl as they arrive; state.json holds
// only job/match metadata (leases, submission projections, raw-line references) and is
// rewritten atomically at most ~once per second (coalesced), plus a flush on shutdown.
// A restart resumes mid-job. No secrets, addresses or tokens are stored in this repo;
// all configuration is through environment variables (see README.md).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BENCH_BROWSER_DIR = path.resolve(HERE, "../../bench/browser");
const CFG = {
  port: Number(process.env.VOLUNTEER_PORT || 8787),
  // Admin port: job creation + detailed status. Bound to 127.0.0.1 ONLY and never
  // tunnelled. Default: public port + 1.
  adminPort: Number(process.env.VOLUNTEER_ADMIN_PORT || Number(process.env.VOLUNTEER_PORT || 8787) + 1),
  dataDir: path.resolve(process.env.VOLUNTEER_DATA || path.join(HERE, "data")),
  // The ONLY directory job-referenced files are read from (candidate butter.js by plain
  // file name; baseline.js and room.json under those fixed names).
  filesDir: path.resolve(process.env.VOLUNTEER_FILES || path.join(HERE, "files")),
  // Fraction of matches that are independently played by a second device and compared.
  // Chosen per match by HMAC(per-job secret, matchId), so clients cannot predict it.
  spotRate: Number(process.env.VOLUNTEER_SPOTCHECK ?? 0.1),
  leaseMs: Number(process.env.VOLUNTEER_LEASE_MS || 15 * 60 * 1000),
  deviceCap: Number(process.env.VOLUNTEER_DEVICE_CAP || 400), // accepted+held results per device per job
  seedCap: Number(process.env.VOLUNTEER_SEED_CAP || 400),
  maxVariants: 16, // per the request: 8-16 tree_a variants per job (+1 mirror, added here)
  maxGames: Number(process.env.VOLUNTEER_MAX_GAMES || 400 * 17 * 2),
  maxBody: Number(process.env.VOLUNTEER_MAX_BODY || 1024 * 1024), // request body cap -> 413
  ipDevicePerHour: Number(process.env.VOLUNTEER_IP_DEVICE_PER_HOUR || 10),
  ipResultsPerHour: Number(process.env.VOLUNTEER_IP_RESULTS_PER_HOUR || 2000),
  bundleUrl: process.env.VOLUNTEER_BUNDLE_URL || "/bench/vs-browser.js", // server-fixed; jobs cannot change it
  // How the real client IP is determined (used for per-IP rate limits and the
  // different-IP spot-check rule). Behind cloudflared every socket is loopback, and
  // the FIRST X-Forwarded-For entry is client-controlled (Cloudflare appends the
  // real IP, it never strips a client-supplied one), so the old first-entry logic
  // is gone. Modes: "cloudflare" trusts CF-Connecting-IP, which Cloudflare always
  // overwrites; "xff" trusts the LAST X-Forwarded-For entry (the one the trusted
  // proxy appended). Unset: the socket address; forwarding headers are ignored.
  proxy: process.env.VOLUNTEER_PROXY || "",
};

// ---------- persistence: small state.json (coalesced writes) + results.jsonl (append) ----------
fs.mkdirSync(CFG.dataDir, { recursive: true });
const STATE_FILE = path.join(CFG.dataDir, "state.json");
const RESULTS_FILE = path.join(CFG.dataDir, "results.jsonl");
let state = { jobs: {}, devices: {} };
try { state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { /* fresh start */ }
state.jobs = state.jobs || {};
state.devices = state.devices || {}; // deviceId -> { issuedAt, ip } (server-issued IDs only)

// Raw result records, one JSON line each; in-memory array index == line number.
// Match/submission records in state.json reference raws by line number only.
const resultLines = [];
try {
  for (const line of fs.readFileSync(RESULTS_FILE, "utf8").split("\n")) {
    if (line.trim()) { try { resultLines.push(JSON.parse(line).raw); } catch { resultLines.push(null); } }
  }
} catch { /* no results yet */ }
function appendRaw(raw) {
  fs.appendFileSync(RESULTS_FILE, JSON.stringify({ raw }) + "\n");
  resultLines.push(raw);
  return resultLines.length - 1;
}

let saveDirty = false, saveTimer = null;
function flushSave() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!saveDirty) return;
  saveDirty = false;
  const tmp = STATE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, STATE_FILE);
}
function save() {
  saveDirty = true;
  if (!saveTimer) { saveTimer = setTimeout(flushSave, 1000); saveTimer.unref?.(); }
}
process.on("SIGTERM", () => { flushSave(); process.exit(0); });
process.on("SIGINT", () => { flushSave(); process.exit(0); });

// ---------- files: one fixed directory, content-addressed serving ----------
// Registry maps sha256 -> text, in memory only. Only files a job actually references
// (its candidate + the fixed baseline.js / room.json) are registered. On restart the
// files are re-read and re-registered; if a file's content changed, its hash changes,
// so a job pinned to the old hash simply finds nothing (404) instead of wrong content.
const fileTexts = new Map();
function registerText(text) {
  const h = crypto.createHash("sha256").update(text, "utf8").digest("hex");
  if (!fileTexts.has(h)) fileTexts.set(h, text);
  return h;
}
// Read a file by PLAIN NAME from VOLUNTEER_FILES only. Absolute paths, separators and
// ".." are rejected before touching the filesystem; the resolved path is also verified
// to stay inside the directory — AFTER resolving symlinks (fs.realpathSync), so a
// symlink inside VOLUNTEER_FILES cannot point outside it either.
let FILES_ROOT_REAL = CFG.filesDir;
try { FILES_ROOT_REAL = fs.realpathSync(CFG.filesDir); } catch { /* dir may not exist yet */ }
function readFilesDir(name, what) {
  if (typeof name !== "string" || !name || name !== path.basename(name) || name.includes("..") || path.isAbsolute(name))
    throw fail(400, `${what} must be a plain file name inside VOLUNTEER_FILES (got ${JSON.stringify(name)})`);
  const p = path.resolve(CFG.filesDir, name);
  if (!p.startsWith(CFG.filesDir + path.sep)) throw fail(400, `${what} escapes VOLUNTEER_FILES`);
  let real;
  try { real = fs.realpathSync(p); } catch { throw fail(400, `${what} not found in VOLUNTEER_FILES: ${name}`); }
  if (!real.startsWith(FILES_ROOT_REAL + path.sep)) throw fail(400, `${what} escapes VOLUNTEER_FILES (symlink)`);
  let text;
  try { text = fs.readFileSync(real, "utf8"); } catch { throw fail(400, `${what} not found in VOLUNTEER_FILES: ${name}`); }
  return text;
}
function registerJobFiles(job) {
  // Returns (and stores on the job) the sha256 of each file the job's matches need.
  const hashes = {
    "butter.js": registerText(readFilesDir(job.candidateFile, "bundleRef.butter")),
    "baseline.js": registerText(readFilesDir("baseline.js", "baseline.js")),
    "room.json": registerText(readFilesDir("room.json", "room.json")),
  };
  job.fileHashes = hashes;
  return hashes;
}
for (const job of Object.values(state.jobs)) { try { registerJobFiles(job); } catch { /* file gone/changed: its hashes stay unregistered */ } }

// ---------- helpers ----------
function fail(status, msg) { const e = new Error(msg); e.status = status; return e; }
function clientIp(req) {
  if (CFG.proxy === "cloudflare") {
    // Cloudflare always overwrites CF-Connecting-IP; a client cannot name its own.
    const cf = req.headers["cf-connecting-ip"];
    if (cf) return String(cf).trim();
  } else if (CFG.proxy === "xff") {
    // Generic trusted proxy: the LAST entry is the one that proxy appended. The
    // first entry is whatever the client claimed and is never used.
    const xff = req.headers["x-forwarded-for"];
    if (xff) {
      const parts = String(xff).split(",").map((s) => s.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
  }
  let ip = req.socket.remoteAddress || "";
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  return ip;
}

// Per-IP sliding-window rate limits (in memory; a restart resets them, which is fine —
// they exist to slow abuse, not as a ledger).
const ipHits = new Map();
function rateLimit(key, limit) {
  const now = Date.now(), hour = 3600 * 1000;
  const arr = (ipHits.get(key) || []).filter((t) => now - t < hour);
  if (arr.length >= limit) { ipHits.set(key, arr); return false; }
  arr.push(now); ipHits.set(key, arr); return true;
}

// ---------- job model ----------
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
  // The ONLY thing a job may choose about code: the candidate butter.js file name.
  // baseline.js / room.json are fixed, and the browser bundle is the server's own.
  const ref = input.bundleRef || {};
  for (const k of Object.keys(ref)) if (k !== "butter")
    throw fail(400, `bundleRef.${k} is not allowed: only bundleRef.butter (a file name in VOLUNTEER_FILES) may be set; baseline.js, room.json and vs-browser.js are fixed by the server`);
  if (!ref.butter) throw fail(400, "bundleRef.butter is required (plain file name of the candidate build inside VOLUNTEER_FILES)");
  const job = {
    id: input.id || crypto.randomUUID().slice(0, 8),
    commit: String(input.commit || ""),
    tree_b: input.tree_b || {},
    seeds, firstSeed,
    iters: Number(input.iters || 400), pps: Number(input.pps || 4), maxf: Number(input.maxf || 108000),
    candidateFile: ref.butter,
    secret: crypto.randomBytes(32).toString("hex"), // spot-check draw key; server-side only
    status: "active", // active | complete | invalid
    invalidReason: null,
    mismatches: 0, flaggedDiscards: 0,
    createdAt: new Date().toISOString(),
    variants: allVariants.map((tree_a, i) => ({ index: i, tree_a, mirror: i === allVariants.length - 1 })),
    matches: [],
    devices: {}, // deviceId -> { submitted, accepted } (per-job counts)
  };
  if (state.jobs[job.id]) throw fail(409, `job ${job.id} already exists`);
  registerJobFiles(job); // validates the candidate + fixed files exist; throws 400 otherwise
  let idx = 0;
  for (const v of job.variants) for (let s = 0; s < seeds; s++) for (const candIsA of [true, false]) {
    job.matches.push({
      id: `v${v.index}/s${firstSeed + s}/${candIsA ? "A" : "B"}`, index: idx,
      variant: v.index, mirror: v.mirror, seed: firstSeed + s, candIsA,
      status: "pending", // pending | held (1st spot-check result in) | complete
      leases: {}, submissions: [], attempts: 0, verified: false, winner: null, rawLine: -1,
    });
    idx++;
  }
  state.jobs[job.id] = job;
  save();
  return job;
}

// Spot-check designation: HMAC(per-job secret, matchId) — unpredictable to clients,
// never exposed in any response. Rate is the configured fraction in expectation.
function isSpot(job, m) {
  if (CFG.spotRate <= 0) return false;
  if (CFG.spotRate >= 1) return true;
  const h = crypto.createHmac("sha256", job.secret).update(m.id).digest();
  return h.readUInt32BE(0) % 10000 < Math.round(CFG.spotRate * 10000);
}

// The deterministic projection used to compare two devices' results for the same match.
// Two honest runs of the same build/seed in the same browser engine agree on all of this.
function project(r) {
  const s = (x) => x && { pieces: x.pieces, app: x.app, apm: x.apm, topB2B: x.topB2B, breaks: (x.breaks || []).map((b) => [b.lvl, b.lines, b.h, b.hPre, b.pend]) };
  return JSON.stringify({ winner: r.winner, frames: r.frames, A: s(r.A), B: s(r.B) });
}

function deviceCount(job, deviceId) { return (job.devices[deviceId] || {}).submitted || 0; }

function requeue(job, m) { m.status = "pending"; m.submissions = []; m.leases = {}; m.attempts++; m.verified = false; m.winner = null; m.rawLine = -1; }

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
  const bad = job.matches.find((m) => m.mirror && m.status === "complete" && (m.winner === "A" || m.winner === "B"));
  if (bad) {
    job.status = "invalid";
    job.invalidReason = `mirror control failed: match ${bad.id} was decided (winner ${bad.winner}); a no-weights mirror must be all draws, so this build does not play like the baseline`;
    return;
  }
  if (job.matches.every((m) => m.status === "complete")) job.status = "complete";
}

function statusOf(job, detailed) {
  const done = job.matches.filter((m) => m.status === "complete");
  const spot = job.matches.filter((m) => isSpot(job, m));
  const spotDone = spot.filter((m) => m.status === "complete");
  const mirror = job.matches.filter((m) => m.mirror);
  const mirrorDone = mirror.filter((m) => m.status === "complete");
  const devList = Object.values(job.devices);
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
      decided: mirrorDone.filter((m) => m.winner === "A" || m.winner === "B").length,
      status: job.status === "invalid" ? "fail" : mirrorDone.length === mirror.length ? "pass" : "pending",
    },
    // Public status shows counts only; per-device detail is served only on the
    // admin port (or read from the state file by local tooling).
    devices: detailed ? job.devices : {
      count: devList.length,
      submitted: devList.reduce((a, d) => a + d.submitted, 0),
      accepted: devList.reduce((a, d) => a + d.accepted, 0),
    },
  };
}

// ---------- match distribution ----------
function nextMatch(job, deviceId, ip) {
  if (job.status !== "active") throw fail(409, `job is ${job.status}`);
  if (deviceCount(job, deviceId) >= CFG.deviceCap) throw fail(429, `device cap reached for this job (${CFG.deviceCap})`);
  const now = Date.now();
  const m = job.matches.find((mm) =>
    mm.status !== "complete" &&
    !mm.submissions.some((s) => s.deviceId === deviceId) && // a spot-check must go to a DIFFERENT device
    !(mm.status === "held" && mm.submissions[0] && mm.submissions[0].ip === ip) && // ... from a DIFFERENT IP
    !Object.entries(mm.leases).some(([d, exp]) => d !== deviceId && exp > now));
  if (!m) return null;
  m.leases[deviceId] = now + CFG.leaseMs;
  save();
  const v = job.variants[m.variant];
  const cand = JSON.stringify(v.tree_a), base = JSON.stringify(job.tree_b);
  const hashes = job.fileHashes;
  return {
    jobId: job.id, matchId: m.id, variantIndex: m.variant, mirror: m.mirror,
    seed: m.seed, candIsA: m.candIsA,
    leaseExpiresAt: new Date(m.leases[deviceId]).toISOString(),
    // The shape bench/browser/runner.js consumes (see bench/browser/demo.html), except
    // that files travel by content hash: the page fetches each file ONCE from
    // /api/files/<sha256> (immutable caching) and posts the texts to the worker.
    // NOTE: no spot-check flag is ever included — clients cannot tell which matches
    // will be double-checked.
    task: {
      files: hashes, // { "butter.js": sha256, "baseline.js": sha256, "room.json": sha256 }
      fileUrls: Object.fromEntries(Object.entries(hashes).map(([n, h]) => [n, `/api/files/${h}`])),
      bundle: CFG.bundleUrl, // the server's own vs-browser.js; never job-controlled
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

function postResult(job, deviceId, ip, matchId, body) {
  if (job.status === "invalid") throw fail(409, "job is invalid (mirror control failed)");
  const m = job.matches.find((mm) => mm.id === matchId);
  if (!m) throw fail(404, `unknown match ${matchId}`);
  if (m.status === "complete") throw fail(409, `match ${matchId} already complete`);
  if (m.submissions.some((s) => s.deviceId === deviceId)) throw fail(409, "this device already submitted for this match");
  if (m.submissions.length && m.submissions[0].ip === ip)
    throw fail(403, "spot-check second result must come from a different IP than the first");
  if (deviceCount(job, deviceId) >= CFG.deviceCap) throw fail(429, `device cap reached for this job (${CFG.deviceCap})`);
  const line = body.result || body.line;
  if (!line || typeof line !== "object" || line.seed !== m.seed || !line.A || !line.B)
    throw fail(400, "result must be the JSON object vs.mjs prints (with matching seed, A and B)");
  // Raw per-game record in bench MATCH_RAW shape (breaks keep lvl/lines/h/hPre/pend).
  const raw = body.raw || { seed: m.seed, candIsA: m.candIsA, winner: line.winner, A: line.A, B: line.B };
  job.devices[deviceId] = job.devices[deviceId] || { submitted: 0, accepted: 0 };
  job.devices[deviceId].submitted++;
  delete m.leases[deviceId];
  m.submissions.push({ deviceId, ip, rawLine: appendRaw(raw), proj: project(line), at: new Date().toISOString() });

  if (!isSpot(job, m)) {
    m.status = "complete"; m.verified = false; m.winner = raw.winner; m.rawLine = m.submissions[0].rawLine;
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
    m.status = "complete"; m.verified = true; m.winner = resultLines[s1.rawLine].winner; m.rawLine = s1.rawLine;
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

function issueDevice(ip) {
  if (!rateLimit(`dev:${ip}`, CFG.ipDevicePerHour)) throw fail(429, `too many device IDs issued from this IP (limit ${CFG.ipDevicePerHour}/hour)`);
  const id = crypto.randomBytes(16).toString("hex");
  state.devices[id] = { issuedAt: new Date().toISOString(), ip };
  save();
  return id;
}
function requireDevice(deviceId) {
  if (!deviceId || !state.devices[deviceId]) throw fail(403, "unknown deviceId: device IDs are issued by the server via POST /api/device");
  return deviceId;
}

// ---------- HTTP ----------
function send(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { "content-type": "application/json" }); res.end(b); }
function bodyJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0, tooBig = false; const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > CFG.maxBody) { tooBig = true; chunks.length = 0; return; } // keep draining, discard
      if (!tooBig) chunks.push(c);
    });
    req.on("end", () => {
      if (tooBig) return reject(fail(413, `request body too large (limit ${CFG.maxBody} bytes)`));
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { reject(fail(400, "body must be JSON")); }
    });
    req.on("error", reject);
  });
}

// One handler factory, two listeners. `admin === true` serves ONLY job creation and
// detailed status; `admin === false` (the public, tunnelled port) serves everything
// else and has no admin routes at all — so no source-IP judgment is ever involved.
const handle = (admin) => async (req, res) => {
  try {
    const u = new URL(req.url, "http://x");
    const parts = u.pathname.split("/").filter(Boolean);
    const ip = clientIp(req);
    if (req.method === "GET" && u.pathname === "/health") return send(res, 200, { ok: true, jobs: Object.keys(state.jobs).length });
    if (admin) {
      if (req.method === "POST" && u.pathname === "/api/jobs") {
        const job = createJob(await bodyJson(req));
        return send(res, 201, { id: job.id, status: job.status, matches: job.matches.length, variants: job.variants.length });
      }
      if (req.method === "GET" && u.pathname === "/api/jobs")
        return send(res, 200, Object.values(state.jobs).map((j) => statusOf(j, true)));
      if (req.method === "GET" && parts[0] === "api" && parts[1] === "jobs" && parts[2] && parts[3] === "status") {
        const job = state.jobs[parts[2]];
        if (!job) throw fail(404, "unknown job");
        return send(res, 200, statusOf(job, true));
      }
      throw fail(404, "not found");
    }
    // The server's own browser bundle files (fixed repo versions; jobs cannot change them).
    if (req.method === "GET" && (u.pathname === "/bench/vs-browser.js" || u.pathname === "/bench/runner.js")) {
      const name = u.pathname.split("/").pop();
      let text; try { text = fs.readFileSync(path.join(BENCH_BROWSER_DIR, name), "utf8"); } catch { throw fail(404, "bundle file missing on server"); }
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=3600" });
      return res.end(text);
    }
    // Content-addressed file download: hash in the URL, long-lived immutable caching.
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "files" && parts[2]) {
      const h = parts[2];
      if (!/^[0-9a-f]{64}$/.test(h) || !fileTexts.has(h)) throw fail(404, "unknown file hash");
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=31536000, immutable" });
      return res.end(fileTexts.get(h));
    }
    // Device issuance (public, per-IP rate limited). IDs are random and persisted.
    if (req.method === "POST" && u.pathname === "/api/device") {
      await bodyJson(req); // body (if any) still subject to the size limit
      return send(res, 201, { deviceId: issueDevice(ip) });
    }
    // NOTE: there is deliberately no POST /api/jobs on this public port (it exists
    // only on the admin port / via --add-job), and status here is counts-only.
    if (parts[0] === "api" && parts[1] === "jobs" && parts[2]) {
      const job = state.jobs[parts[2]];
      if (!job) throw fail(404, "unknown job");
      if (req.method === "GET" && parts[3] === "status") return send(res, 200, statusOf(job, false));
      if (req.method === "GET" && parts[3] === "results")
        return send(res, 200, job.matches.filter((m) => m.status === "complete").map((m) => ({ ...resultLines[m.rawLine], verified: !!m.verified })));
      if (req.method === "GET" && parts[3] === "next") {
        const deviceId = requireDevice(u.searchParams.get("deviceId"));
        const out = nextMatch(job, deviceId, ip);
        return out ? send(res, 200, out) : send(res, 204, {});
      }
      if (req.method === "POST" && parts[3] === "results") {
        const b = await bodyJson(req);
        const deviceId = requireDevice(b.deviceId && String(b.deviceId));
        if (!b.matchId) throw fail(400, "matchId is required");
        if (!rateLimit(`res:${ip}`, CFG.ipResultsPerHour)) throw fail(429, `too many results from this IP (limit ${CFG.ipResultsPerHour}/hour)`);
        return send(res, 200, postResult(job, deviceId, ip, String(b.matchId), b));
      }
    }
    if (req.method === "GET" && u.pathname === "/api/jobs") return send(res, 200, Object.values(state.jobs).map((j) => statusOf(j, false)));
    throw fail(404, "not found");
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: String(e.message || e) });
  }
};

// CLI: `node server.mjs --add-job job.json` loads a job file into the data dir and exits
// (the GitHub-Issue intake automation that calls this comes in a later PR).
if (process.argv[2] === "--add-job") {
  const job = createJob(JSON.parse(fs.readFileSync(process.argv[3], "utf8")));
  flushSave();
  console.log(JSON.stringify({ id: job.id, matches: job.matches.length, variants: job.variants.length }));
} else {
  http.createServer(handle(false)).listen(CFG.port, () => console.log(`volunteer queue PUBLIC on :${CFG.port}, data ${CFG.dataDir}, files ${CFG.filesDir}, spotcheck ${CFG.spotRate}, lease ${CFG.leaseMs}ms, device cap ${CFG.deviceCap}, proxy mode ${CFG.proxy || "none (socket IP)"}`));
  http.createServer(handle(true)).listen(CFG.adminPort, "127.0.0.1", () => console.log(`volunteer queue ADMIN on 127.0.0.1:${CFG.adminPort} (loopback only, never tunnelled)`));
}
