// placements(): every grounded placement, as ai-spin-planner.js (moves / rotations at the spawn height, a drop, then
// up to maxTail keys from the floor). Same visit order and the same insertion order of the results as the JS Map.

pub const MAXH: usize = 64;
const XO: i32 = 3;
const YO: i32 = 4;
const NX: i32 = 36;
const NY: i32 = 48;
const STAMP_N: usize = (4 * NY * NX * 3 * 2) as usize;

#[derive(Clone, Copy, Default)]
pub struct Bits {
    pub minx: i32,
    pub maxx: i32,
    pub n: usize,
    pub dy: [i32; 4],
    pub m: [i32; 4],
}

pub struct Tables {
    pub cells: [[[(i32, i32); 4]; 4]; 7],
    pub bits: [[Bits; 4]; 7],
    // kicks[set][from][to] (set 0 = normal, 1 = I), up to 16 each
    pub kicks: [[[[(i32, i32); 16]; 4]; 4]; 2],
    pub nkicks: [[[usize; 4]; 4]; 2],
    pub corner: [[[i32; 4]; 4]; 4],
    pub has_corner: bool,
    pub w: i32,
    pub allow180: bool,
    pub slam: bool,
}

pub static mut T: Tables = Tables {
    cells: [[[(0, 0); 4]; 4]; 7],
    bits: [[Bits { minx: 0, maxx: 0, n: 0, dy: [0; 4], m: [0; 4] }; 4]; 7],
    kicks: [[[[(0, 0); 16]; 4]; 4]; 2],
    nkicks: [[[0; 4]; 4]; 2],
    corner: [[[0; 4]; 4]; 4],
    has_corner: false,
    w: 10,
    allow180: true,
    slam: false,
};

// IO buffer shared with JS (i32 words)
pub static mut IO: [i32; 65536] = [0; 65536];
#[no_mangle]
pub extern "C" fn io_ptr() -> *mut i32 { unsafe { IO.as_mut_ptr() } }

pub const PIECE_T: usize = 0;
pub const PIECE_I: usize = 5;
pub const PIECE_O: usize = 6;

/// set_cells: IO = 7 types x 4 rotations x 4 cells x (cx, cy), order t s z l j i o
#[no_mangle]
pub extern "C" fn set_cells() {
    unsafe {
        let mut k = 0;
        for t in 0..7 {
            for r in 0..4 {
                for c in 0..4 {
                    T.cells[t][r][c] = (IO[k], IO[k + 1]);
                    k += 2;
                }
                T.bits[t][r] = bits_of(&T.cells[t][r]);
            }
        }
    }
}

fn bits_of(cells: &[(i32, i32); 4]) -> Bits {
    let mut minx = 9;
    let mut maxx = -9;
    let mut rows: [(i32, i32); 4] = [(0, 0); 4];
    let mut n = 0usize;
    for &(cx, cy) in cells.iter() {
        if cx < minx { minx = cx; }
        if cx > maxx { maxx = cx; }
        let mut found = false;
        for i in 0..n { if rows[i].0 == cy { rows[i].1 |= 1 << (cx + 3); found = true; } }
        if !found { rows[n] = (cy, 1 << (cx + 3)); n += 1; }
    }
    // dy sorted high to low (JS: keys sorted b-a)
    let mut s = rows;
    for i in 0..n { for j in i + 1..n { if s[j].0 > s[i].0 { s.swap(i, j); } } }
    let mut b = Bits { minx, maxx, n, dy: [0; 4], m: [0; 4] };
    for i in 0..n { b.dy[i] = s[i].0; b.m[i] = s[i].1; }
    b
}

/// set_kicks(set, from, to, n): IO = n x (dx, dy)
#[no_mangle]
pub extern "C" fn set_kicks(set: usize, from: usize, to: usize, n: usize) {
    unsafe {
        let n = n.min(16);
        T.nkicks[set][from][to] = n;
        for k in 0..n { T.kicks[set][from][to][k] = (IO[2 * k], IO[2 * k + 1]); }
    }
}

