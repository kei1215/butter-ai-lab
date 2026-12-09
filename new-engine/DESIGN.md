# New engine — design (2026-12-09, Muse)

A from-scratch versus-Tetris AI in the same external-AI package shape as Butter
(`LocalExternalAI.register({ id, label, async create(files) })`), so the bench can run it as the
candidate with `CAND=new-engine/dist/new-engine.js node bench/match.mjs` and the app can load it
unchanged. All code here is original; no code from other AIs (Cold Clear, MisaMino, …) or from the
TETR.IO client is used. Shapes and wall-kick tables are the standard SRS+ *rules data* (the same
geometry the game itself enforces), transcribed into this project's own coordinate system.

## Verified harness contract (read from `bench/vs.mjs` / `bench/match.mjs`, 2026-12-09)

- `match.mjs` spawns `vs.mjs` per game; each side's bundle is loaded in a fresh `node:vm` context
  exposing only `LocalExternalAI`, `WebAssembly`, `performance`, `console`, `atob`,
  `TextDecoder/Encoder`, timers. The context gets `__ITERS` (env `ITERS`, default 400) and
  `__BUTTER_OVR` (that side's `TREE_*` JSON). `Math.random` is replaced by a seeded PRNG and
  `Date.now()` is pinned — move choice must not depend on either.
- The instance is `defs[process.env.BUTTER_ID || "va-tree-v3"].create({}, {})`, so this package
  registers id **`va-tree-v3`** for a true drop-in (the bench workflow never sets `BUTTER_ID`).
- Per move the harness runs `job = instance.begin(input)`, then `while (!job.step(50));` and takes
  `job.result()`. There is no external timeout: `step()` must self-limit and eventually return
  `true`. Think time is measured by the harness and reported per side as `msPerPiece`
  (the built-in speed measure; 10 PPS needs average ≤ 100 ms, and the max matters too).
- `begin(input)`:
  - `board`: 40 rows × 10, **`board[0]` is the bottom row**; a filled cell is the string `"G"`
    (garbage is indistinguishable from blocks except structurally), empty is `null`.
  - `current`, `hold`: lowercase piece letters; `hold` may be `null`.
  - `queue`: up to 13 upcoming pieces.
  - `b2b`, `combo`: display counts — `0` means no chain; `n ≥ 1` means a chain of length `n`.
  - `incoming`: array of pending garbage chunk sizes (one entry per chunk).
  - spread from the harness's `extra`: `rules {charging, chargeAt, chargeBase, pcAttack, pcB2B}`,
    `opponent {height, incoming, b2b, combo}`, `visibleHeight` (20), `gravity` (0), plus
    `butter: "normal"`.
- `result()` → `{ piece, usedHold, cells, spin }`; `cells` are the 4 final `[x, y]` with **y from
  the bottom**; `spin` is 0 none / 1 mini / 2 full T-spin (advisory — the game judges the spin
  itself from the executed keys).
- Move execution: the harness BFS-searches a key sequence (actions: left, right, rotate CW/CCW/
  180, soft-drop-to-ground) over SRS+ kicks to reach the returned cells. If no path exists it
  counts a `miss` and hard-drops at spawn. So every returned placement must be reachable under
  exactly that movement model (see Move generation — this engine mirrors it).
- Rules (`bench/room.json`, TETRA LEAGUE): 10×40, SRS+ kicks, 180 allowed, 7-bag, hold,
  `spinbonuses: all-mini+` (non-T spins count as mini and keep B2B), B2B charging
  (`chargeAt 4`, `chargeBase 3`), perfect clear sends `pcAttack 5` and B2B +1, garbage cap 8,
  combo table "multiplier", combo blocking, ~0 gravity in the bench.

## Board representation

- 40 rows in a `Uint32Array(40)`; `rows[y]` is a 10-bit mask of row `y`, **y = 0 is the bottom**.
  Line clear = drop full (`0x3FF`) rows and compact. Copying a board is a 40-word copy.
- Column heights, holes etc. are derived per evaluation with an early-exit top-down scan
  (boards in play are usually ≤ 25 high).

## Move generation (original code, harness-faithful)

- Piece geometry: the 4 SRS rotation states per piece as cell offsets in bottom-first
  coordinates (generated in `src/pieces.js` from the spawn orientation by the SRS rotation
  rules, then tabulated). Wall kicks: the standard SRS+ kick tables (JLSTZ and I), converted to
  bottom-first coordinates, tried in the standard order — the base (0,0) test first, then the
  table — exactly like the harness's `rot()`.
- Reachability: BFS over states `(x, y, rot)` starting at the spawn state (anchor x = 3, or 4
  for O; anchor y starts just above the visible field and is raised until the state is legal),
  with the harness's transitions: left, right, rotate CW/CCW/180 (kick-resolved, first fitting
  kick wins), and soft-drop (teleport to the grounded state in the same column/rotation). Every
  visited state's straight-drop landing is a candidate placement; placements are deduplicated
  by their cell set. Because the transition set and kick order mirror the harness's own BFS,
  every placement this generator emits is reachable by the harness (target: `miss = 0`).
  O never rotates.
