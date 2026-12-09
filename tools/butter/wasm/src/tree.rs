// The Butter tree search (ai-tree-planner.js create(): expand / child / boardValue / spinSlotBonus / tplBonus / openBonus /
// iterate / score / tree reuse), ported 1:1: same random draws, same float order, same stable sorts, so it picks the
// same moves as the JS planner. JS keeps the parts around it (templates found at the root, opener searches, the pick).
use crate::place::*;

const H: usize = 40;
const W: i32 = 10;
const FULL: i32 = (1 << 10) - 1;
const PIECE_CH: [u8; 7] = [b't', b's', b'z', b'l', b'j', b'i', b'o'];
const COMBO_G: [f64; 12] = [0., 0., 1., 1., 2., 2., 3., 3., 4., 4., 4., 5.];
// kind indices: tspin1 tspin2 tspin3 tmini allSpin quad digQuad renQuad
const K_TMINI: i32 = 3;
const K_ALLSPIN: i32 = 4;
const K_QUAD: i32 = 5;
const K_DIGQUAD: i32 = 6;
const K_RENQUAD: i32 = 7;

// ---- parameters (index layout shared with butter-wasm.js; undefined / null = NaN) ----
pub mod p {
    pub const BACK_TO_BACK: usize = 0; pub const B2B_STEP: usize = 1; pub const B2B_CAP: usize = 2; pub const CHARGING: usize = 3;
    pub const SURGE_KEEP: usize = 4; pub const CHARGE_AT: usize = 5; pub const CHARGE_MAX: usize = 6; pub const CHARGE_BASE: usize = 7;
    pub const B2B_BREAK: usize = 8; pub const OPP_ROOM: usize = 9; pub const BREAK_SAFE: usize = 10; pub const ATK_W: usize = 11;
    pub const B2B_ROOM: usize = 12; pub const TOP_QUARTER: usize = 13; pub const TOP_HALF: usize = 14; pub const TSLOT: usize = 15; // 4
    pub const HEIGHT: usize = 19; pub const MAX_WELL: usize = 20; pub const WELL_DEPTH: usize = 21; pub const WELL_COLUMN: usize = 22; // 10
    pub const QUAD_CLEAN: usize = 32; pub const ROW_TRANS: usize = 33; pub const BUMP: usize = 34; pub const BUMP_SQ: usize = 35;
    pub const CAVITY: usize = 36; pub const CAVITY_SQ: usize = 37; pub const OVERHANG: usize = 38; pub const OVERHANG_SQ: usize = 39;
    pub const COVERED: usize = 40; pub const COVERED_SQ: usize = 41; pub const DEAD_HOLE: usize = 42; pub const PROTECT_W: usize = 43;
    pub const PC_ATTACK: usize = 44; pub const PC_B2B: usize = 45; pub const STYLE_CC1: usize = 46; pub const TSS_NO_DIG: usize = 47;
    pub const TSPIN: usize = 48; // 4
    pub const T_MINI_ANY: usize = 52; pub const T_MINI2: usize = 53; pub const T_MINI_SOLO: usize = 54; pub const SPIN_LINK: usize = 55;
    pub const CLEAR: usize = 56; // 5
    pub const ALL_SPIN: usize = 61; pub const B2B_CLEAR: usize = 62; pub const SPIN_KEEP: usize = 63; pub const COMBO_W: usize = 64;
    pub const CLEAR1: usize = 65; pub const CLEAR2: usize = 66; pub const CLEAR3: usize = 67; pub const REN_QUAD: usize = 68;
    pub const DIG_ONLY_SPECIAL: usize = 69; pub const DIG_W: usize = 70; pub const DIG_SPECIAL: usize = 71; pub const FOLLOW_KIND: usize = 72;
    pub const FOLLOW_W: usize = 73; pub const FOLLOW_BIAS: usize = 74; // 8
    pub const HAS_FOLLOW_BIAS: usize = 82; pub const BAN: usize = 83; // 8
    pub const BAN_W: usize = 91; pub const KIND_BIAS: usize = 92; // 8
    pub const HAS_BAN_OR_KB: usize = 100; pub const BREAK_REN: usize = 101; pub const TANK: usize = 102; pub const TANK_MIN: usize = 103;
    pub const CANCEL_SPIN: usize = 104; pub const TANK_SAFE: usize = 105; pub const TANK_NEED: usize = 106; pub const TANK_W: usize = 107;
    pub const REN_SWITCH: usize = 108; pub const SIM_GARBAGE: usize = 109; pub const GARBAGE_CAP: usize = 110; pub const WASTED_T: usize = 111;
    pub const REN_T: usize = 112; pub const REN_T_PLAIN: usize = 113; pub const REN_HOLD_T: usize = 114; pub const T_STACK: usize = 115;
    pub const WASTED_I: usize = 116; pub const COVER_GARB: usize = 117; pub const MERGE: usize = 118; pub const SPIN_SLOT: usize = 119; // 4
    pub const SPIN_SLOT_ON: usize = 123; pub const SPIN_LOOK: usize = 124; pub const OPEN_W: usize = 125; pub const TPL_W: usize = 126;
    pub const TPL_DONE: usize = 127; pub const MAX_TAIL: usize = 128; pub const SPECULATE: usize = 129; pub const MAX_NODES: usize = 130;
    pub const MAX_ITERS: usize = 131; pub const SEED: usize = 132; pub const HAS_PROTECT: usize = 133; pub const B2B_BREAK_ON: usize = 134;
    // danger phase (2026-12-07, Hoiko idea; same as ai-tree-planner.js boardValue): off unless DANGER_H is set
    pub const DANGER_H: usize = 135; pub const DANGER_T: usize = 136; pub const DANGER_HEIGHT: usize = 137;
    // garbage well (2026-12-07, user: 4w中開け / RENquad; same as ai-tree-planner.js boardValue): off unless set
    pub const G_WELL_OPEN: usize = 138; pub const G_WELL_COV: usize = 139;
    // B2B break cost by level / lines / height (2026-12-09)
    pub const BREAK_LOW: usize = 140; pub const BREAK_SINGLE: usize = 141; pub const BREAK_EASE: usize = 142; pub const CASH_AT: usize = 143;
    pub const N: usize = 160;
}
pub static mut PF: [f64; p::N] = [f64::NAN; p::N];
#[no_mangle]
pub extern "C" fn params_ptr() -> *mut f64 { unsafe { PF.as_mut_ptr() } }

#[inline(always)] fn tr(x: f64) -> bool { x != 0.0 && !x.is_nan() }
#[inline(always)] fn pv(i: usize) -> f64 { unsafe { PF[i] } }

fn js_toint32(v: f64) -> i32 {
    if !v.is_finite() { return 0; }
    let t = v.trunc();
    let m = t.rem_euclid(4294967296.0);
    (m as u64 as u32) as i32
}

#[inline(always)] fn popc(n: i32) -> i32 { (n as u32).count_ones() as i32 }

#[inline(never)]
fn heights_of(rows: &[i32; H]) -> [i32; 10] {
    let mut h = [0i32; 10];
    let mut seen = 0i32;
    for y in 0..H {
        if seen == FULL { break; }
        let mut nb = rows[y] & !seen;
        if nb == 0 { continue; }
        seen |= nb;
        while nb != 0 { let b = nb & nb.wrapping_neg(); h[(31 - (b as u32).leading_zeros()) as usize] = (H - y) as i32; nb ^= b; }
    }
    h
}

// ---- T-slots (CC1) ----
#[inline(always)]
fn o_at(rows: &[i32; H], x: i32, yb: i32) -> bool {
    x < 0 || x >= W || yb < 0 || (yb < H as i32 && (rows[H - 1 - yb as usize] >> x) & 1 == 1)
}
#[derive(Clone, Copy)] struct Ts { x: i32, y: i32, rot: u8 } // rot: 0 S, 1 E, 2 W
const TS_S: [(i32, i32); 4] = [(0, 0), (-1, 0), (1, 0), (0, -1)];
const TS_E: [(i32, i32); 4] = [(0, 0), (0, 1), (0, -1), (1, 0)];
const TS_W: [(i32, i32); 4] = [(0, 0), (0, 1), (0, -1), (-1, 0)];
fn ts_cells(rot: u8) -> &'static [(i32, i32); 4] { match rot { 0 => &TS_S, 1 => &TS_E, _ => &TS_W } }
fn fits_t(rows: &[i32; H], p: Ts) -> bool { ts_cells(p.rot).iter().all(|&(dx, dy)| !o_at(rows, p.x + dx, p.y + dy)) }

// compiled pattern rows: (column, row step, filled?)
fn pat(rows: &[&str]) -> Vec<(i32, i32, bool)> {
    let mut out = vec![];
    for (k, r) in rows.iter().enumerate() { for (i, c) in r.bytes().enumerate() { if c == b'#' { out.push((i as i32, k as i32, true)); } else if c == b'_' { out.push((i as i32, k as i32, false)); } } }
    out
}
struct Pats { s0: Vec<(i32, i32, bool)>, s1: Vec<(i32, i32, bool)>, t0: Vec<(i32, i32, bool)>, t1: Vec<(i32, i32, bool)>, f0: Vec<(i32, i32, bool)>, f1: Vec<(i32, i32, bool)>,
    m: Vec<Vec<(i32, u32, u32)>> }
