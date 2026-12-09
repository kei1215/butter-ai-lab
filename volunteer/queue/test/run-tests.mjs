// Queue-logic tests with SIMULATED workers (fabricated results posted over HTTP).
// No real games are played here; the real browser end-to-end test comes with the page PR.
// Covers the original queue behaviour (distribution, spot-checks, mirror, caps,
// persistence) plus the PR #3 security review fixes: loopback-only job creation,
// VOLUNTEER_FILES containment, server-fixed bundle, hidden server-drawn spot-checks,
// server-issued device IDs, per-IP rate limits, body size limit, files-by-hash,
// and counts-only public status.
//
// Client IPs are simulated with X-Forwarded-For: the test servers run with
// VOLUNTEER_TRUST_PROXY=1 (the mode used behind the owner's tunnel, which overwrites
// the header). Requests without the header exercise the plain socket-IP path.
// Run: node volunteer/queue/test/run-tests.mjs   (exit code 0 = all passed)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const SERVER = path.join(HERE, "..", "server.mjs");
let failures = 0;
const ok = (cond, name, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`); if (!cond) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const IP2 = "198.51.100.2";  // simulated second client IP (TEST-NET-2)
const IPX = "203.0.113.9";   // simulated public/attacker IP (TEST-NET-3)

// ---------- shared files dir (VOLUNTEER_FILES): candidate + fixed baseline/room ----------
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), "vqfiles-"));
fs.copyFileSync(path.join(ROOT, "dist/butter.js"), path.join(filesDir, "cand.js"));
fs.copyFileSync(path.join(ROOT, "bench/baseline.js"), path.join(filesDir, "baseline.js"));
fs.copyFileSync(path.join(ROOT, "bench/room.json"), path.join(filesDir, "room.json"));
const candText = fs.readFileSync(path.join(filesDir, "cand.js"), "utf8");
const bundleRef = { butter: "cand.js" };

function startServer(port, dataDir, env = {}) {
  const p = spawn(process.execPath, [SERVER], { env: { ...process.env, VOLUNTEER_PORT: String(port), VOLUNTEER_DATA: dataDir, VOLUNTEER_FILES: filesDir, VOLUNTEER_TRUST_PROXY: "1", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  p.stderr.on("data", (d) => process.stderr.write("[server] " + d));
  return p;
}
async function waitHealth(port) {
  for (let i = 0; i < 50; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) return; } catch { } await sleep(100); }
  throw new Error("server did not start on " + port);
}
const api = async (port, method, p, body, ip, rawBody) => {
  const headers = { "content-type": "application/json" };
  if (ip) headers["x-forwarded-for"] = ip;
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers, body: rawBody !== undefined ? rawBody : body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let json = null; try { json = t ? JSON.parse(t) : null; } catch { }
  return { status: r.status, json, text: t, headers: r.headers };
};
async function issueDevice(port, ip) {
  const r = await api(port, "POST", "/api/device", {}, ip);
  if (r.status !== 201 || !r.json.deviceId) throw new Error("device issuance failed: " + r.status + " " + r.text);
  return r.json.deviceId;
}
// Fabricated vs.mjs result line. Deterministic in (seed, winner) so two "devices" can agree.
const summ = (side) => ({ side, pieces: 100, app: 0.9, apm: 200, topB2B: 5, breaks: [{ lvl: 2, lines: 1, h: 10, hPre: 11, pend: 0, inc: 0 }] });
const mkResult = (seed, winner = "time") => ({ seed, winner, frames: 1000, A: summ("A"), B: summ("B") });

// ---------- server 1: distribution, spot-checks (rate 1 = all), mirror, persistence ----------
// NOTE: with VOLUNTEER_SPOTCHECK=1 every match is a spot-check, which keeps the flow
// deterministic even though the designation itself is now a secret server-side draw.
// The second device in each spot-check pair connects from a different (simulated) IP,
// as the different-IP rule requires.
const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "vq1-"));
let srv = startServer(18787, dir1, { VOLUNTEER_SPOTCHECK: "1", VOLUNTEER_LEASE_MS: "400" });
await waitHealth(18787);
const dA = await issueDevice(18787);          // socket IP (127.0.0.1)
const dB = await issueDevice(18787, IP2);     // second IP
const dC = await issueDevice(18787);          // socket IP again, another device
ok(/^[0-9a-f]{32}$/.test(dA) && dA !== dB && dA !== dC, "device IDs are server-issued random values (POST /api/device)");

let r = await api(18787, "POST", "/api/jobs", { id: "job1", commit: "test", variants: [{ cashAt: 999 }, { breakLow: 800 }], seeds: 401, firstSeed: 11, bundleRef });
ok(r.status === 400, "job over the 400-seed cap is rejected", r.json.error);
r = await api(18787, "POST", "/api/jobs", { id: "job1", commit: "test", variants: [{ cashAt: 999 }, { breakLow: 800 }], seeds: 2, firstSeed: 11, bundleRef });
ok(r.status === 201 && r.json.matches === 12 && r.json.variants === 3, "job created: 2 variants + mirror x 2 seeds x 2 sides = 12 matches", JSON.stringify(r.json));

let n1 = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dA}`);
ok(n1.json.matchId === "v0/s11/A" && n1.json.candIsA === true && n1.json.seed === 11, "distribution order: first match is variant 0, first seed, candidate on A side", n1.json.matchId);
const hashes = n1.json.task.files;
ok(/^[0-9a-f]{64}$/.test(hashes["butter.js"]) && /^[0-9a-f]{64}$/.test(hashes["baseline.js"]) && /^[0-9a-f]{64}$/.test(hashes["room.json"])
  && n1.json.task.fileUrls["butter.js"] === `/api/files/${hashes["butter.js"]}`
  && n1.json.task.bundle === "/bench/vs-browser.js"
  && n1.json.task.env.TREE_A === '{"cashAt":999}' && n1.json.task.env.TREE_B === "{}"
  && n1.json.task.argv.join(" ") === "node vs /x/room.json butter butter 1 11",
  "match payload matches runner.js input shape: files by sha256 + fileUrls, server-fixed bundle, env/argv as in demo.html");
