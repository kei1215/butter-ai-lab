# Volunteer bench — queue server

A small Node server (standard library only, no npm dependencies) that hands out
Butter-vs-Butter matches to volunteers' browsers and collects the results.

**The server never plays a game.** The owner's Mac only distributes matches and
records results; all computation happens in volunteers' browsers, which fetch one
match, play it with `bench/browser/runner.js` + `bench/browser/vs-browser.js`, and
post the result back. (Owner rule: Muse's jobs are never computed on the owner's Mac.)

This PR is only the queue. Not included (later PRs): the volunteer page, the
GitHub-Issue intake automation, fetching Actions-built bundles from GitHub, and
results reporting (Issue comment + `reports/` PR with `bench/aggregate.mjs` counting).

## What the security rules are for

The code in this repository is public, and that is fine — nothing here is about
secrecy. The rules below exist for three concrete reasons:

1. **Files on the owner's Mac must not be extractable** through the queue.
2. **Arbitrary code must not run in volunteers' browsers** — only the reviewed
   game code, with the job's candidate build as the single variable.
3. **Fake or gamed results must not corrupt decisions** — spot-checks are
   unpredictable, devices are server-issued, and rates are limited per IP.

## Run

```sh
VOLUNTEER_FILES=/path/to/files node volunteer/queue/server.mjs            # serve
node volunteer/queue/server.mjs --add-job job.json                        # load a job file, then exit
node volunteer/queue/test/run-tests.mjs                                   # queue-logic tests (simulated workers)
```

Before serving, place these files in `VOLUNTEER_FILES`:

- `baseline.js` and `room.json` — the repo **main** versions, under exactly those
  names. They are fixed for every job; a job cannot substitute them.
- One file per candidate build (the `dist/butter.js` that GitHub Actions built),
  under any plain file name, e.g. `butter-390127a.js`. A job refers to it by name.

## Configuration (environment variables only)

No secrets, addresses or tokens live in this repository; everything is env vars.

| variable | default | meaning |
|---|---|---|
| `VOLUNTEER_PORT` | 8787 | **public** listen port (the one the tunnel connects to) |
| `VOLUNTEER_ADMIN_PORT` | public port + 1 (8788) | **admin** listen port: job creation + detailed status. Bound to `127.0.0.1` only; never tunnel it |
| `VOLUNTEER_DATA` | `./data` next to `server.mjs` | state directory (`state.json` + `results.jsonl`) |
| `VOLUNTEER_FILES` | `./files` next to `server.mjs` | the ONLY directory job files are read from |
| `VOLUNTEER_SPOTCHECK` | 0.1 | fraction of matches double-checked by a second device |
| `VOLUNTEER_LEASE_MS` | 900000 (15 min) | match lease timeout; expired leases are re-issued |
| `VOLUNTEER_DEVICE_CAP` | 400 | max submitted results per device per job |
| `VOLUNTEER_SEED_CAP` | 400 | max seeds per job |
| `VOLUNTEER_MAX_GAMES` | 13600 | max games per job = seeds × variants (incl. mirror) × 2 |
| `VOLUNTEER_MAX_BODY` | 1048576 (1 MB) | request body size limit; larger bodies get 413 |
| `VOLUNTEER_IP_DEVICE_PER_HOUR` | 10 | max device IDs issued per IP per hour |
| `VOLUNTEER_IP_RESULTS_PER_HOUR` | 2000 | max result posts per IP per hour |
| `VOLUNTEER_BUNDLE_URL` | `/bench/vs-browser.js` | where the page loads the server's own `vs-browser.js` |
| `VOLUNTEER_PROXY` | unset | how the client IP is determined: unset = socket address; `cloudflare` = `CF-Connecting-IP`; `xff` = last `X-Forwarded-For` entry (see below) |

**Two ports, on purpose.** The server listens on a **public** port and a separate
**admin** port. The tunnel connects to the public port only. Job creation and the
detailed status exist **only on the admin port**, which is bound to `127.0.0.1`
and is never tunnelled. This split exists because behind a tunnel (the owner's
setup uses `cloudflared`) *every* connection arrives from `127.0.0.1` at the TCP
level — so a rule like "job creation is allowed from loopback" would silently
allow it from the whole internet. The public port therefore has no admin routes
at all, and **no "source is loopback ⇒ admin" judgment is used anywhere**.