// bits 0-1 and 12-31 set: outside the board counts as filled (o_at)
const WALLS: u32 = !(((1u32 << 10) - 1) << 2);
fn row_masks(ck: &[(i32, i32, bool)]) -> Vec<(i32, u32, u32)> {
    let mut out: Vec<(i32, u32, u32)> = vec![];
    for &(cx, k, f) in ck.iter() {
        let e = match out.iter_mut().find(|e| e.0 == k) { Some(e) => e, None => { out.push((k, 0, 0)); out.last_mut().unwrap() } };
        if f { e.1 |= 1 << cx; } else { e.2 |= 1 << cx; }
    }
    out
}
static mut PATS: Option<Pats> = None;
fn pats() -> &'static Pats {
    unsafe {
        if PATS.is_none() {
            PATS = Some(Pats {
                s0: pat(&["#??", "_??", "#??"]), s1: pat(&["??#", "??_", "??#"]),
                t0: pat(&["??#", "??_", "??_", "?__", "??_"]), t1: pat(&["#??", "_??", "_??", "__?", "_??"]),
                f0: pat(&["??##?", "??__?", "??__#", "??__?", "??#_#"]), f1: pat(&["##??", "__??", "__??", "__??", "_#??"]), m: vec![],
            });
            let p = PATS.as_mut().unwrap();
            p.m = vec![row_masks(&p.s0), row_masks(&p.s1), row_masks(&p.t0), row_masks(&p.t1), row_masks(&p.f0), row_masks(&p.f1)];
        }
        PATS.as_ref().unwrap()
    }
}
// which: 0 S0, 1 S1, 2 TST0, 3 TST1, 4 FIN0, 5 FIN1
fn detect(rows: &[i32; H], h: &[i32; 10], which: u8) -> Option<Ts> {
    let ps = pats();
    let (n, ck) = match which { 0 => (3, &ps.s0), 1 => (3, &ps.s1), 2 => (3, &ps.t0), 3 => (3, &ps.t1), 4 => (4, &ps.f0), _ => (4, &ps.f1) };
    let pm = &ps.m[which as usize];
    let mut x = 0i32;
    while x + n <= W {
        let hs = |i: i32| h[(x + i) as usize];
        let req = match which {
            0 => hs(1) <= hs(2) - 1,
            1 => hs(1) <= hs(0) - 1,
            2 => hs(0) <= hs(1) && o_at(rows, x - 1, hs(1)) == o_at(rows, x - 1, hs(1) + 1),
            3 => hs(2) <= hs(1) && o_at(rows, x + 3, hs(1)) == o_at(rows, x + 3, hs(1) + 1),
            4 => hs(0) <= hs(1) + 1,
            _ => hs(3) <= hs(2) + 1 && o_at(rows, x - 1, hs(2)) && o_at(rows, x - 1, hs(2) - 2),
        };
        if req {
            let y = match which { 0 => hs(2) + 1, 1 => hs(0) + 1, 2 | 3 => hs(1) + 1, 4 => hs(1) + 2, _ => hs(2) + 2 };
            // the pattern a row at a time on a padded copy (walls and floor filled, same as o_at)
            let mut ok = true;
            let _ = ck;
            for &(k, fm, em) in pm.iter() {
                let yb = y - k;
                let pr: u32 = if yb < 0 { u32::MAX } else if yb >= H as i32 { WALLS } else { ((rows[H - 1 - yb as usize] as u32) << 2) | WALLS };
                let v = pr >> (x + 2) as u32;
                if v & fm != fm || v & em != 0 { ok = false; break; }
            }
            if ok {
                return Some(match which {
                    0 => Ts { x: x + 1, y: hs(2), rot: 0 }, 1 => Ts { x: x + 1, y: hs(0), rot: 0 },
                    2 => Ts { x: x + 2, y: hs(1) - 2, rot: 2 }, 3 => Ts { x, y: hs(1) - 2, rot: 1 },
                    4 => Ts { x: x + 3, y: hs(1) - 1, rot: 2 }, _ => Ts { x, y: hs(2) - 1, rot: 1 },
                });
            }
        }
        x += 1;
    }
    None
}
fn cave_slot(rows: &[i32; H], p0: Ts) -> Option<Ts> {
    let mut p = p0;
    while fits_t(rows, Ts { y: p.y - 1, ..p }) { p.y -= 1; }
    let (x, y) = (p.x, p.y);
    let o = |a: i32, b: i32| o_at(rows, a, b);
    if p.rot == 1 {
        if !o(x - 1, y) && o(x - 1, y - 1) && o(x + 1, y - 1) && o(x - 1, y + 1) { return Some(Ts { x, y, rot: 0 }); }
        if !o(x + 1, y - 1) && !o(x + 2, y - 1) && !o(x + 1, y - 2) && o(x - 1, y) && o(x + 2, y) && o(x, y - 2) && o(x + 2, y - 2) { return Some(Ts { x: x + 1, y: y - 1, rot: 0 }); }
    } else if p.rot == 2 {
        if !o(x + 1, y) && o(x + 1, y + 1) && o(x + 1, y - 1) && o(x - 1, y - 1) { return Some(Ts { x, y, rot: 0 }); }
        if !o(x - 1, y - 1) && !o(x - 2, y - 1) && !o(x - 1, y - 2) && o(x + 1, y) && o(x - 2, y) && o(x - 2, y - 2) && o(x, y - 2) { return Some(Ts { x: x - 1, y: y - 1, rot: 0 }); }
    }
    None
}
#[inline(never)]
fn find_tslot(rows: &[i32; H], h: &[i32; 10]) -> Option<(i32, [i32; H])> {
    let mut p = detect(rows, h, 0).or_else(|| detect(rows, h, 1));
    if p.is_none() {
        if let Some(t) = detect(rows, h, 2).or_else(|| detect(rows, h, 3)) {
            p = cave_slot(rows, t);
            if p.is_none() {
                let c = o_at(rows, t.x - 1, t.y - 1) as i32 + o_at(rows, t.x + 1, t.y - 1) as i32 + o_at(rows, t.x - 1, t.y + 1) as i32 + o_at(rows, t.x + 1, t.y + 1) as i32;
                if c >= 3 && !fits_t(rows, Ts { y: t.y - 1, ..t }) { p = Some(t); }
            }
        }
    }
    if p.is_none() { p = detect(rows, h, 4).or_else(|| detect(rows, h, 5)); }
    let p = p?;
    if !fits_t(rows, p) { return None; }
    let mut n = *rows;
    for &(dx, dy) in ts_cells(p.rot).iter() { let yb = p.y + dy; if yb >= 0 && yb < H as i32 { n[H - 1 - yb as usize] |= 1 << (p.x + dx); } }
    let mut kept = [0i32; H];
    let mut k = H;
    for y in (0..H).rev() { if n[y] != FULL { k -= 1; kept[k] = n[y]; } }
    let lines = k as i32; // rows removed
    Some((lines.min(3), kept))
}

// ---- nodes ----
#[derive(Clone, Copy, Default)]
pub struct Mv { pub x: i32, pub y: i32, pub r: i32, pub t: i32, pub hold: bool, pub spin: i32 }

#[derive(Clone)]
pub struct Node {
    pub rows: [i32; H], pub hold: i32, pub qi: i32, pub b2b: i32, pub combo: i32, pub pend: f64, pub g: i32, pub gi: i32, pub brk: bool,
    pub acc: f64, pub eval: f64, pub children: Option<Vec<u32>>, pub spec: Option<Vec<(i32, Vec<u32>)>>, pub depth: i32,
    pub own: Mv, pub mv: Mv, pub dead: bool, pub t_ahead: bool, pub top: i32,
}

pub struct Tpl { pub lines: f64, pub oy: i32, pub have: f64, pub n: f64, pub block: Vec<(i32, i32)>, pub need: Vec<(i32, i32)>,
    // the same cells as row masks on the board (row index top first, mask); a block cell under the floor = never open
    pub bm: Vec<(usize, i32)>, pub nm: Vec<(usize, i32)>, pub never: bool }
fn tpl_masks(t: &mut Tpl) {
    let mut bm: Vec<(usize, i32)> = vec![]; let mut nm: Vec<(usize, i32)> = vec![];
    let mut put = |v: &mut Vec<(usize, i32)>, r: usize, x: i32| { for e in v.iter_mut() { if e.0 == r { e.1 |= 1 << x; return; } } v.push((r, 1 << x)); };
    for &(x, y) in t.block.iter() { let yy = t.oy + y; if yy < 0 { t.never = true; } else if yy < H as i32 { put(&mut bm, H - 1 - yy as usize, x); } }
    for &(x, y) in t.need.iter() { let yy = t.oy + y; if yy >= 0 && yy < H as i32 { put(&mut nm, H - 1 - yy as usize, x); } }
    t.bm = bm; t.nm = nm;
}
pub struct Open { pub rows: Vec<i32>, pub empty: Vec<i32> }