ok(!("spotcheck" in n1.json) && !JSON.stringify(n1.json).includes('"spotcheck"'), "next response never reveals spot-check status (review fix 4a)");

const f1 = await api(18787, "GET", `/api/files/${hashes["butter.js"]}`);
ok(f1.status === 200 && f1.text === candText && /immutable/.test(f1.headers.get("cache-control") || ""), "files-by-hash endpoint serves the candidate once, with immutable caching (review fix 7)");
const f404 = await api(18787, "GET", `/api/files/${"0".repeat(64)}`);
ok(f404.status === 404, "unknown file hash is 404");

await sleep(500); // let dA's lease expire
let n2 = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dB}`, undefined, IP2);
ok(n2.json.matchId === "v0/s11/A", "expired lease is re-issued to another device", n2.json.matchId);
let post = await api(18787, "POST", "/api/jobs/job1/results", { deviceId: dB, matchId: "v0/s11/A", result: mkResult(11) }, IP2);
ok(post.json.held === true, "spot-check match: first result is held for a second device");
let n3 = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dC}`);
ok(n3.json.matchId === "v0/s11/A", "spot-check match is issued to a second device (different IP)");
post = await api(18787, "POST", "/api/jobs/job1/results", { deviceId: dC, matchId: "v0/s11/A", result: mkResult(11, "A") });
ok(post.json.mismatch === true, "disagreeing spot-check results are both discarded");
let st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.mismatches === 1 && st.json.totals.completed === 0, "mismatch counted, match re-queued (0 completed)", JSON.stringify(st.json.totals));

let n4 = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dB}`, undefined, IP2);
ok(n4.json.matchId === "v0/s11/A", "mismatched match is re-issued");
await api(18787, "POST", "/api/jobs/job1/results", { deviceId: dB, matchId: "v0/s11/A", result: mkResult(11) }, IP2);
let n5 = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dC}`);
await api(18787, "POST", "/api/jobs/job1/results", { deviceId: dC, matchId: n5.json.matchId, result: mkResult(11) });
st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.totals.completed === 1 && st.json.totals.verified === 1 && st.json.spotcheck.rateSoFar === 1, "agreeing spot-check completes the match as verified", JSON.stringify(st.json.spotcheck));