/// set_corner(has): IO = 4 rotations x 4 entries x 4 values
#[no_mangle]
pub extern "C" fn set_corner(has: i32) {
    unsafe {
        T.has_corner = has != 0;
        let mut k = 0;
        for r in 0..4 { for i in 0..4 { for v in 0..4 { T.corner[r][i][v] = IO[k]; k += 1; } } }
    }
}

#[no_mangle]
pub extern "C" fn set_rules(w: i32, allow180: i32, slam: i32) {
    unsafe { T.w = w; T.allow180 = allow180 != 0; T.slam = slam != 0; }
}

#[inline(always)]
pub fn legal(rows: &[i32], h: i32, b: &Bits, x: i32, y: i32, w: i32) -> bool {
    if x + b.minx < 0 || x + b.maxx >= w { return false; }
    let sh = x - 3;
    for k in 0..b.n {
        let py = y + b.dy[k];
        if py >= h { return false; }
        if py < 0 { continue; }
        let m = if sh >= 0 { b.m[k] << sh } else { b.m[k] >> (-sh) };
        if rows[py as usize] & m != 0 { return false; }
    }
    true
}

#[inline(always)]
fn occupied(rows: &[i32], h: i32, x: i32, y: i32, w: i32) -> bool {
    x < 0 || x >= w || y >= h || (y >= 0 && (rows[y as usize] >> x) & 1 == 1)
}

fn spin_kind(rows: &[i32], h: i32, t: usize, x: i32, y: i32, r: usize, kick: i32, w: i32) -> i32 {
    let tb = unsafe { &T };
    let b = &tb.bits[t][r];
    if legal(rows, h, b, x, y + 1, w) { return 0; }
    let immobile = !legal(rows, h, b, x - 1, y, w) && !legal(rows, h, b, x + 1, y, w) && !legal(rows, h, b, x, y - 1, w);
    if t == PIECE_T && tb.has_corner {
        let mut n = 0;
        let mut front = 0;
        for o in tb.corner[r].iter() {
            if occupied(rows, h, x + o[0], y + o[1], w) {
                n += 1;
                if r as i32 == o[2] || r as i32 == o[3] { front += 1; }
            }
        }
        if n >= 3 { return if front == 2 || kick == 3 { 2 } else { 1 }; }
    }
    if immobile { 1 } else { 0 }
}

#[derive(Clone, Copy)]
pub struct Place { pub x: i32, pub y: i32, pub r: i32, pub spin: i32, pub plain: bool }

pub struct Gen {
    stamp: Vec<u32>,
    gen: u32,
    qx: Vec<i32>, qy: Vec<i32>, qr: Vec<i32>,
    gx: Vec<i32>, gy: Vec<i32>, gr: Vec<i32>, gt: Vec<i32>,
    // result index per record id (+1), reset with a generation stamp
    out_idx: Vec<u32>, out_gen: Vec<u32>,
    pub out: Vec<Place>,
}

impl Gen {
    pub fn new() -> Gen {
        let rid = (4 * NY * NX) as usize;
        Gen { stamp: vec![0; STAMP_N], gen: 1, qx: vec![0; 8192], qy: vec![0; 8192], qr: vec![0; 8192],
              gx: Vec::with_capacity(1024), gy: Vec::with_capacity(1024), gr: Vec::with_capacity(1024), gt: Vec::with_capacity(1024),
              out_idx: vec![0; rid], out_gen: vec![0; rid], out: Vec::with_capacity(256) }
    }
}

#[inline(always)]
fn sid(x: i32, y: i32, r: i32, spin: i32, layer: i32) -> usize {
    ((((layer * 3 + spin) * 4 + r) * NY + (y + YO)) * NX + (x + XO)) as usize
}