// a tiny FxHash map for the merge table
#[derive(Default)]
struct Fx(u64);
impl std::hash::Hasher for Fx {
    fn finish(&self) -> u64 { self.0 }
    fn write(&mut self, b: &[u8]) { for &x in b { self.0 = (self.0.rotate_left(5) ^ x as u64).wrapping_mul(0x51_7c_c1_b7_27_22_0a_95); } }
    fn write_u64(&mut self, i: u64) { self.0 = (self.0.rotate_left(5) ^ i).wrapping_mul(0x51_7c_c1_b7_27_22_0a_95); }
    fn write_i64(&mut self, i: i64) { self.write_u64(i as u64); }
}
type FxB = std::hash::BuildHasherDefault<Fx>;

pub struct Tree {
    pub nodes: Vec<Node>, pub root: u32, pub seq: Vec<i32>, pub rng: u32, pub seen: std::collections::HashMap<(i64, u64), f64, FxB>,
    pub n_nodes: f64, pub iters: f64, pub max_depth: i32, pub reused: i32, pub done: bool,
    pub tplt: Vec<Tpl>, pub opens: Vec<Open>, pub open_on: bool, pub holes: Vec<i32>, pub protect: Vec<i32>, pub gen: Gen,
    pub spin_look: i32,
}

static mut TREES: [Option<Tree>; 4] = [None, None, None, None];
static mut KEEP: [bool; 4] = [false; 4];

#[inline(never)]
fn lock(rows: &[i32; H], t: usize, x: i32, y: i32, r: i32, g: i32) -> ([i32; H], i32, i32) {
    let mut n = *rows;
    let cells = unsafe { &T.cells[t][r as usize] };
    for &(cx, cy) in cells.iter() { let yy = y + cy; if yy >= 0 { n[yy as usize] |= 1 << (x + cx); } }
    let mut full = false;
    for yy in 0..H { if n[yy] == FULL { full = true; break; } }
    if !full { return (n, 0, 0); }
    let mut lines = 0; let mut dug = 0;
    let mut kept = [0i32; H]; let mut k = H;
    // JS: kept in order, then zeros prepended: same as filling from the bottom
    let mut tmp = [0i32; H]; let mut m = 0;
    for yy in 0..H { if n[yy] == FULL { lines += 1; if yy as i32 >= H as i32 - g { dug += 1; } } else { tmp[m] = n[yy]; m += 1; } }
    for i in (0..m).rev() { k -= 1; kept[k] = tmp[i]; }
    (kept, lines, dug)
}

fn attack_of(t: usize, spin: i32, lines: i32, b2b_before: i32, combo: i32) -> f64 {
    if lines == 0 { return 0.0; }
    let mut a: f64 = if spin == 2 && t == PIECE_T { [0., 2., 4., 6.][lines.min(3) as usize] } else if spin != 0 { [0., 0., 1., 2.][lines.min(3) as usize] } else { [0., 0., 1., 2., 4.][lines.min(4) as usize] };
    if b2b_before > 0 && (spin != 0 || lines == 4) { a += 1.0; }
    if combo > 1 { a *= 1.0 + 0.25 * (combo - 1) as f64; if combo > 2 { a = (1.25 * (combo - 1) as f64).ln_1p().max(a); } }
    a
}

fn kind_of(t: usize, spin: i32, lines: i32, dug: i32, combo: i32, g: i32) -> i32 {
    if lines == 0 { return -1; }
    if t == PIECE_T && spin == 2 { return lines.min(3) - 1; }
    if t == PIECE_T && spin == 1 { return K_TMINI; }
    if spin != 0 { return K_ALLSPIN; }
    if lines == 4 { return if dug > 0 { if combo >= 2 && g > 0 { K_RENQUAD } else { K_DIGQUAD } } else { K_QUAD }; }
    -1
}

fn well_of(rows: &[i32; H]) -> i32 { let h = heights_of(rows); let mut w = 0; for x in 1..10 { if h[x] <= h[w] { w = x; } } w as i32 }

fn add_garbage(rows: &[i32; H], n: usize, hole: i32) -> [i32; H] {
    let mut out = [0i32; H];
    let r = FULL & !(1 << hole);
    for y in 0..H - n { out[y] = rows[y + n]; }
    for y in H - n..H { out[y] = r; }
    out
}

#[inline(never)]
fn board_value(rows0: &[i32; H], b2b: i32, hold: i32, t_ahead: bool, pend: f64, g: i32) -> f64 {
    let mut v = 0.0f64;
    let mut rows = *rows0;
    if b2b > 0 {
        v += pv(p::BACK_TO_BACK) + pv(p::B2B_STEP) * (b2b as f64).min(pv(p::B2B_CAP));
        if tr(pv(p::CHARGING)) && tr(pv(p::SURGE_KEEP)) && b2b as f64 > pv(p::CHARGE_AT) {
            let cm = if tr(pv(p::CHARGE_MAX)) { pv(p::CHARGE_MAX) } else { 1e9 };
            let s = (b2b as f64).min(cm) - pv(p::CHARGE_AT) + pv(p::CHARGE_BASE);
            let mut top = 0;
            if tr(pv(p::B2B_BREAK)) { let hh = heights_of(&rows); for x in 0..10 { if hh[x] > top { top = hh[x]; } } }
            let opp = pv(p::OPP_ROOM);
            let cash = if tr(pv(p::CASH_AT)) { b2b as f64 >= pv(p::CASH_AT) } else { !opp.is_nan() && s >= opp };
            if !cash && !(tr(pv(p::B2B_BREAK)) && top as f64 + pend >= pv(p::BREAK_SAFE)) { v += pv(p::SURGE_KEEP) * pv(p::ATK_W) * s; }
        }
    }
    let mut h = heights_of(&rows);
    let mut hp = 0; for x in 0..10 { if h[x] > hp { hp = h[x]; } }
    let eff = hp as f64 + pend;
    let ex = if b2b > 0 && tr(pv(p::B2B_ROOM)) { pv(p::B2B_ROOM) } else { 0.0 };
    v += pv(p::TOP_QUARTER) * (eff - 15.0 - ex).max(0.0) + pv(p::TOP_HALF) * (eff - 10.0 - ex).max(0.0);
    let dg = tr(pv(p::DANGER_H)) && (h[3].max(h[4]).max(h[5]).max(h[6]) as f64 + pend >= pv(p::DANGER_H));
    let dt = if dg { 1.0 - (if tr(pv(p::DANGER_T)) { pv(p::DANGER_T) } else { 0.0 }) } else { 1.0 };
    if (tr(pv(p::G_WELL_OPEN)) || tr(pv(p::G_WELL_COV))) && g > 0 && (g as usize) < H {
        let t = rows0[H - g as usize]; let hc = !t & FULL;
        if hc != 0 && (hc & (hc - 1)) == 0 {
            let mut d = 0; let mut yb = g - 1;
            while yb >= 0 && d < 4 { if rows0[H - 1 - yb as usize] != t { break; } d += 1; yb -= 1; }
            let mut cv = 0; for y in 0..(H - g as usize) { if rows0[y] & hc != 0 { cv += 1; } }
            if cv > 0 { if tr(pv(p::G_WELL_COV)) { v += pv(p::G_WELL_COV) * cv as f64; } } else if tr(pv(p::G_WELL_OPEN)) { v += pv(p::G_WELL_OPEN) * d as f64; }
        }
    }
    let mut ts = (if t_ahead { 1 } else { 0 }) + (if hold == PIECE_T as i32 { 1 } else { 0 });
    if ts < 1 { ts = 1; }
    for _ in 0..ts {
        match find_tslot(&rows, &h) {
            None => break,
            Some((lines, nr)) => { v += pv(p::TSLOT + lines as usize) * dt; if lines < 2 { break; } rows = nr; h = heights_of(&rows); }
        }
    }
    hp = 0; for x in 0..10 { if h[x] > hp { hp = h[x]; } }
    v += pv(p::HEIGHT) * hp as f64;
    if dg { v += (if tr(pv(p::DANGER_HEIGHT)) { pv(p::DANGER_HEIGHT) } else { 0.0 }) * hp as f64; }
    let mut well = 0usize; for x in 1..10 { if h[x] <= h[well] { well = x; } }
    let mut depth = 0i32;
    let mut yb = h[well];
    while yb < 20 { let r = rows[H - 1 - yb as usize]; if (r | (1 << well)) != FULL { break; } depth += 1; yb += 1; }
    depth = (depth as f64).min(pv(p::MAX_WELL)) as i32;
    v += pv(p::WELL_DEPTH) * depth as f64;
    if depth != 0 { let wc = pv(p::WELL_COLUMN + well); v += if tr(wc) { wc } else { 0.0 }; }
    if tr(pv(p::QUAD_CLEAN)) {
        let mut bad = 0;
        let mut yb = h[well];
        while yb < hp { let r = rows[H - 1 - yb as usize]; for x in 0..10 { if x == well || (r >> x) & 1 == 1 { continue; } if yb < h[x] { bad += 1; break; } } yb += 1; }
        v += pv(p::QUAD_CLEAN) * bad as f64;
    }
    if tr(pv(p::ROW_TRANS)) {
        let mut t = 0; for y in 0..H { let r = rows[y]; if r == 0 { continue; } let d = (r | (1 << W)) ^ (1 | (r << 1)); t += popc(d); }
        v += pv(p::ROW_TRANS) * t as f64;
    }
    {
        let mut b = -1i32; let mut bs = -1i32; let mut prev = if well == 0 { 1 } else { 0 };
        for i in 1..10 { if i == well { continue; } let d = (h[prev] - h[i]).abs(); b += d; bs += d * d; prev = i; }
        v += pv(p::BUMP) * b.abs() as f64 + pv(p::BUMP_SQ) * bs.abs() as f64;
    }
    let (mut cav, mut ov, mut cov, mut cov_sq) = (0i32, 0i32, 0i32, 0i32);
    for yb in 0..hp {
        let r = rows[H - 1 - yb as usize];
        for x in 0..10usize {
            if (r >> x) & 1 == 1 || yb >= h[x] { continue; }
            if x > 1 && h[x - 1] <= yb - 1 && h[x - 2] <= yb { ov += 1; continue; }
            if x < 8 && h[x + 1] <= yb - 1 && h[x + 2] <= yb { ov += 1; continue; }
            cav += 1;
        }
    }
    for x in 0..10usize {
        let mut yb = h[x] - 3;
        while yb >= 0 { if (rows[H - 1 - yb as usize] >> x) & 1 == 0 { let c = 6.min(h[x] - yb - 1); cov += c; cov_sq += c * c; } yb -= 1; }
    }
    let (cavf, ovf) = (cav as f64, ov as f64);
    v += pv(p::CAVITY) * cavf + pv(p::CAVITY_SQ) * cavf * cavf + pv(p::OVERHANG) * ovf + pv(p::OVERHANG_SQ) * ovf * ovf + pv(p::COVERED) * cov as f64 + pv(p::COVERED_SQ) * cov_sq as f64;
    if tr(pv(p::DEAD_HOLE)) {
        let mut dead = 0;
        let mut yb = g;
        while yb < hp - 1 {
            let r = rows[H - 1 - yb as usize]; let up = rows[H - 2 - yb as usize];
            for x in 0..10i32 { if (r >> x) & 1 == 1 || (up >> x) & 1 == 0 { continue; } if (x == 0 || (r >> (x - 1)) & 1 == 1) && (x == W - 1 || (r >> (x + 1)) & 1 == 1) { dead += 1; } }
            yb += 1;
        }
        v += pv(p::DEAD_HOLE) * dead as f64;
    }
    v
}

