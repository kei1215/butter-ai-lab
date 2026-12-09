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
