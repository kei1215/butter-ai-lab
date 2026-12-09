# Experiments log — new engine

All runs on the owner's Mac mini (arm64, Node 26) at standard bench conditions
(ITERS=400, PPS=4, MAXF=108000) against `bench/baseline.js`, unless noted.
Config overrides go through `TREE_A` (merged over the engine defaults).
Win rates at 4–20 seeds are noisy (±8% or more); treat them as steering
signals, not verdicts. The verdict run is 100 seeds (owner milestone).

Defaults (v0): budgetMs 55, beamWidth 40, depth 4, maxNodes 30000;
weights as in `src/eval.js` DEFAULT_CONFIG.

| # | date | change vs previous | seeds | win rate | decided | cand APP | msPerPiece avg (max) | notes |
|---|------|--------------------|-------|----------|---------|----------|----------------------|-------|
| 0 | 2026-12-09 | v0 defaults, first smoke | 2 | 0.000 | 4 | 0.326 | ~62 (63) | miss 0, noMove 0 in all games. Dies fast (32–77 pieces), topB2B ≈ 0.5 — stacking/survival weak, chains never build. |
| 1 | 2026-12-09 | v0 defaults, 4 seeds (phase-1 headline) | 4 | 0.125 | 8 | 0.370 | 63.5 (65.4) | miss 0, noMove 0. Survives only 36–144 pieces; topB2B ≈ 0.5–1. |
| — | 2026-12-09 | Diagnostic: NOGARB=1 (no garbage delivered) | 4 | 1.000 | 8 | 0.220 | — | **Solo stacking/survival is fine** — wins all 8 by outliving Butter. The versus weakness is purely garbage pressure: digging + cancelling tempo. |
| — | 2026-12-09 | Diagnostic: LOCKLOG trace, seed 1 | — | — | — | — | — | Only 1 line cleared in the first 17 pieces; death at locks 24–31 as garbage floods 8→18 rows while the candidate clears ~nothing. |
| 2 | 2026-12-09 | E1: depth 6, beam 80, budget 160ms | 4 | 0.000 | 8 | 0.469 | 172.6 | Search is budget-bound (uses the whole budget every move). APP up, survival not. |
| 3 | 2026-12-09 | E2: dig weights (holes −60, cover −12, dangerAt 14, dangerW −3) | 4 | 0.125 | 8 | 0.441 | 62.7 | pieces 100 — slightly longer survival. |
| 4 | 2026-12-09 | E3: E1 + atk 140 | 4 | 0.125 | 8 | 0.421 | 172.8 | No gain from valuing attack more. |
| 5 | 2026-12-09 | Code: well bonus, line-clear reward, bumpiness excludes well edges. E4 = defaults | 4 | 0.000 | 8 | 0.328 | 65.2 | Worse at shallow depth (pieces 45). |
| 6 | 2026-12-09 | E5: same code, depth 6 / beam 64 / budget 90 | 4 | 0.125 | 8 | 0.504 | 101.0 | pieces 90. |
| 7 | 2026-12-09 | E6: E5 + tslot 0 | 10 | 0.100 | 20 | 0.374 | 104.4 | 10-seed numbers contradict the 4-seed ones — seed noise dominates at this strength. |
| 8 | 2026-12-09 | E7: E6 + structure weights (bump −9, aggH −6, wellBonus 14, lineClear 20, holes −50, cover −10) | 10 | 0.050 | 20 | 0.326 | 104.8 | Weight fiddling is noise-dominated; stopped blind tuning. |
| — | 2026-12-09 | Diagnostic: solo test (140 pieces, no opponent) | — | — | — | — | — | 33 of 48 clears classified as "spins" → **spin accounting bug**: the immobility test over-counts; the search was chasing phantom attack. Also 0 tetrises: pure downstack style. |
| — | 2026-12-09 | Fix: non-T pieces no longer spin-classified; row/column transition features added | — | — | — | — | — | Solo: board 2 rows high after 140 pieces (surface much cleaner), accounting APP 0.521. |
| — | 2026-12-09 | Diagnostic: position probes | — | — | — | — | — | Engine takes a tetris when one is set up (probe 1 ✓), but from empty it builds a 7-wide downstack, not a tetris well (probe 2): the beam prunes well-building lines before the payoff lands (horizon trap). |
| — | 2026-12-09 | Fix: spin classification gated on "last action was a rotation" (BFS path tracking) | — | — | — | — | — | Solo fake T-spins 14 → 6. Correctness beat every weight change. |
| 9 | 2026-12-09 | E9: deep config (depth 6, beam 64, budget 90, maxNodes 80000) | 10 | 0.250 | 20 | 0.486 | 103.5 | pieces 117 — best 10-seed result. |
| 10 | 2026-12-09 | E10: defaults with all fixes | 10 | 0.200 | 20 | 0.452 | 66.1 | pieces 95. |
| 11 | 2026-12-09 | E11: E9 + defense (atkCancel 60, dangerAt 15, dangerW −2.6) | 10 | 0.150 | 20 | 0.424 | 103.5 | Worse. |
| 12 | 2026-12-09 | E9 config at 20 seeds | 20 | 0.125 | 40 | 0.431 | 103.9 | The 10-seed 0.250 did not hold. **miss = 2** appeared (high-stack endgames) → reachability investigation below. |
| — | 2026-12-09 | Miss investigation | — | — | — | — | — | Kick tables verified identical to the game's SRS+ set (`test/kick-check.mjs`). A replica of the harness path-finder over 5,760 dumped moves found nothing (wrong start height). A patched harness (test-only copy) logged the truth: route-time `location[1]` ≈ 21.8–22.0 — the piece spawns at the top of the 20-row visible field — and path() start rows 17–19 (top-first), i.e. anchor 20/21/22 bottom-first depending on fall distance. First fix attempts (start 21; 21∩22) made misses worse (up to 14): with an obstructed spawn band the generator returned nothing and the search's last-resort fallback fired with unexecutable cells. Final fix: emit only placements reachable from **all three starts {20, 21, 22}** (single BFS when the stack is ≤ 16), plus a straight-drop fallback placement inside the generator. Also: hold moves discounted (`holdRisk` 30) while garbage is pending, since the held piece's route runs a frame later. |
| 13 | 2026-12-09 | Validation, deep config, seeds 1–20 | 20 | 0.125 | 40 | 0.391 | 103.6 | **miss 0, noMove 0.** |
| 14 | 2026-12-09 | Validation, deep config, seeds 21–40 | 20 | 0.125 | 40 | 0.426 | 103.6 | **miss 0, noMove 0.** pieces 86. |
| 15 | 2026-12-09 | Validation, defaults, seeds 21–40 | 20 | 0.125 | 40 | 0.372 | 67.8 | **miss 0, noMove 0.** |