static mut SLOT_SEEN: [u32; 64 * 64] = [0; 64 * 64];
static mut SLOT_STAMP: u32 = 0;
// all-spin slots (spinSlotBonus)
fn spin_slot_bonus(rows: &[i32; H], hold: i32, qi: i32, seq: &[i32], look: i32) -> f64 {
    let mut have: [i32; 8] = [-1; 8]; let mut nh = 0;
    let mut add = |t: i32, have: &mut [i32; 8], nh: &mut usize| { for i in 0..*nh { if have[i] == t { return; } } have[*nh] = t; *nh += 1; };
    if hold >= 0 { add(hold, &mut have, &mut nh); }
    let end = (seq.len() as i32).min(qi + look);
    let mut i = qi; while i < end { add(seq[i as usize], &mut have, &mut nh); i += 1; }
    let mut top = 0usize; while top < H && rows[top] == 0 { top += 1; }
    let y0 = top.saturating_sub(3); let y1 = H.min(top + 5);
    let mut covs: [(i32, i32); 128] = [(0, 0); 128]; let mut nc = 0;
    let mut near = false;
    let mut y = y0.max(1);
    while y < y1 {
        let e = !rows[y] & FULL; let mut c = e & rows[y - 1];
        while c != 0 { let b = c & c.wrapping_neg(); if nc < 128 { covs[nc] = (31 - (b as u32).leading_zeros() as i32, y as i32); nc += 1; } c ^= b; }
        if e != 0 && popc(e) <= 4 { near = true; }
        y += 1;
    }
    if nc == 0 || !near { return 0.0; }
    let mut best = 0.0f64; let mut top1 = 0.0f64;
    for i in 1..=3 { let v = { let x = pv(p::SPIN_SLOT + i); if tr(x) { x } else { 0.0 } }; if v > top1 { top1 = v; } }
    let tb = unsafe { &T };
    let fits = |b: &Bits, maxy: i32, x: i32, y: i32| -> bool {
        if x + b.minx < 0 || x + b.maxx >= W || y + maxy >= H as i32 { return false; }
        for i in 0..b.n { let yy = y + b.dy[i]; if yy < 0 { continue; } let m = if x >= 3 { b.m[i] << (x - 3) } else { b.m[i] >> (3 - x) }; if rows[yy as usize] & m != 0 { return false; } }
        true
    };
    // spots tried for this rotation: a stamp array kept between calls (a fresh 8 KB array per board cost more than the search)
    let seen = unsafe { &mut SLOT_SEEN };
    for hi in 0..nh {
        let t = have[hi];
        // slot shapes exist for s z l j i (not t / o)
        if t == PIECE_T as i32 || t == PIECE_O as i32 { continue; }
        for r in 0..4usize {
            let b = &tb.bits[t as usize][r]; let cells = &tb.cells[t as usize][r];
            let mut maxy = -9; for &(_, cy) in cells.iter() { if cy > maxy { maxy = cy; } }
            let stamp = unsafe { SLOT_STAMP = SLOT_STAMP.wrapping_add(1); if SLOT_STAMP == 0 { for v in SLOT_SEEN.iter_mut() { *v = 0; } SLOT_STAMP = 1; } SLOT_STAMP };
            for k in 0..nc {
                for &(cx, cy) in cells.iter() {
                    let x = covs[k].0 - cx; let y = covs[k].1 - cy;
                    let key = ((x + 16) * 64 + (y + 16)) as usize;
                    if key < seen.len() { if seen[key] == stamp { continue; } seen[key] = stamp; }
                    // same tests as the JS, cheapest first (all must hold): in bounds, clears a line, rests there, can not move
                    if x + b.minx < 0 || x + b.maxx >= W || y + maxy >= H as i32 { continue; }
                    let mut lines = 0;
                    for i in 0..b.n { let yy = y + b.dy[i]; if yy < 0 { continue; } let m = if x >= 3 { b.m[i] << (x - 3) } else { b.m[i] >> (3 - x) }; if (rows[yy as usize] | m) == FULL { lines += 1; } }
                    if lines == 0 { continue; }
                    if !fits(b, maxy, x, y) || fits(b, maxy, x, y + 1) || fits(b, maxy, x, y - 1) || fits(b, maxy, x - 1, y) || fits(b, maxy, x + 1, y) { continue; }
                    let v = { let x = pv(p::SPIN_SLOT + (lines as usize).min(3)); if tr(x) { x } else { 0.0 } };
                    if v > best { best = v; if best >= top1 { return best; } }
                }
            }
        }
    }
    best
}

fn tpl_bonus(rows: &[i32; H], tpl: &[Tpl]) -> f64 {
    let at = |x: i32, y: i32| -> bool { if y < 0 { true } else if y >= H as i32 { false } else { (rows[H - 1 - y as usize] >> x) & 1 == 1 } };
    let _ = &at;
    let mut best = 0.0f64;
    for g in tpl.iter() {
        if g.never { continue; }
        let mut ok = true;
        for &(r, m) in g.bm.iter() { if rows[r] & m != 0 { ok = false; break; } }
        if !ok { continue; }
        let mut have = 0i32;
        for &(r, m) in g.nm.iter() { have += popc(rows[r] & m); }
        let mut v = pv(p::TPL_W) * (have as f64 - g.have) * g.lines / 2.0;
        if have as f64 >= g.n { v += pv(p::TPL_DONE) * g.lines; }
        if v > best { best = v; }
    }
    best
}

fn open_bonus(rows: &[i32; H], opens: &[Open]) -> f64 {
    let mut best = f64::INFINITY;
    for o in opens.iter() {
        let mut s = 0i32;
        let mut k = 0; while k < o.rows.len() && k < H { s += popc(o.rows[k] & !rows[H - 1 - k]) + popc(o.empty[k] & rows[H - 1 - k]); k += 1; }
        if (s as f64) < best { best = s as f64; }
    }
    -pv(p::OPEN_W) * best / 4.0
}