let n6 = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dA}`);
ok(n6.json.matchId === "v0/s11/B" && n6.json.candIsA === false && n6.json.task.env.TREE_B === '{"cashAt":999}',
  "side-swap pairing: same seed replayed with candidate on B side (TREE_B carries the variant)", n6.json.matchId);
await api(18787, "POST", "/api/jobs/job1/results", { deviceId: dA, matchId: "v0/s11/B", result: mkResult(11) });
let n7 = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dB}`, undefined, IP2);
await api(18787, "POST", "/api/jobs/job1/results", { deviceId: dB, matchId: n7.json.matchId, result: mkResult(11) }, IP2);
st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.totals.completed === 2, "second spot-check match completes (2 completed)");

// public status must not leak device IDs; loopback status may show them
const pub = await api(18787, "GET", "/api/jobs/job1/status", undefined, IPX);
ok(pub.status === 200 && typeof pub.json.devices.count === "number" && !pub.text.includes(dA) && !pub.text.includes(dB),
  "public status lists device counts only, never device IDs (review minor)");
ok(st.text.includes(dA), "loopback status includes per-device detail");

// ---------- persistence across restart ----------
srv.kill("SIGTERM"); await sleep(400);
srv = startServer(18787, dir1, { VOLUNTEER_SPOTCHECK: "1", VOLUNTEER_LEASE_MS: "400" });
await waitHealth(18787);
st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.totals.completed === 2 && st.json.mismatches === 1, "state survives a server restart (2 completed, 1 mismatch kept)");
const resAfter = await api(18787, "GET", "/api/jobs/job1/results");
ok(resAfter.status === 200 && resAfter.json.length === 2, "results survive the restart (results.jsonl reloaded)", `got ${resAfter.json && resAfter.json.length}`);
const nAfter = await api(18787, "GET", `/api/jobs/job1/next?deviceId=${dA}`);
ok(nAfter.status === 200, "server-issued device ID issued before the restart is still accepted");
const fAfter = await api(18787, "GET", `/api/files/${hashes["butter.js"]}`);
ok(fAfter.status === 200 && fAfter.text === candText, "file registry is rebuilt after restart (hash still served)");
srv.kill("SIGTERM"); await sleep(300);

// ---------- server 2: device cap + single-result completion + mirror-invalid ----------
const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "vq2-"));
srv = startServer(18788, dir2, { VOLUNTEER_SPOTCHECK: "0", VOLUNTEER_DEVICE_CAP: "2" });
await waitHealth(18788);
const capdev = await issueDevice(18788);
await api(18788, "POST", "/api/jobs", { id: "job2", commit: "test", variants: [{ cashAt: 999 }], seeds: 2, firstSeed: 1, bundleRef });
for (let i = 0; i < 2; i++) {
  const n = await api(18788, "GET", `/api/jobs/job2/next?deviceId=${capdev}`);
  await api(18788, "POST", "/api/jobs/job2/results", { deviceId: capdev, matchId: n.json.matchId, result: mkResult(n.json.seed) });
  if (i === 0) {
    const s1 = await api(18788, "GET", "/api/jobs/job2/status");
    ok(s1.json.totals.completed === 1, "non-spot-check match completes on a single result");
  }
}
const capped = await api(18788, "GET", `/api/jobs/job2/next?deviceId=${capdev}`);
ok(capped.status === 429, "per-device cap: third lease refused after 2 submitted results", capped.json && capped.json.error);