## Where it stands (2026-12-09, end of phase 1)

- **Best configuration so far:** `{depth:6, beamWidth:64, budgetMs:90, maxNodes:80000}`
  via `TREE_A` — win rate **0.125 over 40 seeds** (10/80 games), APP ≈ 0.41,
  miss 0 / noMove 0 across all 80 validation games. msPerPiece ≈ 104 under
  the bench's 10-way parallelism (budget-check overshoot; ≈ 15 PPS pace at
  the default config's 62–68 ms). Still far from the 55% pass line — this is
  a working foundation, not a contender yet.
- The engine's style is downstack-heavy (singles/doubles, few tetrises,
  topB2B ≈ 1). It survives indefinitely without garbage (NOGARB 8/8) but
  loses the attack-tempo race against Butter (APP 0.83).
- Biggest wins so far were **correctness fixes**, not weights: spin
  accounting (twice), spawn-band reachability.

## Phase-2 directions

1. **Speed**: profile movegen/eval; the goal is depth 6–7 with beam ≥ 64
   inside a true 100 ms budget (10 PPS) without overshoot.
2. **Attack tempo**: value tetris-readiness / T-spin setups explicitly so
   the beam stops pruning the setup lines (the horizon trap from probe 2);
   consider a two-ply "setup → cash" bonus.
3. **Pressure play**: when garbage is pending, prefer cancelling clears and
   dig lines over stacking; revisit the danger model with the corrected
   accounting.
4. Only then: the 100-seed milestone run (owner reviews the phase-1 report
   first, per the work order).

---

# Phase 2 (2026-12-09) — attack tempo, digging, speed

Base for all phase-2 rows is the phase-1 deep config
`{depth:6, beamWidth:64, budgetMs:90, maxNodes:80000}` via `TREE_A`, plus the
rows above it in this table. Same-day reproduction of that base at 10 seeds:
win 0.100, APP 0.359, topB2B 0.7 (phase 1's 20-seed reference: 0.125 on both
seed blocks 1–20 and 21–40).

