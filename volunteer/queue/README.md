# Volunteer bench — queue server

A small Node server (standard library only, no npm dependencies) that hands out
Butter-vs-Butter matches to volunteers' browsers and collects the results.

**The server never plays a game.** The owner's Mac only distributes matches and
records results; all computation happens in volunteers' browsers, which fetch one
match, play it with `bench/browser/runner.js` + `bench/browser/vs-browser.js`, and
post the result back. (Owner rule: Muse's jobs are never computed on the owner's Mac.)

This PR is only the queue. Not included (later PRs): the volunteer page, the
GitHub-Issue intake automation, fetching Actions-built bundles, and results
reporting (Issue comment + `reports/` PR with `bench/aggregate.mjs` counting).

## Run

```sh
node volunteer/queue/server.mjs            # serve
node volunteer/queue/server.mjs --add-job job.json   # load a job file, then exit
node volunteer/queue/test/run-tests.mjs    # queue-logic tests (simulated workers)
```

Relative paths in a job's `bundleRef` resolve against the server's working
directory — start it from the repository root.

## Configuration (environment variables only)

No secrets, addresses or tokens live in this repository; everything is env vars.

| variable | default | meaning |
|---|---|---|
| `VOLUNTEER_PORT` | 8787 | listen port |
| `VOLUNTEER_DATA` | `./data` next to `server.mjs` | state directory (JSON files) |
| `VOLUNTEER_SPOTCHECK` | 0.1 | fraction of matches double-checked by a second device |
| `VOLUNTEER_LEASE_MS` | 900000 (15 min) | match lease timeout; expired leases are re-issued |
| `VOLUNTEER_DEVICE_CAP` | 400 | max submitted results per device per job |
| `VOLUNTEER_SEED_CAP` | 400 | max seeds per job |
| `VOLUNTEER_MAX_GAMES` | 13600 | max games per job = seeds × variants (incl. mirror) × 2 |

## Job model

`POST /api/jobs` (or `--add-job`) accepts:

```json
{ "commit": "390127a",
  "variants": [{ "cashAt": 999 }, { "breakLow": 800 }],
  "tree_b": {},
  "seeds": 100, "firstSeed": 1,
  "iters": 400, "pps": 4, "maxf": 108000,
  "bundleRef": { "butter": "dist/butter.js", "baseline": "bench/baseline.js",
                 "room": "bench/room.json", "bundle": "<URL of vs-browser.js>" } }
```

- `variants` is 1..16 `tree_a` objects. A **`{}` mirror-control variant is always
  appended automatically** (last). Jobs over the seed/game caps are rejected with
  a clear 400 error.
- Matches: for each variant, each seed is played twice with sides swapped (same
  as `bench/match.mjs`). Match ids look like `v<variant>/s<seed>/<A|B>`, where the
  letter is the side the *candidate* plays.
- `bundleRef` says where the built `dist/butter.js`, `bench/baseline.js` and
  `bench/room.json` texts come from (local path or http(s) URL). Fetching the
  Actions-built artifact automatically is a later PR; for now the paths/URLs are
  given in the job.

## API

| method & path | purpose |
|---|---|
| `GET /health` | liveness + job count |
| `POST /api/jobs` | create a job (above) |
| `GET /api/jobs` | status of all jobs |
| `GET /api/jobs/:id/status` | per-job status (below) |
| `GET /api/jobs/:id/next?deviceId=X` | lease the next match for a device (204 = none available) |
| `POST /api/jobs/:id/results` | post a result: `{ deviceId, matchId, result, raw? }` |
| `GET /api/jobs/:id/results` | all completed raw records (MATCH_RAW shape, plus `verified`) |

Devices are anonymous: the client generates a random id once, keeps it (e.g. in
localStorage), and sends it with every request.

The leased match payload is exactly what `runner.js` consumes (compare
`bench/browser/demo.html`):

```json
{ "jobId": "...", "matchId": "v0/s1/A", "seed": 1, "candIsA": true, "mirror": false,
  "task": { "files": { "butter.js": "...", "baseline.js": "...", "room.json": "..." },
            "env": { "BUTTER_JS_A": "/x/butter.js", "BUTTER_JS_B": "/x/baseline.js",
                     "ITERS": "400", "PPS": "4", "MAXF": "108000",
                     "TREE_A": "{\"cashAt\":999}", "TREE_B": "{}" },
            "argv": ["node", "vs", "/x/room.json", "butter", "butter", "1", "1"],
            "bundle": "<URL of vs-browser.js>" } }
```

`result` is the JSON object `vs.mjs` prints for one game
(`{ seed, winner, frames, A, B }`, with `breaks` carrying `lvl/lines/h/hPre/pend`).
`raw` is optional: if omitted, the server builds the MATCH_RAW record
(`{ seed, candIsA, winner, A, B }`) from `result` plus the match's side assignment.

Status reports totals, per-variant progress, the spot-check rate so far
(verified spot-checks / completed matches), the mismatch count, discarded-by-flag
count, per-device counts, and the mirror status (`pending | pass | fail`).

## Trust rules

Anyone can open the page and help, so results are not trusted blindly:

1. **Spot-checks.** A fixed fraction of matches (default 10%, designated
   deterministically — every Nth match — so the rate is exact) must be played by
   **two different devices**. The first result is held; the match completes only
   when the second result agrees on the deterministic projection
   (winner, frames, and per-side pieces/app/apm/topB2B plus every break's
   `lvl/lines/h/hPre/pend`).
2. **Mismatch rule.** If the two results disagree, **both are discarded**, the
   match is re-queued, the mismatch is counted — and **both devices are flagged:
   every other not-yet-verified result they contributed to this job (accepted
   single-source results and held spot-check submissions) is discarded and its
   match re-queued.** Verified (spot-checked) results are never discarded.
3. **Per-device cap.** A device can submit at most `VOLUNTEER_DEVICE_CAP` results
   per job; beyond that it gets no more leases and its posts are refused.
4. **Mirror control.** The automatic `{}` variant plays the candidate build
   against the baseline with no weight overrides, so every game must be a draw.
   **If any mirror game is decided, the whole job is marked INVALID** with the
   reason recorded, and no further results are accepted. (This is the check that
   would have caught the 2026-12-09 breakRen-refund bug automatically.)
5. **Leases.** A leased match is not offered to another device until the lease
   expires; expired leases are re-issued automatically, so a closed browser tab
   never blocks a job.

Note (from the request): Node and browser runs of the same seed can differ, so a
comparison (paired job) must never mix Node and browser results. This queue only
ever distributes browser matches.

## Persistence

All state is one JSON document in `<data dir>/state.json`, rewritten atomically
(tmp file + rename) after every mutation. Restarting the server resumes every
job mid-flight; bundle file texts are re-read from each job's `bundleRef`.