// finish variant 0 with other devices (draws), then make a mirror game decided
for (let i = 0; i < 2; i++) {
  const od = await issueDevice(18788);
  const n = await api(18788, "GET", `/api/jobs/job2/next?deviceId=${od}`);
  await api(18788, "POST", "/api/jobs/job2/results", { deviceId: od, matchId: n.json.matchId, result: mkResult(n.json.seed) });
}
const mdev = await issueDevice(18788);
const nm = await api(18788, "GET", `/api/jobs/job2/next?deviceId=${mdev}`);
ok(nm.json.mirror === true, "mirror variant is distributed last", nm.json.matchId);
await api(18788, "POST", "/api/jobs/job2/results", { deviceId: mdev, matchId: nm.json.matchId, result: mkResult(nm.json.seed, "A") });
st = await api(18788, "GET", "/api/jobs/job2/status");
ok(st.json.status === "invalid" && st.json.mirror.status === "fail" && /mirror/.test(st.json.invalidReason),
  "a decided mirror game marks the whole job INVALID with the reason recorded", st.json.invalidReason);
srv.kill("SIGTERM"); await sleep(300);

// ---------- server 3: security fixes (loopback jobs, files containment, IDs, body limit, issue rate) ----------
const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), "vq3-"));
srv = startServer(18789, dir3, { VOLUNTEER_SPOTCHECK: "0", VOLUNTEER_MAX_BODY: "512", VOLUNTEER_IP_DEVICE_PER_HOUR: "2" });
await waitHealth(18789);
const sd1 = await issueDevice(18789);
await issueDevice(18789);
const third = await api(18789, "POST", "/api/device", {});
ok(third.status === 429, "per-IP device issuance limit: 3rd device in an hour is refused (review fix 4c)", third.json && third.json.error);
const ext = await api(18789, "POST", "/api/jobs", { id: "extjob", variants: [{}], seeds: 1, bundleRef }, IPX);
ok(ext.status === 403, "job creation from a non-loopback (public) address is rejected (review fix 1)", ext.json && ext.json.error);
let bad = await api(18789, "POST", "/api/jobs", { id: "b1", variants: [{}], seeds: 1, bundleRef: { butter: "../cand.js" } });
ok(bad.status === 400, "bundleRef.butter with '..' is rejected (review fix 2)", bad.json && bad.json.error);
bad = await api(18789, "POST", "/api/jobs", { id: "b2", variants: [{}], seeds: 1, bundleRef: { butter: "/etc/passwd" } });
ok(bad.status === 400, "bundleRef.butter as an absolute path is rejected (review fix 2)", bad.json && bad.json.error);
bad = await api(18789, "POST", "/api/jobs", { id: "b3", variants: [{}], seeds: 1, bundleRef: { butter: "sub/cand.js" } });
ok(bad.status === 400, "bundleRef.butter with a path separator is rejected (review fix 2)", bad.json && bad.json.error);
bad = await api(18789, "POST", "/api/jobs", { id: "b4", variants: [{}], seeds: 1, bundleRef: { butter: "missing.js" } });
ok(bad.status === 400, "bundleRef.butter naming a file not present in VOLUNTEER_FILES is rejected (review fix 2)", bad.json && bad.json.error);
bad = await api(18789, "POST", "/api/jobs", { id: "b5", variants: [{}], seeds: 1, bundleRef: { butter: "cand.js", baseline: "cand.js" } });
ok(bad.status === 400, "a job may not override baseline.js — it is fixed by the server (review fix 3)", bad.json && bad.json.error);
bad = await api(18789, "POST", "/api/jobs", { id: "b6", variants: [{}], seeds: 1, bundleRef: { butter: "cand.js", bundle: "http://example.invalid/evil.js" } });
ok(bad.status === 400, "a job may not set the browser bundle URL — vs-browser.js is the server's own (review fix 3)", bad.json && bad.json.error);
r = await api(18789, "POST", "/api/jobs", { id: "s3job", variants: [{}], seeds: 1, bundleRef });
ok(r.status === 201, "loopback job creation with a contained candidate file still works");
const ghostNext = await api(18789, "GET", "/api/jobs/s3job/next?deviceId=never-issued");
ok(ghostNext.status === 403, "next with a self-invented (unissued) device ID is rejected (review fix 4b)", ghostNext.json && ghostNext.json.error);
const ghostPost = await api(18789, "POST", "/api/jobs/s3job/results", { deviceId: "never-issued", matchId: "v0/s1/A", result: mkResult(1) });
ok(ghostPost.status === 403, "result post with an unissued device ID is rejected (review fix 4b)", ghostPost.json && ghostPost.json.error);
const big = await api(18789, "POST", "/api/jobs/s3job/results", undefined, undefined, JSON.stringify({ deviceId: sd1, matchId: "v0/s1/A", result: mkResult(1), pad: "x".repeat(600) }));
ok(big.status === 413, "request body over the limit is refused with 413 (review fix 5)", `status ${big.status}`);
srv.kill("SIGTERM"); await sleep(300);