| # | change vs previous | seeds | win rate | cand APP | topB2B | msPerPiece avg (worst game) | notes |
|---|--------------------|-------|----------|----------|--------|------------------------------|-------|
| 16 | Speed: allocation-free legality test + integer BFS keys in movegen (verified: identical placement sets on 2,100 board/piece comparisons); deadline checked every expansion in search | 10 | 0.250 | 0.526 | 0.9 | 90.7 (92.6) | Budget overshoot gone (~104 → ~91 under load). Same placements, cheaper: the win-rate gain is deeper effective search per ms. miss 0. |
| 17 | + A1 `tetrisPotW` 45: leaf credit per row an I in the best well column would clear now (0–4), gated by an I being placeable within 2 plies or from hold | 10 | 0.250 | 0.515 | 1.3 | 90.3 (91.8) | Win-rate neutral, charging up (topB2B 0.9 → 1.3). Kept. Probe: at 45 the term does not yet change the first-14-pieces build; it pays off mid-game. |
| — | Diagnostic: solo 140 pieces (pre-A2) | — | — | 0.414 | — | — | **43 singles, 4 doubles, 1 tetris.** Singles were tempo-free in the reward (lineClear + height relief), so the engine farmed them and never built. Versus attack totals over 20 games: candidate 1,223 lines vs baseline 1,879. |
| 18 | + A2 `singlePenalty` 35 (plain single clear) | 20 | 0.275 | 0.539 | 1.4 | 90.8 (92.5) | Solo: singles 43 → 18, doubles 4 → 13, APP 0.479. Kept. |
| 19 | A2 variant: `singlePenalty` 60 | 20 | 0.250 | 0.532 | 1.4 | 90.5 (92.7) | No better than 35; kept 35. |
| 20 | + `doublePenalty` 15 | 20 | 0.225 | 0.522 | 1.4 | 90.7 (92.4) | Rejected — knob stays in the config at 0. |
| 21 | C1 `tankSim` 1: non-clearing root children get the real post-tank board (guessed hole column) for deeper plies | 20 | 0.175 | 0.452 | 1.0 | 89.0 (91.9) | Rejected. Root cause found: `holeStats` priced the garbage hole itself as a buried hole with the whole stack as cover, so every post-tank board looked catastrophic and the engine panic-cleared. |
| 22 | C0: garbage-aware hole counting (`holeStats` ignores the bottom garbage region; cover counts only in the player's own stack) | 20 | 0.275 | 0.510 | 1.2 | 90.6 (91.8) | Win-rate neutral vs #18 but the eval is now sane on tanked boards — a correctness fix, kept. With `tankSim` on top: 0.200 — tankSim stays off (guessed hole column poisons deeper plies). |
| 23 | Depth 7 / beam 48 (same budget) | 20 | 0.350 | 0.545 | 1.3 | 90.6 (94.4) | The extra ply beats a wider shallow beam against the horizon trap, at the same ms. Kept. |
| 24 | + C2 `digW` 18: pressure-scaled penalty per filled cell capping the garbage hole (topmost garbage row's hole column) | 20 | 0.375 | 0.581 | 1.5 | 90.6 (91.8) | Pieces/game 126 — longest survival yet. Kept. |
| 25 | C2 variant: `digW` 30 | 20 | 0.375 | 0.540 | 1.1 | 90.5 (91.8) | Same wins, worse APP/survival, miss 1. Kept 18. |
| 26 | **Confirmation of #24 config on seeds 21–40** | 20 | 0.350 | 0.564 | 1.4 | 90.6 (91.7) | miss 0. Combined 40 seeds: **0.363 (29/80)**, APP ≈ 0.57. |
| 27 | Winning config baked into `DEFAULT_CONFIG`; package defaults, no `TREE_A` | 10 | 0.450 | 0.600 | 1.4 | 90.7 (91.5) | Sanity check of the defaults path (10 seeds is noisy; the confirmed numbers are #24/#26). miss 0, pieces 154. |

## Where it stands (2026-12-09, end of phase 2)

- **Best configuration is now the engine default:**
  `{depth:7, beamWidth:48, budgetMs:90, maxNodes:80000, tetrisPotW:45,
  singlePenalty:35, digW:18}` on top of the speed fixes and garbage-aware
  hole counting. Win rate **0.363 over 40 seeds** (0.375 + 0.350 on the two
  blocks), up from phase 1's 0.125. APP ≈ 0.57 vs baseline ≈ 0.86,
  topB2B ≈ 1.4–1.5, msPerPiece ≈ 91 avg / ≤ 94 worst game under 10-way
  parallel load — inside the 100 ms (10 PPS) budget, miss 0 throughout.
- What worked, in order of impact: not rewarding plain singles (tempo),
  depth 7 over beam width (horizon), dig-toward-the-hole pressure play,
  and the two correctness fixes (budget accounting, garbage hole pricing).
- Still the same core gap: attack volume. The engine cashes too few
  tetrises/T-spins per game (break avg level ≈ 1.2–1.3), so chains stay
  short (topB2B ≈ 1.5) and APP stays ~0.3 below Butter.

## Phase-3 directions

1. **Tetris/T-spin frequency**: partial credit in `tetrisPot` for
   near-complete wells (rows at 8–9 filled with the gap in the well
   column), and gate a larger T-slot bonus by T availability (tSoon) —
   the setup gradient is still too flat early.
2. **Leaf cash-in lookahead**: for beam survivors, add the best next-piece
   move reward at a discount — credits cashable tetrises/T-spins/digs at
   every depth, not just inside the remaining plies.
3. **Chain asset**: once chains actually build, value a live chain's
   stored surge in the leaf (today `chainKeep` only pays at clear time).
4. **More depth**: port movegen/eval hot loops to WASM behind the same
   package if depth 8–9 is needed inside 100 ms.
5. The 100-seed milestone when 20-seed numbers approach ~0.45.

---

# Phase 3 (2026-12-09) — attack volume

Attack composition is measured from the raw per-game records (`cat` =
attack lines by category per game; candidate plays ~105 pieces/game, the
same game length as baseline). Phase-3 starting point (row 28): the
candidate already out-tetrises Butter per piece (quad 0.296 vs 0.138
lines/piece) — **the attack gap is T-spins (tfull 0.098 vs 0.442/piece,
~4.5x) and other spins (0.015 vs 0.122)**, not tetrises. Plain lines are
identical (0.190 vs 0.191).

| # | change vs previous | seeds | win rate | cand APP | topB2B | msPerPiece avg | notes |
|---|--------------------|-------|----------|----------|--------|----------------|-------|
| 28 | Phase-3 baseline measurement (phase-2 endpoint defaults), block 1 | 20 (1–20) | 0.350 | 0.567 | 1.35 | 90.7 | Attack lines/game: quad 31.1, tfull 10.3, tmini 0.2, other 1.6, plain 20.0. miss 0. (Phase 2 measured the same config at 0.375/0.350 on the two blocks.) |
| 29 | WS1: T-spin economy — slot quality (simulated clear lines + post-spin hole discount) gated by T availability (`tspinPotW` 40, `tSoon` plumbing) | 20 (1–20) | 0.325 | 0.544 | 1.45 | 90.7 | tfull 9.8/game — **T-spin frequency did not move**; tShare 0.172 → 0.193 only because total attack fell. |
| — | WS1 variant: `tspinPotW` 80 | 20 (1–20) | 0.250 | 0.575 | 1.48 | 90.7 | tfull 11.1/game (noise-level up), win rate down — chasing slots costs stack quality. Rejected; `tspinPotW` shelved at 0 (code + `tSoon` plumbing kept). Conclusion: eval-side slot bonuses do not create T-spins at depth 7; the engine cashes spins that appear inside the horizon but does not build slots, and a bigger bonus only distorts stacking. |
| 30 | WS2: partial credit in `tetrisPot` (rows missing 1/2 cells score 0.5/0.25) + `potFloor` 0.35 standing gate | 20 (1–20) | 0.275 | 0.527 | 1.23 | 90.6 | quad fell to 27.4/game. Rejected. |
| 31 | WS2a: partial credit only (`potFloor` 0) | 20 (1–20) | 0.325 | 0.535 | 1.45 | 90.7 | quad 35.4, tfull 12.2/game, pieces 125 — volume up on this block, win rate still below the endpoint's 0.350–0.375 band. |
| 32 | WS2a confirmation, block 2 | 20 (21–40) | 0.250 | 0.535 | 1.13 | 90.7 | Combined 40 seeds **0.288 vs the endpoint's 0.363** — the block-1 volume bump was noise. Rejected; `tetrisPot` reverted to the exact version. Lesson so far: softening the setup gradient pays the engine for *almost* setups it then never finishes. |
| 33 | WS3: leaf cash-in lookahead (`cashW` 0.5) — best next-piece I/T cash reward, real attack accounting, discounted into every leaf score | 20 (1–20) | 0.425 | 0.577 | 1.43 | 90.8 | tfull 11.8/game, tShare 0.216. Best block-1 screen of phase 3; ms unchanged (heights computed once, shared with eval). |
| 34 | WS3 confirmation, block 2 | 20 (21–40) | 0.250 | 0.582 | 1.48 | 90.7 | tfull 12.4/game. Combined 40 seeds **0.338 vs endpoint 0.363**: the mechanism does exactly what it says (APP +~0.015 and T-spin attack +~20% on BOTH blocks) but the wins do not follow — the extra attack is spent at moments that do not decide games. Not a keeper at 0.5. |
| 35 | WS3 variant: `cashW` 0.3 | 20 + 20 | 0.350 / 0.200 | 0.554 / 0.581 | 1.32 / 1.35 | 90.8 / 90.6 | Combined 0.275 — worse than 0.5 despite equal-or-better volume (block-2 quad 38.4/game, pieces 121). Rejected; `cashW` shelved at 0 (code kept). Phase-3 pattern so far: every volume lever moves APP without moving wins — the deficit is *when* attack lands and how chains are managed, not how much is produced. |
| 36 | WS4: chain-asset leaf term (`chainAssetW` 8, `chainSurgeW` 20, continuation-scaled by tetrisPot + T-slot) | 20 (1–20) | 0.325 | 0.562 | 1.50 | 90.8 | Direction right, dose invisible: break avg level 1.29 → 1.37, topB2B 1.35 → 1.50, pieces 118 — but typical chains are level 1–3, where the asset is worth only a few points against ~100-point move rewards. Win rate flat. |
| 37 | WS4 variant: strong dose (`chainAssetW` 20, `chainSurgeW` 40) | 20 (1–20) | 0.350 | 0.527 | 1.20 | 91.0 | Same win rate as the endpoint with a worse profile: the engine protects chains by *not clearing* (breaks/game 2.2 → 1.4, quad 33.7 → 26.2/game, APP down). Rejected at both doses; both knobs shelved at 0 (code kept). |
| 38 | **Load investigation** — identical default config, parallel 10, sampled three times across the session | 20 ×3 | 0.350 / 0.275 / 0.200 | 0.567 / 0.539 / 0.487 | — | 90.7 | The Mac is the owner's active desktop: load average 12–14 on 10 cores during phase 3. The candidate's search is **wall-clock budgeted**, so contention shrinks its search, while Butter's fixed ITERS=400 is load-invariant. msPerPiece stays pinned at ~91 (it is the budget, not a measurement) while playing strength collapses. **All parallel-10 numbers on a busy desktop are lower bounds** — including phase 2's 0.363 reference and every phase-3 screen above. |
| 39 | Endpoint defaults at parallel 4, block 1 | 20 (1–20) | 0.525 | 0.616 | 1.52 | 89.9 | Same config as row 38's samples — the only change is contention. tfull 12.5/game, pieces 111. |
| 40 | Endpoint defaults at parallel 4, block 2 | 20 (21–40) | 0.450 | 0.570 | 1.45 | 90.0 | 40-seed combined **0.488 ≥ 0.45** — the milestone triggers the 100-seed confirmation. |
| 41 | **100-seed confirmation** (endpoint defaults, parallel 4, load ~5–7) | 100 | **0.405** | 0.593 | 1.59 | 89.9 | 200/200 decided, miss 0. quad 35.0, tfull 11.0 lines/game, break avg level 1.39. The 40-seed 0.488 was a favourable sample; the 100-seed level of the phase-2 endpoint is ≈ 0.40 under moderate load — still the engine's best confirmed number, and well above what the load-depressed parallel-10 runs suggested. |

## Where it stands (2026-12-09, end of phase 3)

- **No phase-3 workstream change beat the phase-2 endpoint** in the
  parallel-10 screens. Best configuration remains the phase-2 defaults
  (`{depth:7, beamWidth:48, budgetMs:90, maxNodes:80000, tetrisPotW:45,
  singlePenalty:35, digW:18}`). All four phase-3 terms (`tspinPotW`,
  partial-credit `tetrisPot`/`potFloor`, `cashW`,
  `chainAssetW`/`chainSurgeW`) are shelved at 0 with their code kept
  behind the config knobs.
- **The phase's biggest finding is methodological** (rows 38–41): the
  candidate's wall-clock budget makes its measured strength a function of
  machine load, while Butter's iteration-counted search is load-invariant.
  On the owner's busy desktop (load 12–14 / 10 cores) the endpoint
  sampled 0.200–0.350 at parallel 10; at parallel 4 it measured **0.488
  over 40 seeds**, and the 100-seed confirmation came in at **0.405**
  (row 41). Every absolute number in phases 2–3 is a lower bound, and the
  workstream rejections — comparative screens under shared adverse load —
  should be read as "no large consistent gain", with small true effects
  possibly masked. Future comparisons need an idle machine, low
  parallelism, or a node-count budget for measurement.
- Every lever moved its *target metric* — WS3 raised APP and T-spin
  attack on both blocks; WS4 nudged topB2B and break level — and none
  moved win rate beyond noise in the screens. Producing more attack, or
  valuing chains more, does not look like the binding constraint.
- The sharpest contrast with Butter is **chain sustainment**: baseline
  breaks its chains at average level **6.5** (mature chains, real surges),
  the candidate at **1.3**. The candidate's chains die at level 1–2 not
  because it chooses to break, but because after a tetris/T-spin there is
  no follow-up B2B setup ready and a plain clear ends the streak. Butter
  sustains streaks with quick-to-rebuild T-spin setups (tfull 0.442
  lines/piece, much of it mid-chain).
- Speed and reliability held all phase: msPerPiece ≈ 91 avg under
  parallel load, miss 0 / noMove 0 in every phase-3 game. Workstream 5
  (WASM port for depth 8) was not triggered — at depth 7 the budget is
  not the binding constraint; search *content* is.

## Phase-4 directions

0. **Measurement integrity first**: re-baseline on an idle machine or at
   low parallelism (parallel 4 changed the endpoint's reading from ~0.28
   to ~0.49 over the same seeds), and re-screen the two most promising
   shelved terms (`cashW` 0.5, mild chain-asset) under clean conditions
   before concluding they are dead. Consider a node-count budget mode
   for A/B measurement, keeping the wall-clock budget for deployment.
1. **Follow-up setup credit**: after a B2B clear inside the search, the
   resulting board should be scored on its *next* B2B-clear potential
   (tetrisPot / T-slot of the post-clear board, chain-level-scaled) —
   i.e. price the streak, not the chain. This is the one mechanism phase 3
   did not try: all four workstreams priced states, none priced the
   clear → re-setup transition.
2. **T-spin setups as a search primitive**: Butter's streaks ride on
   T-slots that rebuild in 1–2 pieces. A dedicated setup bonus for
   *one-piece-away* T-slots (near-slots) in the post-clear board, rather
   than for formed slots on arbitrary boards (WS1's failed approach).
3. **Surge timing**: the candidate's attack is spread evenly; Butter's
   lands in bursts. Once chains sustain to 4+, revisit break pricing so
   breaks happen into opponent pressure windows (defensive surge use)
   rather than at random moments.
4. Only then: depth/WASM work, and the 100-seed milestone at ≥ ~0.45
   over 40 seeds.

---

# Phase 4 (2026-12-09) — measurement integrity, then the transition

**Protocol (fixed for this phase):** all screening runs at **parallel 4**,
the Mac's 1-minute load average recorded per run (the candidate is
wall-clock budgeted; Butter is not — phase 3, rows 38–41). One change at
a time; a config is kept only on its clean numbers. Attack composition
from the raw per-game records, as in phase 3.

| # | change vs previous | seeds | load | win rate | cand APP | topB2B | break lvl | msPerPiece avg | notes |
|---|--------------------|-------|------|----------|----------|--------|-----------|----------------|-------|
| 42 | Re-baseline: phase-2 endpoint defaults, block 1 | 20 (1–20) | 0.8 | 0.500 | 0.600 | 1.55 | 1.41 | 89.8 | miss 0. quad 31.4, tfull 11.1 lines/game, 107 pieces/game. (Phase 3's parallel-4 reading of the same block was 0.525.) |
| 43 | Re-baseline, block 2 | 20 (21–40) | 4.5 | 0.425 | 0.578 | 1.43 | 1.52 | 89.8 | miss 0. Combined 40 seeds: **0.463** (phase 3's parallel-4 sample: 0.488; its 100-seed confirmation: 0.405). |
| 44 | Re-screen `cashW` 0.5 (shelved in phase 3) | 20 + 20 | 5.0 / 3.3 | 0.450 / 0.575 | 0.619 / 0.665 | 1.75 / 1.85 | 1.43 / 1.43 | 89.8 | miss 0. Combined **0.513 ≥ 0.50** — the confirmation trigger fires. The mechanism's signature is intact on both blocks: APP up, tfull 14.4 / 17.6 per game (vs 11.1 / 9.0), survival 114 / 129 pieces (vs 107 / 104). NOT a load false negative after all — pending the 100-seed verdict. |
| 45 | Re-screen chain pair (`chainAssetW` 8, `chainSurgeW` 20) | 20 + 20 | 4.1 / 4.6 | 0.550 / 0.325 | 0.590 / 0.571 | 1.65 / 1.45 | 1.33 / 1.50 | 89.9 | miss 0. Combined **0.438 < 0.463**, APP flat-to-down, break level unmoved, breaks/game down on block 2 (1.6 vs 2.0 — the hoarding signature). **Rejected under the clean protocol too** — a true negative, stays shelved. |
| 46 | **100-seed confirmation of `cashW` 0.5** | 100 | 1.0 | **0.385** | 0.604 | 1.69 | 1.41 | 89.7 | **Rejected.** The 40-seed 0.513 did not hold (endpoint's own 100-seed level: 0.405). Volume gains are durable at 100 seeds (tfull 14.4 vs 11.0/game, APP 0.604 vs 0.593) and still do not convert to wins — phase 3's conclusion survives the clean protocol. **miss 4** (see below). |
| — | Seed-block split of row 46's own raw data | 40 / 60 | — | 0.500 / 0.308 | — | — | — | — | **Seeds 1–40 are a systematically favourable subset for this engine** (0.500 within the same run vs 0.308 on seeds 41–100). This, not load, explains most of both 40→100-seed "collapses" (endpoint 0.488→0.405, cashW 0.513→0.385). Consequence: phase-4 keep/reject decisions for new mechanisms use **fresh seed blocks (41–80)**, paired against fresh baseline runs on the same blocks; seeds 1–40 readings are treated as upper bounds. |
| — | **Correctness: miss 4 in row 46** | 100 | — | — | — | — | — | — | First nonzero miss of the phase (all rows 42–45: miss 0). 4 misses in 3 games — seed 80 (2, 156 pieces) and seed 96 both games (1 each, 111 pieces) — all long games, all candidate losses, ≈ 1 per 5,850 moves. Fits the phase-1 mechanism (a hold route invalidated when garbage tanks between the hold and the placement) and appeared only in the cashW run, whose lookahead plausibly raises hold usage in dangerous spots; the endpoint's 100-seed run had 0. Treated as a **correctness bug to investigate** (needs move-level logging), not noise. cashW is rejected on wins anyway; noted here so the bug is on record regardless of which config ships. |
| 47 | Fresh-block baseline (endpoint defaults), blocks 3–4 | 20 + 20 (41–80) | 0.9 / 4.4 | 0.300 / 0.375 | 0.583 / 0.586 | 1.95 / 1.40 | 1.51 / 1.30 | 89.3 / 89.5 | miss 0. Combined **0.338** — the fresh blocks confirm the row-46 split: seeds 41–80 are ~12 points harsher than seeds 1–40 for this engine. Butter's break level on these blocks: 5.9. This is the paired reference for rows 48+. |
| 48 | WS1 `followW` 15: follow-up setup credit on B2B clears | 20 + 20 (41–80) | 5.2 / 4.2 | 0.450 / 0.250 | 0.615 / 0.590 | 1.95 / 1.40 | 1.40 / 1.26 | 89.7 / 89.8 | miss 0. Combined **0.350 vs 0.338** — one game in 80. The volume signature moves again (quad 44.2 / 37.1 vs 38.6 / 34.5 per game, tfull up, survival 144 / 125 vs 132 / 119 pieces) but the mechanism's target metric does not: **break avg level and topB2B are identical to baseline** — the credit buys more cash-ins, not longer streaks. Not a keeper at 15; `followW` shelved at 0 (code kept). |
| 49 | WS2 `nearSlotW` 15: near-slot credit on post-clear boards (one coverable cell short of a T-slot, cover piece before the T) | 20 + 20 (41–80) | ~4.4 / 4.4 | 0.325 / 0.325 | 0.582 / 0.574 | 1.75 / 1.45 | 1.45 / 1.32 | 89.4 / 89.5 | miss 0. Combined **0.325 vs 0.338**. Not even a volume signature: APP and tfull flat, survival *down* (116 / 114 vs 132 / 119 pieces), break level unmoved. Near-slots on post-clear boards inside the horizon are too rare, and a 15-point credit on that subset too weak, to steer play. Rejected; `nearSlotW` shelved at 0 (code + `nearSlotInfo` kept, unit-checked on constructed boards). |

## Where it stands (2026-12-10, end of phase 4)

- **Best configuration is unchanged**: the phase-2 endpoint defaults
  (`{depth:7, beamWidth:48, budgetMs:90, maxNodes:80000, tetrisPotW:45,
  singlePenalty:35, digW:18}`). Its confirmed level is **0.405 at 100
  seeds** (phase 3, row 41); phase 4's clean 40-seed readings are 0.463
  on seeds 1–40 and 0.338 on seeds 41–80. No phase-4 config reached
  ≥ 0.50 over 40 clean seeds on unbiased blocks, so no new confirmation
  was triggered (the one confirmation run, cashW's, is row 46).
- **Phase 4's real yield is methodological.** (1) The clean protocol
  (parallel 4, load logged per run; all runs here at load 0.9–5.2 on 10
  cores) bounds the load effect that clouded phase 3. (2) **Seed-block
  bias**: seeds 1–40 flatter this engine by roughly +0.12–0.19 over
  seeds 41–100 (row 46's split: 0.500 vs 0.308 inside one run). Both
  historical 40→100-seed collapses are mostly this effect, not load.
  Screening on a single fixed seed block is unsound for this engine;
  blocks must rotate.
- **Re-screen verdicts**: `cashW` 0.5 was *not* a load false negative in
  the win column — its attack-volume effect is real and durable at 100
  seeds (APP 0.604, tfull 14.4/game) but its confirmed win rate (0.385)
  sits below the endpoint's (0.405), so it stays shelved. The mild
  chain-asset pair is a true negative (0.438, hoarding signature
  intact). Phase 3's rejections all stand, now on clean numbers.
- **WS1/WS2 (the transition mechanisms)**: pricing the clear → re-setup
  transition (row 48) and near-slot setups (row 49) joined the pattern —
  volume or nothing, never sustainment. Across phases 3–4, **six**
  distinct credit mechanisms (slot quality, partial tetris credit,
  cash-in lookahead, chain asset, transition credit, near-slot credit)
  have failed to move break avg level off 1.3–1.5 (Butter: 5.6–6.6).
  The binding constraint is probably not eval credit: at depth 7 /
  beam 48, multi-piece setup sequences (form slot → cover → spin) are
  pruned before any credit can act on them, and the credits that do act
  mostly re-rank immediate cash-ins.
- **Correctness flag**: miss 4 in row 46 (cashW's 100-seed run) is the
  phase's only nonzero miss and is on record as a bug to root-cause
  with move-level logging (phase-1 hold-route mechanism is the prime
  suspect; every other phase-4 run, 720 games, had miss 0). msPerPiece
  held ≈ 89–90 avg in every run — the 10 PPS budget is not the issue.

## Phase-5 directions

1. **Search, not credit**: setup sequences need to survive the beam —
   e.g. setup-aware move ordering, a wider beam on post-clear plies, or
   the WASM port for depth 8–9 — so that form → cover → spin lines
   exist in the tree for any eval to price.
2. **Root-cause the miss bug** with the phase-1 move-level logging
   harness before the next long run; a 1-per-5,850-moves leak is small
   but it is a correctness defect, and it clustered in long games.
3. **Protocol**: rotating seed blocks (e.g. 41–80, 81–120, …) as the
   standard screen, paired baselines on the same blocks, parallel 4
   with load logged — as established in this phase.
4. Surge timing (phase-3 direction 3) stays parked: it presupposes
   chains reaching 4+, which no mechanism has yet produced.

# Phase 5 (2026-12-10) — miss bug root-caused and fixed; opening template layer

## WS1: the miss bug (correctness gate — done first)

Row 46's miss 4 is root-caused. The phase-1 hold-route suspicion was
**wrong**: the exact run was reproduced (same config, parallel 4:
miss 4 again, seeds 80 ×2 and 96 ×1 in both games), then replayed
under a PATHLOG-instrumented harness copy (test-only; logs path()'s
exact start + outcome per move). Both seed-80 candidate misses were
non-hold moves with no incoming garbage. Mechanism:

- On very high stacks (height ~27, deep garbage), `placements()`'
  three-start intersection {20, 21, 22} can be **empty** (some starts
  are entombed in the stack; the survivors share no landing).
- The old fallback then emitted a straight drop computed from a
  fictitious start at y = H + 6. Those cells rest on top of the stack
  and are unreachable from every real spawn anchor (logged starts
  20–23; one miss's actual start was 23, outside the old window) —
  the harness path-finder returns null → miss.

**Fix** (`src/movegen.js`): when the intersection is empty, emit only
the placements reachable from the most of five BFS starts (19..23) —
a majority vote. The H + 6 drop remains only for the case where every
start is entombed. Regression test `test/movegen-reach-test.mjs` (the
two real miss positions as fixtures + a 300-board sweep) passes.
**Validation**: endpoint defaults, 100 seeds, parallel 4 — candidate
**miss 0** (win rate 0.470 on that run; baseline Butter itself had
miss 6, its own fallback issue, not ours). Baseline in the same run:
break avg level 5.69, candidate 1.36 — unchanged picture.

## WS2: setup-surviving search (implemented, screening not run)

`orderW` (score-only T-slot/well ordering), `adaptW` (extra beam
width after B2B clears), `extendW`/`extendDepth` (selective extension
for spin/setup lines) are implemented behind config flags (all
default 0) in `src/search.js`. Their screening was interrupted at the
paired-baseline run (seeds 81–120, ~58/80 games, no aggregate) when
the owner's template request reprioritised the phase; per the owner's
wind-down decision they stay unmeasured. The code is inert at the
defaults.

## WS3: opening template layer (owner request, reports/2026-12-10-templates-claude.md)

`src/templates.js`: while an opening template is active, its book
supplies the moves, then its `then` T-spins are fired; everything else
falls back to the beam search. Template **data** is reused as-is from
`tools/butter/opener-lib.json` (owner permitted) as
`data/opener-lib.js`; the selection/placement logic is an original
implementation written against the quiz-core / package-entry
behaviour:

- Pick at an empty board: kind/ban/bottom-hole filters (268
  candidates incl. mirrors), TD family first, then short books;
  strict pass (whole book buildable from the visible pieces) before a
  not-stuck pass. Deterministic (no shuffle) so benches reproduce.
- Per-move plan replay: book pieces placed when they fit, rest and
  are SRS+-reachable (our own movegen); hold used per the book;
  filler placements protect the book/slot columns, are ranked by
  buried-empty count (the owner's criterion), then inside-height,
  low, and board evaluation, and must leave the book buildable.
- Owner's placement-quality rules: every committed move is
  re-verified (all remaining book pieces still placeable, bounded
  DFS); aborts are early and reason-coded (danger at stack +
  incoming ≥ 6 with garbage on the way, covered, stuck, unreachable,
  above-range, blocked, stalled, no-filler, build-clear). A failed
  opener is never retried in the session.
- Metrics via `test/tstat-run.mjs` (TSTAT lines): see below.

Paired benches, 20 seeds × 3 fresh blocks, parallel 4 (loads 0.9–4.4):

| block | openers win | paired base win | cand APP | tfull/g | topB2B | break lvl | miss |
|-------|------------|-----------------|----------|---------|--------|-----------|------|
| 121–140 | 0.500 | 0.425 | 0.624 | 15.8 | 1.50 | 1.35 | 0 |
| 141–160 | 0.350 | 0.600 | 0.662 | 17.9 | 1.52 | 1.24 | 0 |
| 161–180 | 0.700 | 0.450 | 0.671 | 18.7 | 1.68 | 1.30 | 0 |
| **combined (120 games)** | **0.517** | **0.492** | | | | | **0** |

Template metrics over the same 120 games (separate tstat pass;
its win rates differ slightly by load, as usual):

- a template was picked in **120/120** games;
- **completed (book built + all `then` spins fired): 64/120 (53%)**;
- aborts: **danger 54** (Butter's first attack lands while the second
  spin is still pending — the spec's drop condition working as
  designed), covered 2, all other reasons 0;
- holes: **6.7 avg at book completion → 3.1 avg after the final
  spin** (the completion count includes the slot cavity by design);
- template spins fired: 70 in 120 games; msPerPiece improved to
  ~77–82 (template moves are cheap) from ~90.

Reading: the opening layer does what it was built to do — a real
T-spin opener fires in most games and early attack volume rises
(tfull 13.9 → 17.5/game vs paired baselines) — but at 120 games the
win-rate edge (+0.025 paired) is inside noise, and the chain still
dies after the opener (break avg level ~1.3, topB2B ~1.6): the
mid-game is still search-only play. The natural next step (not
taken, per wind-down) is the mid-game template books
(`mids.json` / `hd-mids.json`, same data-reuse permission), then a
100-seed confirmation of `openers: 1`.

## State at wind-down (owner decision 2026-12-10)

- Best confirmed config remains the phase-2 endpoint defaults
  (0.405 at 100 seeds); `openers: 1` is **not** defaulted on — its
  120-game paired reading is 0.517 vs 0.492, promising but
  unconfirmed at 100 seeds.
- The miss bug is fixed and validated; every phase-5 run had
  candidate miss 0.