fn next_possible(seq: &[i32]) -> Vec<i32> {
    let mut can: Vec<i32> = vec![];
    let n = seq.len() as i32;
    for off in 0..7i32 {
        let mut ok = true;
        let mut s = -off;
        while s < n && ok {
            let mut seen = 0u32;
            let mut i = s.max(0);
            while i < n.min(s + 7) { let b = 1u32 << seq[i as usize]; if seen & b != 0 { ok = false; } seen |= b; i += 1; }
            s += 7;
        }
        if !ok { continue; }
        let s2 = n - ((n + off) % 7);
        let mut used = 0u32;
        let mut i = s2.max(0); while i < n { used |= 1 << seq[i as usize]; i += 1; }
        for t in 0..7 { if used & (1 << t) == 0 && !can.contains(&t) { can.push(t); } }
    }
    if can.is_empty() { (0..7).collect() } else { can }
}

impl Tree {
    fn rand(&mut self) -> f64 { let mut s = self.rng; s ^= s << 13; s ^= s >> 17; s ^= s << 5; self.rng = s; s as f64 / 4294967296.0 }

    #[inline(never)]
    fn child(&mut self, ni: u32, t: usize, pl: &Place, rows_l: [i32; H], lines: i32, dug: i32, hold: i32, adv: i32, held: bool) -> Option<Node> {
        let node = &self.nodes[ni as usize];
        let mut rew = 0.0f64;
        if tr(pv(p::HAS_PROTECT)) && lines == 0 {
            for k in 0..self.protect.len() { if rows_l[H - 1 - k] & self.protect[k] != 0 { rew -= pv(p::PROTECT_W); break; } }
        }
        let (mut b2b, mut combo, mut pend, mut g, mut rows, mut gi, mut brk) = (node.b2b, node.combo, node.pend, node.g - dug, rows_l, node.gi, node.brk);
        let spin = pl.spin;
        let full_t = t == PIECE_T && spin == 2;
        if lines > 0 {
            combo += 1;
            let special = spin != 0 || lines == 4;
            let mut atk = attack_of(t, spin, lines, b2b, combo);
            if !special && b2b > 0 { if tr(pv(p::CHARGING)) && b2b as f64 > pv(p::CHARGE_AT) { atk += b2b as f64 - pv(p::CHARGE_AT) + pv(p::CHARGE_BASE); } b2b = 0; }
            if special { b2b += 1; }
            let mut pc = true; for y in 0..H { if rows[y] != 0 { pc = false; break; } }
            if pc { atk += pv(p::PC_ATTACK); b2b = (b2b as f64 + pv(p::PC_B2B)) as i32; }
            if tr(pv(p::STYLE_CC1)) {
                let b2b_before = node.b2b; let rew0 = rew;
                if full_t { rew += if lines == 1 && !pv(p::TSS_NO_DIG).is_nan() && dug == 0 { pv(p::TSS_NO_DIG) } else { pv(p::TSPIN + lines.min(3) as usize) }; }
                else if t == PIECE_T && spin == 1 {
                    if !pv(p::T_MINI_ANY).is_nan() { if !(tr(pv(p::T_MINI2)) && lines >= 2) { rew += pv(p::T_MINI_ANY); } }
                    else if combo < 2 { rew += pv(p::T_MINI_SOLO); }
                } else if spin != 0 && !pv(p::SPIN_LINK).is_nan() { rew += pv(p::SPIN_LINK); }
                else { rew += pv(p::CLEAR + lines.min(4) as usize); if spin != 0 { rew += pv(p::ALL_SPIN); } }
                if special && b2b_before > 0 { rew += pv(p::B2B_CLEAR); }
                if spin != 0 && t != PIECE_T && b2b_before > 0 && tr(pv(p::SPIN_KEEP)) { rew += pv(p::SPIN_KEEP); }
                if spin != 0 && t != PIECE_T { let cap = 0.5 * pv(p::TSPIN + 2); let got = rew - rew0; if got > cap { rew -= got - cap; } }
                rew += pv(p::COMBO_W) * COMBO_G[(combo - 1).min(11) as usize];
                if pc { rew += pv(p::ATK_W) * pv(p::PC_ATTACK); }
                if !special && b2b_before as f64 > pv(p::CHARGE_AT) && tr(pv(p::CHARGING)) { rew += pv(p::ATK_W) * (b2b_before as f64 - pv(p::CHARGE_AT) + pv(p::CHARGE_BASE)); }
            } else {
                rew += pv(p::ATK_W) * atk;
                if spin == 0 && lines < 4 && combo < 2 { rew += [0.0, pv(p::CLEAR1), pv(p::CLEAR2), pv(p::CLEAR3)][lines as usize]; }
                if t == PIECE_T && spin == 1 && combo < 2 { rew += pv(p::T_MINI_SOLO); }
            }
            if lines == 4 && combo >= 2 && node.g > 0 { rew += pv(p::REN_QUAD); }
            if !(tr(pv(p::DIG_ONLY_SPECIAL)) && node.b2b > 0 && !(spin != 0 || lines == 4)) { rew += pv(p::DIG_W) * dug as f64; }
            if tr(pv(p::DIG_SPECIAL)) && dug != 0 && (spin != 0 || lines == 4) { rew += pv(p::DIG_SPECIAL) * dug as f64; }
            let fk = pv(p::FOLLOW_KIND);
            if fk >= 0.0 && kind_of(t, spin, lines, dug, combo, node.g) == fk as i32 { rew += pv(p::FOLLOW_W); }
            if tr(pv(p::HAS_FOLLOW_BIAS)) { let k = kind_of(t, spin, lines, dug, combo, node.g); if k >= 0 { let fb = pv(p::FOLLOW_BIAS + k as usize); if tr(fb) { rew += pv(p::FOLLOW_W) * fb; } } }
            if tr(pv(p::HAS_BAN_OR_KB)) {
                let k = kind_of(t, spin, lines, dug, combo, node.g);
                if k >= 0 { if tr(pv(p::BAN + k as usize)) { rew -= pv(p::BAN_W); } let kb = pv(p::KIND_BIAS + k as usize); if tr(kb) { rew += kb; } }
            }
            if tr(pv(p::B2B_BREAK)) {
                let special = spin != 0 || lines == 4;
                let opp = pv(p::OPP_ROOM);
                let kills = if tr(pv(p::CASH_AT)) { tr(pv(p::CHARGING)) && node.b2b as f64 > pv(p::CHARGE_AT) && node.b2b as f64 >= pv(p::CASH_AT) } else { !opp.is_nan() && tr(pv(p::CHARGING)) && node.b2b as f64 > pv(p::CHARGE_AT) && node.b2b as f64 - pv(p::CHARGE_AT) + pv(p::CHARGE_BASE) >= opp };
                let t0 = { let nd = &self.nodes[ni as usize]; if nd.top >= 0 { nd.top } else { let h0 = heights_of(&nd.rows); let mut m = 0; for x in 0..10 { if h0[x] > m { m = h0[x]; } } m } };
                self.nodes[ni as usize].top = t0;
                let node = &self.nodes[ni as usize];
                let danger = t0 as f64 + node.pend >= pv(p::BREAK_SAFE);
                if (kills || danger) && !special && node.b2b as f64 > pv(p::CHARGE_AT) && tr(pv(p::CHARGING)) { rew += 3000.0 * (1.0 - 0.3 * node.depth as f64).max(0.0); }
                // 2026-12-09 (owner: B2Bの切り方もため方も下手): same as ai-tree-planner.js (breakLow / breakSingle / breakEase)
                let mut bp = 0.0;
                if !special && node.b2b > 0 && !kills && !danger {
                    bp = pv(p::B2B_BREAK);
                    if tr(pv(p::BREAK_LOW)) && tr(pv(p::CHARGING)) && node.b2b as f64 <= pv(p::CHARGE_AT) { bp += pv(p::BREAK_LOW); }
                    if tr(pv(p::BREAK_SINGLE)) && lines == 1 { bp += pv(p::BREAK_SINGLE); }
                    let hp = t0 as f64 + node.pend;
                    if tr(pv(p::BREAK_EASE)) && hp > pv(p::BREAK_EASE) { bp *= ((pv(p::BREAK_SAFE) - hp) / (pv(p::BREAK_SAFE) - pv(p::BREAK_EASE))).max(0.0); }
                    rew -= bp; brk = true;
                }
                // a break made earlier on this line (node.brk) is paid back at the base b2bBreak, as before
                if brk && (combo as f64 >= pv(p::BREAK_REN) || (lines == 4 && combo >= 2)) { rew += if bp != 0.0 { bp } else { pv(p::B2B_BREAK) }; brk = false; }
            }
            let node = &self.nodes[ni as usize];
            if tr(pv(p::TANK)) && pend > 0.0 && atk > 0.0 && !(tr(pv(p::TANK_MIN)) && node.combo >= 2) {
                let h = heights_of(&rows); let mut top = 0; for x in 0..10 { if h[x] > top { top = h[x]; } }
                if tr(pv(p::TANK_MIN)) && pend < pv(p::TANK_MIN) { if tr(pv(p::CANCEL_SPIN)) && spin != 0 && t != PIECE_T { rew += pv(p::CANCEL_SPIN) * pend.min(atk); } }
                else if top as f64 + pend <= pv(p::TANK_SAFE) && (!tr(pv(p::TANK_NEED)) || b2b >= 2 || find_tslot(&rows, &h).is_some()) { rew -= pv(p::TANK_W) * pend.min(atk); }
            }
            pend = (pend - atk).max(0.0);
        } else {
            let node = &self.nodes[ni as usize];
            if tr(pv(p::REN_SWITCH)) && node.combo >= 2 {
                if let Some((sl, _)) = find_tslot(&rows, &heights_of(&rows)) {
                    if sl >= 2 { let ts = attack_of(PIECE_T, 2, sl, b2b, 1); let last = attack_of(PIECE_I, 0, 1, 0, node.combo + 1); if ts > last { rew += pv(p::REN_SWITCH) * (ts - last); } }
                }
            }
            combo = 0; brk = false;
            if tr(pv(p::SIM_GARBAGE)) && pend > 0.0 {
                let n = js_toint32(pend.min(pv(p::GARBAGE_CAP)));
                if n > 0 {
                    let hc = if (gi as usize) < self.holes.len() { self.holes[gi as usize] } else { well_of(&rows) };
                    gi += 1; rows = add_garbage(&rows, n as usize, hc); pend -= n as f64; g += n;
                }
            }
        }
        let node = &self.nodes[ni as usize];
        if t == PIECE_T && !(full_t && lines > 0) && !(lines > 0 && combo >= 2) { rew += pv(p::WASTED_T); }
        if tr(pv(p::REN_T)) || tr(pv(p::REN_T_PLAIN)) || tr(pv(p::REN_HOLD_T)) {
            if lines > 0 && combo >= 2 { if full_t && tr(pv(p::REN_T)) { rew += pv(p::REN_T); } else if t == PIECE_T && spin == 0 && tr(pv(p::REN_T_PLAIN)) { rew += pv(p::REN_T_PLAIN); } }
            if lines == 0 && node.combo >= 2 && hold == PIECE_T as i32 && tr(pv(p::REN_HOLD_T)) { rew += pv(p::REN_HOLD_T); }
        }
        if node.combo < 2 {
            if lines == 0 && t == PIECE_T && tr(pv(p::T_STACK)) { rew += pv(p::T_STACK); }
            if t == PIECE_I && tr(pv(p::WASTED_I)) && !(lines == 4 || (spin != 0 && lines > 0)) { rew += pv(p::WASTED_I); }
        }
        if tr(pv(p::COVER_GARB)) && g > 0 {
            let cov = |rs: &[i32; H], gg: i32| -> bool { let t = H as i32 - gg; if t <= 0 || t >= H as i32 { return false; } let hc = !rs[t as usize] & FULL; if hc == 0 { return false; } for y in 0..t as usize { if rs[y] & hc != 0 { return true; } } false };
            if cov(&rows, g) && !cov(&node.rows, node.g) { rew += pv(p::COVER_GARB); }
        }
        let qi = node.qi + adv;
        let own = Mv { x: pl.x, y: pl.y, r: pl.r, t: t as i32, hold: held, spin };
        let mut n = Node { rows, hold, qi, b2b, combo, pend, g, gi, brk, acc: node.acc + rew, eval: 0.0, children: None, spec: None, depth: node.depth + 1,
            own, mv: if node.depth == 0 { own } else { node.mv }, dead: rows[0] != 0 || rows[1] != 0, t_ahead: false, top: -1 };
        if tr(pv(p::MERGE)) {
            let mut h1: i64 = 2166136261; let mut first = true;
            let mut h2: f64 = (qi * 31 + b2b * 7 + combo * 3) as f64 + pend * 131.0 + if hold >= 0 { PIECE_CH[hold as usize] as f64 } else { 0.0 };
            // JS: qi*31+b2b*7+combo*3+pend*131+(hold?code:0), left to right
            h2 = {
                let a = (qi * 31) as f64 + (b2b * 7) as f64; let a = a + (combo * 3) as f64; let a = a + pend * 131.0;
                a + if hold >= 0 { PIECE_CH[hold as usize] as f64 } else { 0.0 }
            };
            let _ = &mut first;
            // after the first row h2 is an int32, so (h2*33+v+y)|0 is exact in integers (no float modulo per row)
            let mut hi: i32 = 0; let mut started = false;
            for y in 0..H {
                let v = rows[y]; if v == 0 { continue; }
                let hv = (h1 as i64 as i32) ^ v ^ ((y as i32) << 10);
                h1 = hv.wrapping_mul(16777619) as i64;
                if !started { hi = js_toint32(h2 * 33.0 + v as f64 + y as f64); started = true; }
                else { hi = (hi as i64 * 33 + v as i64 + y as i64) as i32; }
            }
            if started { h2 = hi as f64; }
            let k = (h1, h2.to_bits());
            if let Some(&prev) = self.seen.get(&k) { if prev >= n.acc { return None; } }
            self.seen.insert(k, n.acc);
        }
        n.t_ahead = self.seq[(qi.max(0) as usize).min(self.seq.len())..].contains(&(PIECE_T as i32));
        n.eval = if n.dead { -1e9 } else {
            let mut e = n.acc + board_value(&n.rows, n.b2b, n.hold, n.t_ahead, n.pend, n.g);
            e += if self.open_on && g == 0 { open_bonus(&n.rows, &self.opens) } else { 0.0 };
            e += if !self.tplt.is_empty() { tpl_bonus(&n.rows, &self.tplt) } else { 0.0 };
            e += if tr(pv(p::SPIN_SLOT_ON)) { spin_slot_bonus(&n.rows, n.hold, n.qi, &self.seq, self.spin_look) } else { 0.0 };
            e
        };
        Some(n)
    }