// ---------- server 4: spot-check second device must be a different IP ----------
const dir4 = fs.mkdtempSync(path.join(os.tmpdir(), "vq4-"));
srv = startServer(18790, dir4, { VOLUNTEER_SPOTCHECK: "1" });
await waitHealth(18790);
await api(18790, "POST", "/api/jobs", { id: "spjob", variants: [{ cashAt: 999 }], seeds: 1, firstSeed: 1, bundleRef });
const devA = await issueDevice(18790);            // socket IP
const devB = await issueDevice(18790);            // same socket IP, different device
const devC = await issueDevice(18790, IP2);       // different IP
const na = await api(18790, "GET", `/api/jobs/spjob/next?deviceId=${devA}`);
const pa = await api(18790, "POST", "/api/jobs/spjob/results", { deviceId: devA, matchId: na.json.matchId, result: mkResult(1) });
ok(pa.json.held === true, "spot-check (IP rule): first result held");
const nb = await api(18790, "GET", `/api/jobs/spjob/next?deviceId=${devB}`);
ok(nb.json.matchId !== na.json.matchId, "held spot-check match is NOT offered to a device on the same IP (review fix 4d)", nb.json.matchId);
const pb = await api(18790, "POST", "/api/jobs/spjob/results", { deviceId: devB, matchId: na.json.matchId, result: mkResult(1) });
ok(pb.status === 403, "spot-check second result posted from the same IP is rejected (review fix 4d)", pb.json && pb.json.error);
const nc = await api(18790, "GET", `/api/jobs/spjob/next?deviceId=${devC}`, undefined, IP2);
ok(nc.json.matchId === na.json.matchId, "held spot-check match IS offered to a device on a different IP (review fix 4d)", nc.json.matchId);
const pc = await api(18790, "POST", "/api/jobs/spjob/results", { deviceId: devC, matchId: na.json.matchId, result: mkResult(1) }, IP2);
ok(pc.json.verified === true, "agreeing second result from a different IP completes the match as verified");
srv.kill("SIGTERM"); await sleep(300);

// ---------- server 5: per-IP results rate limit ----------
const dir5 = fs.mkdtempSync(path.join(os.tmpdir(), "vq5-"));
srv = startServer(18791, dir5, { VOLUNTEER_SPOTCHECK: "0", VOLUNTEER_IP_RESULTS_PER_HOUR: "1" });
await waitHealth(18791);
await api(18791, "POST", "/api/jobs", { id: "rjob", variants: [{ cashAt: 999 }], seeds: 1, firstSeed: 1, bundleRef });
const rd = await issueDevice(18791);
let rn = await api(18791, "GET", `/api/jobs/rjob/next?deviceId=${rd}`);
let rp = await api(18791, "POST", "/api/jobs/rjob/results", { deviceId: rd, matchId: rn.json.matchId, result: mkResult(rn.json.seed) });
ok(rp.status === 200 && rp.json.accepted === true, "first result within the per-IP rate limit is accepted");
rn = await api(18791, "GET", `/api/jobs/rjob/next?deviceId=${rd}`);
rp = await api(18791, "POST", "/api/jobs/rjob/results", { deviceId: rd, matchId: rn.json.matchId, result: mkResult(rn.json.seed) });
ok(rp.status === 429, "second result in an hour from the same IP is refused by the rate limit (review fix 4c)", rp.json && rp.json.error);
srv.kill("SIGTERM");

console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL TESTS PASSED");
process.exit(failures ? 1 : 0);