/// all grounded placements of piece t on rows (top row first), into g.out
pub fn placements(g: &mut Gen, rows: &[i32], t: usize, spawn_x0: i32, spawn_y0: i32, max_tail: i32) {
    let tb = unsafe { &T };
    let w = tb.w;
    let h = rows.len() as i32;
    let shapes = &tb.bits[t];
    g.out.clear();
    let mut spawn_x = spawn_x0;
    let mut spawn_y = spawn_y0;
    // v5.42: same as ai-spin-planner.js — 19 means "where the game spawns": 23 rows up (row h - 23 from the top)
    if spawn_y0 == 19 && h >= 23 { spawn_y = h - 23; }
    if spawn_x == 4 && w != 10 {
        let b = &shapes[0];
        spawn_x = w / 2 - 1;
        if spawn_x + b.minx < 0 { spawn_x = -b.minx; }
        if spawn_x + b.maxx >= w { spawn_x = w - 1 - b.maxx; }
    }
    g.gen = g.gen.wrapping_add(1);
    if g.gen >= 0xfffffff0 || g.gen == 0 { for v in g.stamp.iter_mut() { *v = 0; } for v in g.out_gen.iter_mut() { *v = 0; } g.gen = 1; }
    let gen = g.gen;
    let kset = if t == PIECE_I { 1 } else { 0 };
    // rotate(): returns (ok, x, y, r, kick)
    let rotate = |x: i32, y: i32, r: i32, dir: i32| -> Option<(i32, i32, i32, i32)> {
        if t == PIECE_O { return None; }
        let nr = (r + dir + 4) & 3;
        let cells = &shapes[nr as usize];
        if legal(rows, h, cells, x, y, w) { return Some((x, y, nr, -1)); }
        let n = tb.nkicks[kset][r as usize][nr as usize];
        let list = &tb.kicks[kset][r as usize][nr as usize];
        for k in 0..n {
            let nx = x + list[k].0;
            let ny = y + list[k].1;
            if legal(rows, h, cells, nx, ny, w) { return Some((nx, ny, nr, k as i32)); }
        }
        None
    };
    macro_rules! record {
        ($x:expr, $y:expr, $r:expr, $spin:expr) => {{
            let (x, y, r, spin) = ($x, $y, $r, $spin);
            let id = ((r * NY + y + YO) * NX + x + XO) as usize;
            if g.out_gen[id] != gen {
                g.out_gen[id] = gen;
                g.out_idx[id] = g.out.len() as u32;
                g.out.push(Place { x, y, r, spin, plain: spin == 0 });
            } else {
                let o = &mut g.out[g.out_idx[id] as usize];
                if spin == 0 { o.plain = true; } else if spin > o.spin { o.spin = spin; }
            }
        }};
    }
    if !legal(rows, h, &shapes[0], spawn_x, spawn_y, w) { return; }
    let mut head = 0usize;
    let mut tail = 0usize;
    if tb.slam { while legal(rows, h, &shapes[0], spawn_x, spawn_y + 1, w) { spawn_y += 1; } }
    g.qx[tail] = spawn_x; g.qy[tail] = spawn_y; g.qr[tail] = 0; tail += 1;
    let s0 = sid(spawn_x, spawn_y, 0, 0, 0); g.stamp[s0] = gen;
    while head < tail {
        let (x, y, r) = (g.qx[head], g.qy[head], g.qr[head]);
        head += 1;
        for a in 0..5 {
            if a == 4 && !tb.allow180 { continue; }
            let (nx, mut ny, nr);
            if a < 2 {
                nx = x + if a == 1 { -1 } else { 1 }; ny = y; nr = r;
                if !legal(rows, h, &shapes[r as usize], nx, ny, w) { continue; }
                if tb.slam { while legal(rows, h, &shapes[r as usize], nx, ny + 1, w) { ny += 1; } }
            } else {
                if tb.slam && legal(rows, h, &shapes[r as usize], x, y + 1, w) { continue; }
                match rotate(x, y, r, if a == 2 { 1 } else if a == 3 { -1 } else { 2 }) {
                    None => continue,
                    Some((rx, ry, rr, _)) => { nx = rx; ny = ry; nr = rr; }
                }
            }
            if ny < -YO || ny >= NY - YO || nx < -XO || nx >= NX - XO { continue; }
            let id = sid(nx, ny, nr, 0, 0);
            if g.stamp[id] == gen { continue; }
            g.stamp[id] = gen;
            g.qx[tail] = nx; g.qy[tail] = ny; g.qr[tail] = nr; tail += 1;
            if tail >= 8000 { break; }
        }
    }
    g.gx.clear(); g.gy.clear(); g.gr.clear(); g.gt.clear();
    let mut top = 0i32;
    while top < h && rows[top as usize] == 0 { top += 1; }
    for i in 0..tail {
        let (x, r) = (g.qx[i], g.qr[i]);
        let cells = &shapes[r as usize];
        let mut y = g.qy[i];
        if y + cells.dy[0] < top - 1 { y = top - 1 - cells.dy[0]; }
        while legal(rows, h, cells, x, y + 1, w) { y += 1; }
        record!(x, y, r, 0);
        let id = sid(x, y, r, 0, 1);
        if g.stamp[id] == gen { continue; }
        g.stamp[id] = gen;
        g.gx.push(x); g.gy.push(y); g.gr.push(r); g.gt.push(0);
    }
    let mut i = 0usize;
    while i < g.gx.len() && i < 900 {
        let (x, y, r, tt) = (g.gx[i], g.gy[i], g.gr[i], g.gt[i]);
        i += 1;
        if tt >= max_tail { continue; }
        for a in 0..6 {
            let (nx, mut ny, nr);
            let mut spin = 0;
            if a == 4 && !tb.allow180 { continue; }
            if a == 5 {
                if !legal(rows, h, &shapes[r as usize], x, y + 1, w) { continue; }
                nx = x; nr = r; ny = y;
                while legal(rows, h, &shapes[r as usize], nx, ny + 1, w) { ny += 1; }
            } else if a < 2 {
                nx = x + if a == 1 { -1 } else { 1 }; ny = y; nr = r;
                if !legal(rows, h, &shapes[r as usize], nx, ny, w) { continue; }
                if tb.slam { while legal(rows, h, &shapes[r as usize], nx, ny + 1, w) { ny += 1; } }
            } else {
                if tb.slam && legal(rows, h, &shapes[r as usize], x, y + 1, w) { continue; }
                match rotate(x, y, r, if a == 2 { 1 } else if a == 3 { -1 } else { 2 }) {
                    None => continue,
                    Some((rx, ry, rr, rk)) => {
                        nx = rx; ny = ry; nr = rr;
                        if !legal(rows, h, &shapes[nr as usize], nx, ny + 1, w) { spin = spin_kind(rows, h, t, nx, ny, nr as usize, rk, w); }
                    }
                }
            }
            if ny < -YO || ny >= NY - YO || nx < -XO || nx >= NX - XO { continue; }
            let gr = !legal(rows, h, &shapes[nr as usize], nx, ny + 1, w);
            if gr { record!(nx, ny, nr, spin); }
            let id = sid(nx, ny, nr, spin, 1);
            if g.stamp[id] == gen { continue; }
            g.stamp[id] = gen;
            g.gx.push(nx); g.gy.push(ny); g.gr.push(nr); g.gt.push(tt + 1);
        }
    }
}