**About `VOLUNTEER_PROXY`:** the client IP is used for the per-IP rate limits and
the different-IP spot-check rule. Behind `cloudflared` the socket address is
always loopback, so the real IP must come from a header — but the *first*
`X-Forwarded-For` entry is client-controlled (Cloudflare appends the real IP; it
never strips one the client supplied), so it is never used. With
`VOLUNTEER_PROXY=cloudflare` the server uses `CF-Connecting-IP`, which
Cloudflare always overwrites, so a client cannot name its own IP. With
`VOLUNTEER_PROXY=xff` (a generic trusted proxy) it uses the **last**
`X-Forwarded-For` entry — the one that proxy appended. Unset (direct exposure),
the socket address is used and forwarding headers are ignored.

## Job model

Jobs are created **only on the admin port** (`POST /api/jobs` there) or via the
`--add-job` CLI. The admin port is bound to `127.0.0.1` only and is never
tunnelled; the public port does not have the route at all (404 for everyone,
whatever headers they send). (Approved jobs from GitHub Issues reach the queue
through local tooling in a later PR — never directly from the internet.)

```json
{ "commit": "390127a",
  "variants": [{ "cashAt": 999 }, { "breakLow": 800 }],
  "tree_b": {},
  "seeds": 100, "firstSeed": 1,
  "iters": 400, "pps": 4, "maxf": 108000,
  "bundleRef": { "butter": "butter-390127a.js" } }
```

- `variants` is 1..16 `tree_a` objects. A **`{}` mirror-control variant is always
  appended automatically** (last). Jobs over the seed/game caps are rejected with
  a clear 400 error.
- Matches: for each variant, each seed is played twice with sides swapped (same
  as `bench/match.mjs`). Match ids look like `v<variant>/s<seed>/<A|B>`, where the
  letter is the side the *candidate* plays.
- `bundleRef.butter` is the **only** code a job may choose, and only as a plain
  file name inside `VOLUNTEER_FILES`: absolute paths, `..` and path separators
  are rejected, and the path is verified to stay inside the directory *after*
  resolving symlinks (`fs.realpathSync`), so a symlink inside the directory
  cannot point outside it either.
  There is **no URL fetching**. Any other `bundleRef` key (e.g. an attempt to set
  `baseline`, `room` or the browser `bundle`) is rejected with 400:
  `baseline.js` / `room.json` are the fixed files above, and `vs-browser.js` /
  `runner.js` are served by this server from the repo's `bench/browser/`.

## API

| method & path | who | purpose |
|---|---|---|
| `GET /health` | both ports | liveness + job count |
| `POST /api/device` | public, rate-limited | obtain a server-issued device ID (random, persisted) |
| `POST /api/jobs` | **admin port only** | create a job (above); the route does not exist on the public port |
| `GET /api/jobs` | both ports | status of all jobs (detailed on the admin port, counts-only on public) |
| `GET /api/jobs/:id/status` | both ports | per-job status (below); per-device detail only on the admin port |
| `GET /api/jobs/:id/next?deviceId=X` | issued devices | lease the next match (204 = none available) |
| `POST /api/jobs/:id/results` | issued devices, rate-limited | post a result: `{ deviceId, matchId, result, raw? }` |
| `GET /api/jobs/:id/results` | public | all completed raw records (MATCH_RAW shape, plus `verified`) |
| `GET /api/files/<sha256>` | public | a job file by content hash, `Cache-Control: immutable` (1 year) |
| `GET /bench/vs-browser.js`, `GET /bench/runner.js` | public | the server's own browser bundle files |

Devices are anonymous but **server-issued**: a client first calls
`POST /api/device`, keeps the returned ID (e.g. in localStorage) and sends it
with every request. Self-invented IDs are rejected with 403.

The leased match payload follows what `runner.js` consumes (compare
`bench/browser/demo.html`), except files travel **by hash** — the page fetches
each file once from `fileUrls` and posts the texts to the worker, instead of
every match carrying ~900 KB of `butter.js`:

