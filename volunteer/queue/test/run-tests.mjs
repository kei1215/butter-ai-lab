// Queue-logic tests with SIMULATED workers (fabricated results posted over HTTP).
// No real games are played here; the real browser end-to-end test comes with the page PR.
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

function startServer(port, dataDir, env = {}) {
  const p = spawn(process.execPath, [SERVER], { env: { ...process.env, VOLUNTEER_PORT: String(port), VOLUNTEER_DATA: dataDir, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  p.stderr.on("data", (d) => process.stderr.write("[server] " + d));
  return p;
}
async function waitHealth(port) {
  for (let i = 0; i < 50; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) return; } catch { } await sleep(100); }
  throw new Error("server did not start on " + port);
}
const api = async (port, method, p, body) => {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, json: t ? JSON.parse(t) : null };
};
// Fabricated vs.mjs result line. Deterministic in (seed, winner) so two "devices" can agree.
const summ = (side) => ({ side, pieces: 100, app: 0.9, apm: 200, topB2B: 5, breaks: [{ lvl: 2, lines: 1, h: 10, hPre: 11, pend: 0, inc: 0 }] });
const mkResult = (seed, winner = "time") => ({ seed, winner, frames: 1000, A: summ("A"), B: summ("B") });
const bundleRef = {
  butter: path.join(ROOT, "dist/butter.js"), baseline: path.join(ROOT, "bench/baseline.js"),
  room: path.join(ROOT, "bench/room.json"), bundle: "http://example.invalid/vs-browser.js",
};

// ---------- server 1: distribution, spot-checks, mirror, persistence ----------
const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "vq1-"));
let srv = startServer(18787, dir1, { VOLUNTEER_SPOTCHECK: "0.5", VOLUNTEER_LEASE_MS: "400" });
await waitHealth(18787);

let r = await api(18787, "POST", "/api/jobs", { id: "job1", commit: "test", variants: [{ cashAt: 999 }, { breakLow: 800 }], seeds: 401, firstSeed: 11, bundleRef });
ok(r.status === 400, "job over the 400-seed cap is rejected", r.json.error);
r = await api(18787, "POST", "/api/jobs", { id: "job1", commit: "test", variants: [{ cashAt: 999 }, { breakLow: 800 }], seeds: 2, firstSeed: 11, bundleRef });
ok(r.status === 201 && r.json.matches === 12 && r.json.variants === 3, "job created: 2 variants + mirror x 2 seeds x 2 sides = 12 matches", JSON.stringify(r.json));

let n1 = await api(18787, "GET", "/api/jobs/job1/next?deviceId=d1");
ok(n1.json.matchId === "v0/s11/A" && n1.json.candIsA === true && n1.json.seed === 11, "distribution order: first match is variant 0, first seed, candidate on A side", n1.json.matchId);
ok(n1.json.task && n1.json.task.files["butter.js"] && n1.json.task.files["baseline.js"] && n1.json.task.files["room.json"] && n1.json.task.bundle === bundleRef.bundle
  && n1.json.task.env.TREE_A === '{"cashAt":999}' && n1.json.task.env.TREE_B === "{}"
  && n1.json.task.argv.join(" ") === "node vs /x/room.json butter butter 1 11",
  "match payload matches runner.js input shape ({files, env, argv, bundle}) from demo.html");

await sleep(500); // let d1's lease expire
let n2 = await api(18787, "GET", "/api/jobs/job1/next?deviceId=d2");
ok(n2.json.matchId === "v0/s11/A", "expired lease is re-issued to another device", n2.json.matchId);
let post = await api(18787, "POST", "/api/jobs/job1/results", { deviceId: "d2", matchId: "v0/s11/A", result: mkResult(11) });
ok(post.json.held === true, "spot-check match: first result is held for a second device");
let n3 = await api(18787, "GET", "/api/jobs/job1/next?deviceId=d3");
ok(n3.json.matchId === "v0/s11/A", "spot-check match is issued to a second device");
post = await api(18787, "POST", "/api/jobs/job1/results", { deviceId: "d3", matchId: "v0/s11/A", result: mkResult(11, "A") });
ok(post.json.mismatch === true, "disagreeing spot-check results are both discarded");
let st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.mismatches === 1 && st.json.totals.completed === 0, "mismatch counted, match re-queued (0 completed)", JSON.stringify(st.json.totals));