static mut GEN: Option<Gen> = None;

/// test entry: IO[0..h] = rows (top first); writes n placements x 5 words (x, y, r, spin, plain) from IO[0]
#[no_mangle]
pub extern "C" fn placements_io(h: usize, t: usize, max_tail: i32) -> usize {
    unsafe {
        if GEN.is_none() { GEN = Some(Gen::new()); }
        let g = GEN.as_mut().unwrap();
        let mut rows = [0i32; MAXH];
        rows[..h].copy_from_slice(&IO[..h]);
        placements(g, &rows[..h], t, 4, 19, max_tail);
        let n = g.out.len();
        for (k, p) in g.out.iter().enumerate() {
            IO[k * 5] = p.x; IO[k * 5 + 1] = p.y; IO[k * 5 + 2] = p.r; IO[k * 5 + 3] = p.spin; IO[k * 5 + 4] = p.plain as i32;
        }
        n
    }
}

/// benchmark entry: run placements count times for every piece on the board in IO; returns total placements
#[no_mangle]
pub extern "C" fn placements_bench(h: usize, count: usize, max_tail: i32) -> usize {
    unsafe {
        if GEN.is_none() { GEN = Some(Gen::new()); }
        let g = GEN.as_mut().unwrap();
        let mut rows = [0i32; MAXH];
        rows[..h].copy_from_slice(&IO[..h]);
        let mut tot = 0;
        for _ in 0..count { for t in 0..7 { placements(g, &rows[..h], t, 4, 19, max_tail); tot += g.out.len(); } }
        tot
    }
}
