// Butter core in WASM (v5.29, user 2026-11-29: 10ppsで置けるなら置いてほしい / 思考の速度の上昇のと同じ動き).
// A straight port of ai-spin-planner.js placements(): same states, same order, same spins. The JS version stays on the
// butter-js branch. Tables come from JS once (set_*), boards and results go through the IO buffer.
#![allow(static_mut_refs)]
mod place;
pub use place::*;
mod tree;
pub use tree::*;