    fn expand_with(&mut self, ni: u32, cur: i32, next: i32) -> Vec<u32> {
        let mut out = vec![];
        let nh = self.nodes[ni as usize].hold;
        let mut opts: [(i32, i32, i32, bool); 2] = [(cur, nh, 1, false), (0, 0, 0, false)]; let mut no = 1;
        if nh >= 0 && nh != cur { opts[1] = (nh, cur, 1, true); no = 2; } else if nh < 0 && next >= 0 { opts[1] = (next, cur, 2, true); no = 2; }
        let max_tail = pv(p::MAX_TAIL) as i32;
        for oi in 0..no {
            let (t, hold, adv, held) = opts[oi];
            let rows = self.nodes[ni as usize].rows;
            placements(&mut self.gen, &rows, t as usize, 4, 19, max_tail);
            let pls: Vec<Place> = self.gen.out.clone();
            let g = self.nodes[ni as usize].g;
            for pl in pls.iter() {
                let (r2, lines, dug) = lock(&rows, t as usize, pl.x, pl.y, pl.r, g);
                let c = self.child(ni, t as usize, pl, r2, lines, dug, hold, adv, held);
                self.n_nodes += 1.0;
                if let Some(n) = c { self.nodes.push(n); out.push((self.nodes.len() - 1) as u32); }
            }
        }
        out
    }

    fn sort_list(&self, l: &mut Vec<u32>) {
        let nodes = &self.nodes;
        l.sort_by(|&a, &b| { let d = nodes[b as usize].eval - nodes[a as usize].eval; if d > 0.0 { std::cmp::Ordering::Greater } else if d < 0.0 { std::cmp::Ordering::Less } else { std::cmp::Ordering::Equal } });
    }

    fn expand(&mut self, ni: u32) {
        let qi = self.nodes[ni as usize].qi;
        let cur = if (qi as usize) < self.seq.len() { self.seq[qi as usize] } else { -1 };
        if cur >= 0 {
            let next = if ((qi + 1) as usize) < self.seq.len() { self.seq[(qi + 1) as usize] } else { -1 };
            let mut l = self.expand_with(ni, cur, next); self.sort_list(&mut l);
            self.nodes[ni as usize].children = Some(l); return;
        }
        if !tr(pv(p::SPECULATE)) { self.nodes[ni as usize].children = Some(vec![]); return; }
        let known: Vec<i32> = self.seq[..(qi as usize).min(self.seq.len())].to_vec();
        let poss = next_possible(if !known.is_empty() { &known } else { &self.seq });
        let mut spec = vec![];
        for t in poss { let mut l = self.expand_with(ni, t, -1); self.sort_list(&mut l); spec.push((t, l)); }
        self.nodes[ni as usize].spec = Some(spec);
        self.nodes[ni as usize].children = Some(vec![]);
    }

    fn score(&self, ni: u32) -> f64 {
        let n = &self.nodes[ni as usize];
        if let Some(spec) = &n.spec {
            let mut s = 0.0; let mut k = 0;
            for (_, l) in spec.iter() { if !l.is_empty() { s += self.nodes[l[0] as usize].eval; k += 1; } }
            return if k > 0 { s / k as f64 } else { -1e9 };
        }
        if let Some(c) = &n.children { if !c.is_empty() { return self.nodes[c[0] as usize].eval; } }
        n.eval
    }