```json
{ "jobId": "...", "matchId": "v0/s1/A", "seed": 1, "candIsA": true, "mirror": false,
  "task": { "files": { "butter.js": "<sha256>", "baseline.js": "<sha256>", "room.json": "<sha256>" },
            "fileUrls": { "butter.js": "/api/files/<sha256>", "...": "..." },
            "bundle": "/bench/vs-browser.js",
            "env": { "BUTTER_JS_A": "/x/butter.js", "BUTTER_JS_B": "/x/baseline.js",
                     "ITERS": "400", "PPS": "4", "MAXF": "108000",
                     "TREE_A": "{\"cashAt\":999}", "TREE_B": "{}" },
            "argv": ["node", "vs", "/x/room.json", "butter", "butter", "1", "1"] } }
```

Note there is deliberately **no spot-check flag** in this response (see Trust rules).

`result` is the JSON object `vs.mjs` prints for one game
(`{ seed, winner, frames, A, B }`, with `breaks` carrying `lvl/lines/h/hPre/pend`).
`raw` is optional: if omitted, the server builds the MATCH_RAW record
(`{ seed, candIsA, winner, A, B }`) from `result` plus the match's side assignment.

Status reports totals, per-variant progress, the spot-check rate so far
(verified spot-checks / completed matches), the mismatch count, discarded-by-flag
count, and the mirror status (`pending | pass | fail`). **Public status shows
device counts only** (number of devices, total submitted/accepted); the
per-device breakdown is returned only on the admin port (or read from the
state file by local tooling).

## Trust rules

Anyone can open the page and help, so results are not trusted blindly:

1. **Spot-checks, unpredictable.** A fraction of matches (default 10%) must be
   played by **two different devices**. Which matches are chosen is decided by
   `HMAC(per-job secret, matchId)` — the secret never leaves the server and the
   `next` response never reveals the designation, so a device cannot behave
   honestly only on checked matches. The first result is held; the match
   completes only when the second result agrees on the deterministic projection
   (winner, frames, and per-side pieces/app/apm/topB2B plus every break's
   `lvl/lines/h/hPre/pend`).
2. **Different IP for the second result.** The second device for a spot-check
   must connect from a different IP than the first (held matches are not offered
   to same-IP devices, and same-IP second posts are rejected), so one person
   cannot trivially play both sides of a check by renaming a device.
3. **Mismatch rule.** If the two results disagree, **both are discarded**, the
   match is re-queued, the mismatch is counted — and **both devices are flagged:
   every other not-yet-verified result they contributed to this job (accepted
   single-source results and held spot-check submissions) is discarded and its
   match re-queued.** Verified (spot-checked) results are never discarded.
4. **Per-device cap.** A device can submit at most `VOLUNTEER_DEVICE_CAP` results
   per job; beyond that it gets no more leases and its posts are refused.
5. **Per-IP rate limits.** Device issuance and result posts are limited per IP
   per hour (`VOLUNTEER_IP_DEVICE_PER_HOUR` / `VOLUNTEER_IP_RESULTS_PER_HOUR`).
6. **Mirror control.** The automatic `{}` variant plays the candidate build
   against the baseline with no weight overrides, so every game must be a draw.
   **If any mirror game is decided, the whole job is marked INVALID** with the
   reason recorded, and no further results are accepted. (This is the check that
   would have caught the 2026-12-09 breakRen-refund bug automatically.)
7. **Leases.** A leased match is not offered to another device until the lease
   expires; expired leases are re-issued automatically, so a closed browser tab
   never blocks a job.
8. **Body limit.** Request bodies over `VOLUNTEER_MAX_BODY` (default 1 MB) are
   refused with 413.

Note (from the request): Node and browser runs of the same seed can differ, so a
comparison (paired job) must never mix Node and browser results. This queue only
ever distributes browser matches.

## Persistence

- `results.jsonl` — every accepted submission's raw record is **appended**
  (one JSON line) as it arrives; nothing is ever rewritten.
- `state.json` — only job/match metadata: variants, leases, submission
  projections and the line numbers of their raw records in `results.jsonl`,
  issued device IDs, and counters. It is rewritten atomically (tmp + rename)
  **at most about once per second** (writes are coalesced), plus a flush on
  SIGTERM/SIGINT.

Restarting the server resumes every job mid-flight; the files a job references
are re-read from `VOLUNTEER_FILES` and re-registered under their hashes (if a
file's content changed, its hash changes, so the job's old hash simply stops
resolving instead of serving different content).