- Spin classification of a landing (used for attack accounting; the game re-judges):
  - T piece: corner rule around the T junction (always anchor + (1, −1) in our offsets): ≥ 3 of
    the 4 diagonal corners filled (walls/floor count as filled) → spin; both front corners (the
    side the nub points to) filled → full (2), otherwise mini (1).
  - Other pieces: immobility — the landed piece can move neither left, right, nor up → mini (1).
  Known approximation: geometry-based classification cannot see whether the harness's chosen
  key path *ends* with a rotation; a position that can also be entered by a pure slide may be
  credited as a spin in our accounting when the game does not award one (and vice versa). This
  only skews evaluation slightly; it never produces an illegal move.

## Attack accounting (TETRA LEAGUE table, for evaluation)

- Plain clears: single 0, double 1, triple 2, quad 4.
- Spins (`all-mini+`): full T-spin 2/4/6 (single/double/triple); mini (any piece) 1/2/2.
- A tetris or spin clear while a B2B chain is active sends +1.
- Combo: consecutive-clear bonus ≈ ⌊max(0, comboCount − 1) / 2⌋ (multiplier table, approximate).
- Perfect clear: +`pcAttack` (5) and chain +`pcB2B` (1).
- **Surge (charging)**: if the chain is ≥ `chargeAt` (4) and a *plain* (non-B2B) clear breaks it,
  the released surge `chain − chargeAt + chargeBase` (= chain − 1) is added to that clear's
  attack, and the chain ends.
- Cancellation: attack first cancels pending `incoming`; only the remainder is sent. Garbage
  tanks (rises) on non-clearing placements, so a non-clearing move is evaluated against the
  danger of `stack height + incoming`.

## Evaluation (original weights, hand-set, tunable)

Node score = accumulated move rewards + leaf board evaluation.

Move rewards:
- net attack sent (after cancellation) × `atk`;
- B2B-keeping clear: bonus growing with chain level (`chainKeep`) — the chain is an asset;
- breaking the chain with a plain clear below `chargeAt`: penalty (`breakPenalty`) — it throws
  the chain away for nothing; breaking at ≥ `chargeAt` releases the surge (counted as attack)
  but still forfeits the chain asset (smaller penalty);
- combo continuation: small bonus;
- perfect clear: the +5 attack plus a flat `pcBonus`.

Leaf board features:
- aggregate height and max height (max-height term is superlinear — survival pressure);
- holes (empty cells under blocks) and covered depth (extra blocks above a hole);
- bumpiness (sum of |Δheight| between neighbouring columns);
- wells: squared well depths, with a discount for the single deepest well (a Tetris well is an
  asset; scattered wells are a liability);