    fn pick(&mut self, len: usize) -> usize {
        let k = len.min(8);
        let mut tot = 0.0; for i in 0..k { tot += 1.0 / (((i + 1) * (i + 1)) as f64); }
        let mut r = self.rand() * tot;
        for i in 0..k { r -= 1.0 / (((i + 1) * (i + 1)) as f64); if r <= 0.0 { return i; } }
        0
    }

    // one walk down + back up; true when the root has no move
    fn iterate(&mut self) -> bool {
        let mut node = self.root;
        let mut path: Vec<u32> = vec![node];
        loop {
            let has_spec = self.nodes[node as usize].spec.is_some();
            if has_spec {
                let ks: Vec<usize> = self.nodes[node as usize].spec.as_ref().unwrap().iter().enumerate().filter(|(_, (_, l))| !l.is_empty()).map(|(i, _)| i).collect();
                if ks.is_empty() { break; }
                let ki = ks[(self.rand() * ks.len() as f64) as usize];
                let len = self.nodes[node as usize].spec.as_ref().unwrap()[ki].1.len();
                let pi = self.pick(len);
                node = self.nodes[node as usize].spec.as_ref().unwrap()[ki].1[pi];
            } else if let Some(c) = &self.nodes[node as usize].children {
                if c.is_empty() { break; }
                let len = c.len();
                let pi = self.pick(len);
                node = self.nodes[node as usize].children.as_ref().unwrap()[pi];
            } else { self.expand(node); break; }
            path.push(node);
            if self.nodes[node as usize].dead { break; }
        }
        self.iters += 1.0;
        let d = self.nodes[node as usize].depth; if d > self.max_depth { self.max_depth = d; }
        for i in (0..path.len()).rev() {
            let n = path[i];
            let (has_c, c_len, has_spec) = { let nd = &self.nodes[n as usize]; (nd.children.is_some(), nd.children.as_ref().map(|c| c.len()).unwrap_or(0), nd.spec.is_some()) };
            if has_c && (c_len > 0 || has_spec) {
                if has_spec {
                    let mut spec = self.nodes[n as usize].spec.take().unwrap();
                    for (_, l) in spec.iter_mut() { self.sort_list(l); }
                    self.nodes[n as usize].spec = Some(spec);
                } else {
                    let mut c = self.nodes[n as usize].children.take().unwrap(); self.sort_list(&mut c); self.nodes[n as usize].children = Some(c);
                }
                let e = self.score(n); self.nodes[n as usize].eval = e;
            }
        }
        let r = &self.nodes[self.root as usize];
        path.len() == 1 && r.children.as_ref().map(|c| c.is_empty()).unwrap_or(false)
    }
}

// ---- tree reuse: copy the played line's subtree into a fresh arena (walk() of the JS) ----
fn copy_sub(old: &mut Vec<Node>, ni: u32, out: &mut Vec<Node>) -> u32 {
    let mut n = old[ni as usize].clone();
    let ch = n.children.take(); let sp = n.spec.take();
    let idx = out.len() as u32; out.push(n);
    if let Some(c) = ch { let v: Vec<u32> = c.iter().map(|&k| copy_sub(old, k, out)).collect(); out[idx as usize].children = Some(v); }
    if let Some(s) = sp { let v: Vec<(i32, Vec<u32>)> = s.iter().map(|(t, l)| (*t, l.iter().map(|&k| copy_sub(old, k, out)).collect())).collect(); out[idx as usize].spec = Some(v); }
    idx
}

fn walk(tr_: &mut Tree, ni: u32, mv: Option<Mv>, shift: i32, reused: &mut i32) {
    let mut mv = mv;
    {
        let n = &mut tr_.nodes[ni as usize];
        n.qi -= shift; n.depth -= 1;
        if n.depth == 1 { mv = Some(n.own); }
        n.mv = mv.unwrap_or_default();
    }
    let qi = tr_.nodes[ni as usize].qi;
    if tr_.nodes[ni as usize].spec.is_some() && (qi as usize) < tr_.seq.len() {
        let want = tr_.seq[qi as usize];
        let spec = tr_.nodes[ni as usize].spec.take().unwrap();
        let mut found: Option<Vec<u32>> = None;
        for (t, l) in spec.into_iter() { if t == want { found = Some(l); break; } }
        tr_.nodes[ni as usize].children = found; // missing piece = not expanded yet (null)
    }
    if let Some(c) = tr_.nodes[ni as usize].children.clone() { for k in c { walk(tr_, k, mv, shift, reused); } }
    if let Some(s) = tr_.nodes[ni as usize].spec.clone() { for (_, l) in s { for k in l { walk(tr_, k, mv, shift, reused); } } }
    if let Some(mut c) = tr_.nodes[ni as usize].children.take() { if !c.is_empty() { tr_.sort_list(&mut c); } tr_.nodes[ni as usize].children = Some(c); }
    if let Some(mut s) = tr_.nodes[ni as usize].spec.take() { for (_, l) in s.iter_mut() { tr_.sort_list(l); } tr_.nodes[ni as usize].spec = Some(s); }
    if tr_.nodes[ni as usize].children.is_some() || tr_.nodes[ni as usize].spec.is_some() { let e = tr_.score(ni); tr_.nodes[ni as usize].eval = e; }
    *reused += 1;
}

/// tree_begin(slot, reuse, sig_same): IO layout (i32 words):
/// [0..40) rows top first, 40 hold (-1), 41 b2b, 42 combo, 43 g0, 44 seq len, 45.. seq (piece indices),
/// then holes: n, values; protect: n, values; opens: n, then per open L, rows[L], empty[L];
/// tplt: n, then per target: lines*1000, oy, have, n, nblock, block (x,y)..., nneed, need (x,y)...
/// pend comes in PF[150] (a float), open_on in PF[151]. Returns 1 when the old tree was reused.
#[no_mangle]
pub extern "C" fn tree_begin(slot: usize, reuse: i32, sig_same: i32) -> i32 {
    unsafe {
        let io = &IO;
        let mut rows0 = [0i32; H]; rows0.copy_from_slice(&io[0..H]);
        let hold = io[40]; let b2b = io[41]; let combo = io[42]; let g0 = io[43]; let ns = io[44] as usize;
        let seq: Vec<i32> = io[45..45 + ns].to_vec();
        let mut k = 45 + ns;
        let nh = io[k] as usize; k += 1; let holes: Vec<i32> = io[k..k + nh].to_vec(); k += nh;
        let np = io[k] as usize; k += 1; let protect: Vec<i32> = io[k..k + np].to_vec(); k += np;
        let no = io[k] as usize; k += 1; let mut opens = vec![];
        for _ in 0..no { let l = io[k] as usize; k += 1; let r = io[k..k + l].to_vec(); k += l; let e = io[k..k + l].to_vec(); k += l; opens.push(Open { rows: r, empty: e }); }
        let nt = io[k] as usize; k += 1; let mut tplt = vec![];
        for _ in 0..nt {
            let lines = io[k] as f64; let oy = io[k + 1]; let have = io[k + 2] as f64; let n = io[k + 3] as f64; k += 4;
            let nb = io[k] as usize; k += 1; let mut block = vec![]; for _ in 0..nb { block.push((io[k], io[k + 1])); k += 2; }
            let nn = io[k] as usize; k += 1; let mut need = vec![]; for _ in 0..nn { need.push((io[k], io[k + 1])); k += 2; }
            let mut tp = Tpl { lines, oy, have, n, block, need, bm: vec![], nm: vec![], never: false }; tpl_masks(&mut tp); tplt.push(tp);
        }
        let pend = PF[150]; let open_on = tr(PF[151]);
        let seed = { let s = js_toint32(pv(p::SEED)) as u32; if s == 0 { 1 } else { s } };
        let look = { let x = pv(p::SPIN_LOOK); if tr(x) { x as i32 } else { 3 } };
        // REUSE.get + delete: the tree of the last search, if result() asked to keep it (JS keeps the live tree, so later iterations count)
        let keep = KEEP[slot]; KEEP[slot] = false;
        let old = TREES[slot].take();
        let (gen, kept) = match old { Some(t) => if keep { (Gen::new(), Some(t)) } else { (t.gen, None) }, None => (Gen::new(), None) };
        let mut tr_ = Tree { nodes: Vec::with_capacity(1 << 16), root: 0, seq: seq.clone(), rng: seed, seen: { let mut m: std::collections::HashMap<(i64, u64), f64, FxB> = Default::default(); m.reserve(1 << 17); m }, n_nodes: 0.0, iters: 0.0, max_depth: 0, reused: 0, done: false,
            tplt, opens, open_on, holes, protect, gen, spin_look: look };
        let mut reused_any = 0;
        if reuse != 0 {
            if let Some(mut prev) = kept {
                if sig_same != 0 {
                    let pr = &prev.nodes[prev.root as usize];
                    let list: Vec<u32> = pr.children.clone().unwrap_or_default();
                    for c in list {
                        let cn = &prev.nodes[c as usize];
                        if cn.dead || cn.hold != hold || cn.b2b != b2b || cn.combo != combo || cn.pend != pend || cn.rows != rows0 { continue; }
                        let left = &prev.seq[(cn.qi as usize).min(prev.seq.len())..];
                        let mut ok = left.len() <= seq.len();
                        if ok { for i in 0..left.len() { if left[i] != seq[i] { ok = false; break; } } }
                        if !ok { continue; }
                        let shift = cn.qi;
                        let mut arena = Vec::with_capacity(prev.nodes.len());
                        let nr = copy_sub(&mut prev.nodes, c, &mut arena);
                        tr_.nodes = arena; tr_.root = nr;
                        let mut reused = 0;
                        walk(&mut tr_, nr, None, shift, &mut reused);
                        let r = &mut tr_.nodes[nr as usize]; r.depth = 0; r.mv = Mv::default();
                        tr_.reused = reused; reused_any = 1;
                        break;
                    }
                }
                if reused_any == 0 { tr_.gen = prev.gen; }
            }
        }
        if reused_any == 0 {
            tr_.nodes.clear();
            tr_.nodes.push(Node { rows: rows0, hold, qi: 0, b2b, combo, pend, g: g0, gi: 0, brk: false, acc: 0.0, eval: 0.0, children: None, spec: None, depth: 0,
                own: Mv::default(), mv: Mv::default(), dead: false, t_ahead: false, top: -1 });
            tr_.root = 0;
        }
        TREES[slot] = Some(tr_);
        reused_any
    }
}