let n4 = await api(18787, "GET", "/api/jobs/job1/next?deviceId=d2");
ok(n4.json.matchId === "v0/s11/A", "mismatched match is re-issued");
await api(18787, "POST", "/api/jobs/job1/results", { deviceId: "d2", matchId: "v0/s11/A", result: mkResult(11) });
let n5 = await api(18787, "GET", "/api/jobs/job1/next?deviceId=d3");
await api(18787, "POST", "/api/jobs/job1/results", { deviceId: "d3", matchId: n5.json.matchId, result: mkResult(11) });
st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.totals.completed === 1 && st.json.totals.verified === 1 && st.json.spotcheck.rateSoFar === 1, "agreeing spot-check completes the match as verified", JSON.stringify(st.json.spotcheck));

let n6 = await api(18787, "GET", "/api/jobs/job1/next?deviceId=d1");
ok(n6.json.matchId === "v0/s11/B" && n6.json.candIsA === false && n6.json.task.env.TREE_B === '{"cashAt":999}',
  "side-swap pairing: same seed replayed with candidate on B side (TREE_B carries the variant)", n6.json.matchId);
await api(18787, "POST", "/api/jobs/job1/results", { deviceId: "d1", matchId: "v0/s11/B", result: mkResult(11) });
st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.totals.completed === 2, "non-spot-check match completes on a single result");

// ---------- persistence across restart ----------
srv.kill("SIGTERM"); await sleep(300);
srv = startServer(18787, dir1, { VOLUNTEER_SPOTCHECK: "0.5", VOLUNTEER_LEASE_MS: "400" });
await waitHealth(18787);
st = await api(18787, "GET", "/api/jobs/job1/status");
ok(st.json.totals.completed === 2 && st.json.mismatches === 1, "state survives a server restart (2 completed, 1 mismatch kept)");
srv.kill("SIGTERM"); await sleep(300);

// ---------- server 2: device cap + mirror-invalid ----------
const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "vq2-"));
srv = startServer(18788, dir2, { VOLUNTEER_SPOTCHECK: "0", VOLUNTEER_DEVICE_CAP: "2" });
await waitHealth(18788);
await api(18788, "POST", "/api/jobs", { id: "job2", commit: "test", variants: [{ cashAt: 999 }], seeds: 2, firstSeed: 1, bundleRef });
for (let i = 0; i < 2; i++) {
  const n = await api(18788, "GET", "/api/jobs/job2/next?deviceId=capdev");
  await api(18788, "POST", "/api/jobs/job2/results", { deviceId: "capdev", matchId: n.json.matchId, result: mkResult(n.json.seed) });
}
const capped = await api(18788, "GET", "/api/jobs/job2/next?deviceId=capdev");
ok(capped.status === 429, "per-device cap: third lease refused after 2 submitted results", capped.json && capped.json.error);

// finish variant 0 with other devices (draws), then make a mirror game decided
for (let i = 0; i < 2; i++) {
  const n = await api(18788, "GET", "/api/jobs/job2/next?deviceId=other" + i);
  await api(18788, "POST", "/api/jobs/job2/results", { deviceId: "other" + i, matchId: n.json.matchId, result: mkResult(n.json.seed) });
}
const nm = await api(18788, "GET", "/api/jobs/job2/next?deviceId=mdev");
ok(nm.json.mirror === true, "mirror variant is distributed last", nm.json.matchId);
await api(18788, "POST", "/api/jobs/job2/results", { deviceId: "mdev", matchId: nm.json.matchId, result: mkResult(nm.json.seed, "A") });
st = await api(18788, "GET", "/api/jobs/job2/status");
ok(st.json.status === "invalid" && st.json.mirror.status === "fail" && /mirror/.test(st.json.invalidReason),
  "a decided mirror game marks the whole job INVALID with the reason recorded", st.json.invalidReason);
srv.kill("SIGTERM");

console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL TESTS PASSED");
process.exit(failures ? 1 : 0);