- T-slot potential: count of T-spin-double/single shaped slots (approximation: a 1-wide notch
  whose mouth is covered on the T's front-corner side — see `eval.js`);
- I-dependency: surface parity breaks (adjacent height differences with odd parity are hard to
  fill without an I);
- survival: danger = (root: post-move stack height + uncancelled incoming; deeper nodes: stack
  height) — penalty grows quadratically past a threshold;
- death: a board whose stack reaches the top rows is penalised near- terminally.

## B2B policy (owner's rule, TASKS §0)

- Keep charging: the chain-asset term makes keeping B2B attractive at every level, and breaking
  below `chargeAt` is always penalised — there is **no** "cash because the opponent looks
  killable" term anywhere. Opponent information is used only defensively (danger assessment).
- Breaking is chosen only when the search values it: when survival pressure (height +
  incoming) makes any clear worth more than the chain, or when the surge is genuinely large.
  A purposeful-cash threshold exists in the accounting only through the surge value itself;
  the default weights keep the chain unless the numbers say otherwise. (The owner's preference
  is the default; the request notes strength may be prioritised if reported — deviations will
  be reported, per `reports/2026-12-09-new-ai-from-scratch-claude.md` §6.)

## Search

- Beam search over placements. Root branches: current piece, and hold piece (or `queue[0]` if
  hold is empty — the queue then shifts by one). Each node expands all placements of its piece;
  children are scored by accumulated reward + leaf evaluation and pruned to `beamWidth`.
- Depth = number of pieces looked ahead (default 4, bounded by the visible queue).
- **Time-boxed, anytime**: the budget (default 55 ms, `budgetMs`) is checked inside the
  expansion loop; the best root move of the deepest *completed* level is kept, so `step()`
  always has a legal answer. A node-count cap (`maxNodes`) bounds worst cases on slow devices.
  This is what makes the same build usable at 5 PPS (floor) and 10 PPS (target: average
  `msPerPiece` ≤ 100 ms with the default budget ≈ 55 ms + harness overhead).
- Deterministic: no `Math.random`, no wall-clock dates; ties break by generation order.
  (`performance.now()` is used only for the budget cutoff, so search *depth* can vary with
  machine speed — the same caveat Butter has with its iteration budget across environments.)

## Incoming-garbage simulation

- Root node: the pending `incoming` chunks are part of the state. A clearing move cancels from
  the pending total; a non-clearing move is scored with the danger term above (the garbage will
  rise under the current stack). Explicitly *applying* hypothesised garbage rows (hole column
  aligned against the current well) inside deeper nodes is planned for M3; phase 1 uses the
  danger-term proxy, which already makes the engine dig/cancel instead of stacking over
  pending garbage.

## Perfect clears

- Phase 1: a placement that empties the board gets its true attack (+5, chain +1) plus
  `pcBonus`, so the beam finds PCs when they are on the main line.
- M3 adds a dedicated solver pass: when the stack is low (≤ 6 rows), a memoised DFS over the
  visible queue looks for a line that empties the board, inside the same time budget; a found
  PC line outranks the beam's choice.

## Speed plan (10 PPS target)

- Bitboard ops only in the inner loop; boards copied as typed arrays; placements generated once
  per (board, piece) expansion with allocation kept flat (reused buffers where hot).
- Budget object per move: default cap ≈ 55 ms; if a move overruns, the next move's budget is
  trimmed (no banking). `msPerPiece` from the bench verifies the pace on every run.
- If JS cannot hold the pace/strength tradeoff on modest hardware, phase 2 can port the hot
  loop (move generation + evaluation) to Rust/WASM behind this same package entry — the
  package format already allows WASM embedded as base64 in the single JS file.

## Configuration

`create()` reads `globalThis.__BUTTER_OVR` (the harness's per-side override JSON, i.e. `TREE_A`
for the candidate) and merges known keys over the defaults: `budgetMs`, `beamWidth`, `depth`,
`maxNodes`, and every weight by name. Unknown keys are ignored. This makes bench experiments
one-liners: `TREE_A='{"beamWidth":60,"holes":-40}' CAND=… node bench/match.mjs 20`.
(`__ITERS` is ignored — the search is time-boxed, not iteration-boxed.)

## Roadmap (measurable milestones)

- **M0** package skeleton + legal-move smoke: games complete, candidate `miss = 0`,
  `noMove = 0`. ← phase 1
- **M1** heuristic eval + shallow beam + hold: full games vs baseline, first win-rate number
  (20 seeds on the Mac), `msPerPiece` reported. ← phase 1
- **M2** tuning loop: weights / beam width / depth / budget experiments at 4–20 seeds
  (`EXPERIMENTS.md`), then a 20-seed report in `reports/`.
- **M3** explicit garbage simulation in deeper nodes + PC solver pass + T-slot refinement;
  20-seed re-check.
- **M4** 100-seed confirmation on GitHub Actions when a 20-seed result suggests real strength
  (pass line: > 55% at 100 seeds); speed hardening for a verified 10 PPS.

## Addendum (2026-12-09, after the first benches)

Two interface facts learned empirically, both now baked into the code:

1. **Spawn band.** The falling piece spawns at the top of the 20-row visible
   field, not above the 40-row board. The harness path-finder starts its BFS
   at the piece's current position; the start anchor row (bottom-first) is
   20, 21 or 22 depending on how far the piece fell before the route runs
   (ground truth from a patched harness: start rows 17–19 top-first).
   `placements()` therefore intersects the reachable sets of all three
   starts (single BFS when the stack is ≤ 16 high and the starts are
   equivalent). Starting the BFS too high admits fly-over placements the
   real path-finder cannot execute; those returns are scored as "miss".
2. **Spin judging.** The game awards a spin only when the piece's last
   movement before locking was a rotation. Move generation tracks, per BFS
   state, whether the last shift/rotate action was a rotation and only then
   applies the corner/immobility classification; non-T pieces are not
   spin-classified at all (their spin clears are worth 1–2 attack, and the
   geometric test massively over-counts).