/// run up to n iterations; returns 1 when the search is done (no move, node or iteration cap)
#[no_mangle]
pub extern "C" fn tree_run(slot: usize, n: i32) -> i32 {
    unsafe {
        let t = match TREES[slot].as_mut() { Some(t) => t, None => return 1 };
        if t.done { return 1; }
        if t.nodes[t.root as usize].children.is_none() { let r = t.root; t.expand(r); }
        for _ in 0..n {
            if t.iterate() || t.n_nodes >= pv(p::MAX_NODES) || t.iters >= pv(p::MAX_ITERS) { t.done = true; break; }
        }
        t.done as i32
    }
}

/// root children (sorted) into IO: count, then per child 9 words (x, y, r, type, hold, spin, dead, depth-1 unused, qi)
/// + 40 rows; their eval and pend go to PF[200 + 2k], PF[201 + 2k]. Also PF[140..144] = nodes, iters, depth, reused.
#[no_mangle]
pub extern "C" fn tree_children(slot: usize) -> i32 {
    unsafe {
        let t = match TREES[slot].as_ref() { Some(t) => t, None => return 0 };
        let r = &t.nodes[t.root as usize];
        let list = r.children.clone().unwrap_or_default();
        let mut k = 0usize;
        let mut n = 0;
        for &c in list.iter() {
            if k + 49 >= IO.len() || 200 + 2 * n + 1 >= PF2.len() { break; }
            let cn = &t.nodes[c as usize];
            IO[k] = cn.mv.x; IO[k + 1] = cn.mv.y; IO[k + 2] = cn.mv.r; IO[k + 3] = cn.mv.t; IO[k + 4] = cn.mv.hold as i32; IO[k + 5] = cn.mv.spin;
            IO[k + 6] = cn.dead as i32; IO[k + 7] = 0; IO[k + 8] = cn.qi;
            for y in 0..H { IO[k + 9 + y] = cn.rows[y]; }
            k += 49;
            PF2[2 * n] = cn.eval; PF2[2 * n + 1] = cn.pend;
            n += 1;
        }
        PF[140] = t.n_nodes; PF[141] = t.iters; PF[142] = t.max_depth as f64; PF[143] = t.reused as f64;
        n as i32
    }
}
pub static mut PF2: [f64; 4096] = [0.0; 4096];
#[no_mangle]
pub extern "C" fn out_ptr() -> *mut f64 { unsafe { PF2.as_mut_ptr() } }

/// keep this tree for the next search (REUSE.set)
#[no_mangle]
pub extern "C" fn tree_keep(slot: usize) { unsafe { KEEP[slot] = true; } }

#[no_mangle]
pub extern "C" fn tree_drop_kept(slot: usize) { unsafe { KEEP[slot] = false; } }

// ---- template targets at the root (tplTargets of the JS; the template list comes once from setTemplates) ----
struct TplDef { h: i32, lines: i32, block: Vec<(i32, i32)>, need: Vec<(i32, i32)> }
static mut TDEFS: Vec<TplDef> = Vec::new();
static mut BIG: Vec<i32> = Vec::new();
/// a buffer of n words for big uploads (templates); the pointer is valid until the next call
#[no_mangle]
pub extern "C" fn big_ptr(n: usize) -> *mut i32 { unsafe { BIG.clear(); BIG.resize(n, 0); BIG.as_mut_ptr() } }
/// IO: n, then per template h, lines, nblock, block (x,y)..., nneed, need (x,y)...
#[no_mangle]
pub extern "C" fn set_templates() {
    unsafe {
        let io = &BIG; let n = io[0] as usize; let mut k = 1; let mut v = Vec::with_capacity(n);
        for _ in 0..n {
            let h = io[k]; let lines = io[k + 1]; k += 2;
            let nb = io[k] as usize; k += 1; let mut block = vec![]; for _ in 0..nb { block.push((io[k], io[k + 1])); k += 2; }
            let nn = io[k] as usize; k += 1; let mut need = vec![]; for _ in 0..nn { need.push((io[k], io[k + 1])); k += 2; }
            v.push(TplDef { h, lines, block, need });
        }
        TDEFS = v;
    }
}
/// tpl_targets(seq_len, keep_idx, top_n): IO[0..40] rows (top first), IO[40..40+n] = 1 when the template may be used
/// (tplOnly); PF[152] tplPieces, PF[153] tplMin (NaN = 0.5), PF[154] tplKeepW. Writes k results x (idx, oy, have, n) to IO
/// and their scores to PF2; returns k.
#[no_mangle]
pub extern "C" fn tpl_targets(seq_len: i32, keep_idx: i32, top_n: i32) -> i32 {
    unsafe {
        let mut rows = [0i32; H]; rows.copy_from_slice(&IO[0..H]);
        let defs = &TDEFS;
        let ok_t: Vec<bool> = (0..defs.len()).map(|i| IO[H + i] != 0).collect();
        let at = |x: i32, y: i32| -> bool { if y < 0 { true } else if y >= H as i32 { false } else { (rows[H - 1 - y as usize] >> x) & 1 == 1 } };
        let mut top = 0i32; for y in 0..H as i32 { if rows[H - 1 - y as usize] != 0 { top = y + 1; } }
        let tp = { let x = PF[152]; if tr(x) { x } else { 6.0 } };
        let room = 4.0 * (seq_len as f64).min(tp);
        let tmin = { let x = PF[153]; if x.is_nan() { 0.5 } else { x } };
        let kw = { let x = PF[154]; if tr(x) { x } else { 3.0 } };
        let mut found: Vec<(usize, i32, i32, i32, f64)> = vec![];
        for (ti, t) in defs.iter().enumerate() {
            if !ok_t[ti] { continue; }
            let mut oy = -t.h + 1;
            while oy <= top {
                let mut ok = true;
                for &(x, y) in t.block.iter() { if at(x, oy + y) { ok = false; break; } }
                if ok {
                    let mut have = 0; let mut n = 0;
                    for &(x, y) in t.need.iter() { if oy + y < 0 { continue; } n += 1; if at(x, oy + y) { have += 1; } }
                    if !(n == 0 || (n - have) as f64 > room || (have as f64) < n as f64 * tmin) {
                        let mult = if keep_idx >= 0 && NAME_ID.get(ti) == Some(&keep_idx) { kw } else { 1.0 };
                        found.push((ti, oy, have, n, t.lines as f64 * have as f64 / n as f64 * mult));
                    }
                }
                oy += 1;
            }
        }
        found.sort_by(|a, b| { let d = b.4 - a.4; if d > 0.0 { std::cmp::Ordering::Greater } else if d < 0.0 { std::cmp::Ordering::Less } else { std::cmp::Ordering::Equal } });
        let k = found.len().min(top_n.max(0) as usize);
        for i in 0..k { let f = found[i]; IO[i * 4] = f.0 as i32; IO[i * 4 + 1] = f.1; IO[i * 4 + 2] = f.2; IO[i * 4 + 3] = f.3; PF2[i] = f.4; }
        k as i32
    }
}
// template names: JS keeps both mirrors under one name; NAME_ID[i] = name group of template i
static mut NAME_ID: Vec<i32> = Vec::new();
#[no_mangle]
pub extern "C" fn set_template_names(n: usize) { unsafe { NAME_ID = IO[..n].to_vec(); } }
