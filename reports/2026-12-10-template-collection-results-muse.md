# Template re-collection — results (Muse, 2026-12-10)

## Final summary (2026-12-11) — collection complete, awaiting adoption decision

This is the consolidated final PR requested in
`reports/2026-12-10-templates-wait-claude.md`: (1) final counts,
(2) the unfetchable/unrecovered list, (3) the opener-lib position
cross-check. The sections below are the running history (initial
all-sites collection, gray re-evaluation, wiki harvest batches 1–11);
where their counts differ from this summary, this summary is final.
**This PR is not merged**: which templates enter Butter is for the
owner + Claude Code to decide. Existing book files (`opener-lib.json`,
`mids.json`, `hd-mids.json`) are untouched, and no loader switch is
included.

### 1. Final counts

`tools/butter/wiki-templates.json` holds **2,236 entries**, verified
2026-12-11 with the shipped checker in 8 parallel chunks:
**2,236/2,236 pass checks 1–8 including mirrored forms** (tetris-fumen
installed, so check 1 — cell-for-cell reproduction of the source fumen
stage — was active, not skipped).

| Class | Count |
|---|---|
| Plain entries (no gray base) | 1,063 |
| `base: "gray"` entries (owner's gray = flat-fill foundation rule, no enclosed gaps) | 1,173 |
| ネタ-marked (`category: "ネタ"`, kept like any other template) | 16 |
| Entries carrying page-stated `derivedFrom` provenance | 54 |
| Names carried in `names[]` (every source occurrence kept) | 3,454 |

Entries by primary source host: tetris.johnbeak.cz 1,224,
shiwehi.com 648, four.lol 218, w.atwiki.jp (sasasa123 wiki) 125,
harddrop.com 12, tetristemplate.info 2, knewjade.github.io 2,
hand-authored/no source 5. (The 6 hand-authored mid-game forms from
PR #25 are included in the 2,236.)

Pages fetched per source (fetch-cache manifest, 4,062 records /
4,039 unique URLs, plus the wiki read through the text-fetcher
channel):

| Source | Fetched | Status |
|---|---|---|
| sasasa123 wiki (w.atwiki.jp) | **1,562 / 1,562 worklist pages** | complete; fumen data from link URL parameters, D115 decoded via mode-letter normalization |
| harddrop.com | 1,275 records (1,272 ok) | bounded template/setup crawl complete |
| tetrisopener.wicurio.com | 955 records (636 ok, 116 Cloudflare, 203 errors) | partially blocked — see §2 |
| tetrisbabel.net | 674 records (502 ok, 170 × 404) | done (404s are dead forum links) |
| tetristemplate.info | 300 records (298 ok) | done |
| shiwehi.com | 209 records (208 ok) | done for /tetris/ |
| four.lol | 168 records (158 ok) | done — every route |
| knewjade.github.io | 149 records (148 ok) | done |
| tetrisch.github.io | 93 records (85 ok) | done |
| tetris.johnbeak.cz | 81 records (81 ok) | done — link graph exhausted |
| other discovered hosts | ~140 records | fetched what was linked |
| tetris-matome.com | 0 of 189 Wayback-listed URLs | site closed — see §2 |

Wiki fumens: 3,697 link fumens — **2,188 complete** (v115 1,502 /
D115 682 / m115 4), **1,508 truncated** in transit (prefix stored,
tail unrecovered), **1 missing URL** (p1937 お天気予砲
妥協形パフェパターン, service restart); plus **4,285 tag fumens**,
all decoded. Parsed-fumen archive: **235,310 records** (per-bag
units, v115-canonical strings with `origMode` kept; held in the
collection work dir, regenerable entries verified 8/8 by diff).

needsCheck remaining (records; a candidate can produce several, so
these are not unique-template counts):

| Pool | Records | Main reasons |
|---|---|---|
| Non-wiki cache pipeline | 8,408 | gray backlog still failing 5,869 (no tetromino partition 4,097; fewer than 2 pieces 770; gray enclosed gaps 502; bag rule 390; other 110) + unmatched/stage-shifted 310 + non-gray 2,229 (no stages 1,052; bag rule 587; non-single-piece transition 299; partition 212; decode failed 53; other 26) |
| Wiki harvest | 3,697 | no build stages (pattern/continuation fumens) 1,838; truncated URL 1,508; non-single-piece transition 101; gray enclosed gaps 83; partition 47; decode failed / copy-unverified 43; check failed 31; field not readable 21; no valid order 16; bag rule 7; other 2 |

Positions were never guessed: anything not cleanly derivable from
operations/diffs/unique partitions is needsCheck with a reason.

### 2. Unfetchable / unrecovered — honest list

- **tetris-matome.com**: site closed; 0 of 189 Wayback-listed page
  URLs fetched (archive.org throttles snapshot downloads from this
  egress, HTTP 429). Needed: a slow, rate-limit-respecting Wayback
  retry over days, or an owner-side copy. Not bypassed.
- **tetrisopener.wicurio.com remainder**: 116 Cloudflare-challenged
  pages and most of the remaining queue (~3,000 `plugin=attach`
  diagram images, image-only class). Needed: owner-side access or
  image color-reading (which lands as needsCheck-class data under
  the current rules). Challenges not bypassed.
- **Wiki truncated URLs: 1,508** link fumens whose tails were cut by
  the text-fetcher channel's output cap; prefixes are stored
  verbatim. Needed: a channel that returns full URLs (e.g. owner
  opening the specific pages, or a future fetcher without the cap).
  Failed requests were not re-issued during the harvest.
- **Missing URL: 1** (p1937 お天気予砲 妥協形パフェパターン) —
  same remedy as above, one page.
- **Copy-unverified set: 43** wiki fumens whose complete-form URLs
  fail local decode (transcription slips suspected; probably good
  at source). Needed: re-reading those links through a full-URL
  channel; never re-fetched here.
- **Collapsed atwiki sections** （派生一覧 etc.) are not expanded by
  the text fetcher, so fumen links inside them were missed —
  noted per page in the harvest records (notably p1293 くろみつ砲,
  where only one derivation fumen was exposed). Needed: a channel
  that expands folded sections.
- **Image-only main shapes**: templates presented only as diagrams
  (e.g. Godspin's Hard Drop page, p1926 ホイップ積み3号, p1930
  ダルスフレイムSDTD, p1931 Render TSD, wicurio attach diagrams,
  Hard Drop image articles) produced no candidates by construction
  (list-only rule). Needed: a format/adoption decision on
  image-derived data before any color-reading is worthwhile.
- **Members-only interiors** (e.g. p236 予備テンプレ一覧, p661,
  members-only banners on many pages): recorded, not bypassed.
  Needed: owner-side access if those pages matter.

### 3. opener-lib.json cross-check (final, over all 2,236 entries)

Method: normalized name matching (NFKC, case/punctuation-insensitive)
over entry names + all `names[]`, with stage-suffix stripping
（基本形 / 1巡目とミノ順 / そのN / parenthetical aliases) and a small
manual EN↔JA alias map (Crown TSD↔クラウンTSD, Glitter
Brooch↔グリッターブローチ, Imperial Cross, Godspin↔ゴッドスピン).
Position comparison uses typed cells (book + then; opener-lib's
`empty` T-slot counted as the T) plus base cells.

Of opener-lib's **162 entries: 35 name-matched, 127 have no collected
counterpart entry.**

- **Identical positions (7)**: アルバトロスSP, アルバトロスTSD,
  Crown TSD, Glitter Brooch, 開幕TSD, メカニカルTSD v3, 開幕TSD その3.
- **Stage-subset (14)**: a collected per-stage entry is an exact
  subset of the opener-lib entry (opener-lib encodes multi-bag
  sequences; collection is per stage) — Antifate TSD (+その2),
  FinT Cannon (×4), ガムシロ積み (+その2), Loyal TD, MKO積み
  (+その2), オリーブ積み, PC-Spin (Okey Version), ホットケーキ積み.
- **Name-matched but genuinely different positions (14)**:
  ベーカリーTD, Beacon, Black Tea Cannon, Bobspin Triple Opener,
  開幕DT砲, DT砲 (+その2), Imperial Cross Setups, STMB Cave,
  メカニカルTSD v1, メカニカルTSD v2, PC-Spin, 開幕TSD その2,
  Triple Triple PC. These are same-name different arrangements (or
  different stages of the same family); both forms are kept as
  distinct shapes per the owner's rule.
- **MKO積み re-verified**: opener-lib form is 11 book pieces / 48
  typed cells; the wiki p177 form is 6 book pieces / 24 cells with
  18 of 20 overlapping cells in type conflict and 4 cells outside
  the opener shape — a genuine position difference, as first
  reported after batch 1. (four.lol/shiwehi MKO stage forms are
  stage-subsets of the opener entry.)
- **No collected counterpart (127)**: 11分の1引いたら妥協しかできない砲、
  3D Cannon、4-Wide Setups、5% Cannon v2、ADT Opener、Air TSD、
  Aitch Stacking、Ajanba TSD (+その2)、Albatross Special (Mirrored)、
  無名砲、Ascii Cannon、戯（あじゃら）スピン、BT砲 (+その2・その3)、
  Special β、Blue Dire Mondo、TKI積みパフェ (+その2)、TKI積み
  (+その2)、CTスキャン積み、Catspin、Claw Machine (+別)、DC-Spin、
  DPC Setups Condensed (+その2)、開幕DSTSD、Desert stacking、Dodo、
  ドーナツ積み、Dot Cannon (+その2)、Double Iso Cannon、DT砲2号、
  Dragon Special、イーグルSP、Extra DPC Setups、ET砲、F-Spin 1
  (+その2)、Fast DT、Flamingo (+その2〜その5)、Furry Cannon、
  ゴッドスピン (+その2)、Greenwich Cannon (+その2)、H Cannon
  (+その2)、Hajin Stacking (+その2)、Intspin、Iwamispin、Iwossoleo、
  KSD (+別)、Lime Stacking (+別)、マジックTD (+その2)、マンホール積み
  (+その2)、Mao-lstrom、もっちの怒り、Neo DDT System (+2・その3)、
  Number One、伯父蜜砲、Okey-Cannon (+その2)、真PT積み、Perfect
  Clear Setups (+その2)、パーフェクトDT、Pi cannon、Pseudo-PC
  (+その2〜その4)、クイックタワー改、Rabbit Stacking、Rainbow
  Parfait、Rubber Fang、Ruby Stacking、SBSD (+その2〜その4・別)、
  SZ Double Triple Setups (+その2)、SZDDT Cannon、ソース積み、
  Scaffold Stacking、TZT砲改 (+その2)、Slot TST、孤月積み、Special
  Triple Triple、ステーブルTST、Swanboat、Synergy DT、T-Spin
  Snaking、T-Spin Triple Setups (+その2)、開幕TSDパフェ、Trinity、
  信用可能DT、91DT、UT Cannon、Upside Down Table、Veggie Cannon、
  Volcano DT (+その2)、WolfMoon Cannon、Yuchan Cannon、朗月積み
  (+その2・その3). Many of these names were seen on harvested wiki
  pages but produced no adoptable entry (truncated / pattern
  fumens / image-only — see §2); the rest are English diagram names
  whose Japanese counterparts, if collected, are not name-linked.

Mid-book name coverage (same matching, for reference only):
mids.json 23 of 534 unique names matched (several via generic
parenthetical variants, so treat as an upper bound); hd-mids.json
1 of 2,834 (Mountainous Stacking 2) — hd-mids names are English
numbered diagram names that mostly do not name-link to the
Japanese template names collected here.

### Adoption decision inputs

- The gray-base class (1,173 entries) is marked `base: "gray"` and
  counted separately throughout, so it can be adopted or excluded
  as a class.
- Collected entries are per-stage (split at line clears, per-bag
  archive units); opener-lib entries often span multiple bags.
  A loader switch would need to decide stage granularity.
- ネタ entries (16) are kept and marked, per owner instruction.
- Derivation/recombination provenance is page-stated only
  (`derivedFrom` on 54 entries; full relation records in the
  harvest data); name similarity alone was never treated as a
  derivation.


---

## Collection history (running record; final counts above)

Implements `reports/2026-12-10-template-collection-claude.md` plus the owner's
expansions: all-sites scope, the 7-bag rule as adoption check 8, no name-based dedup
during fetching, dedupe by shape (one entry, all names kept), exhaustive in-domain
crawling, and outbound-link following.

Deliverables in this PR:

- `tools/butter/wiki-templates.json` — **1,025 entries** (1,019 collected shapes +
  the 6 hand-authored mid-game forms already on this branch). Collected entries carry
  **1,662 names** in total (`names[]`: every source occurrence kept, each with its
  own source page).
- `bench/collect-templates.mjs` — the collector (reads the local fetch cache, decodes
  fumen with `tetris-fumen`, converts, checks, dedupes by shape).
- `bench/fumen-lib.mjs` — shared library: fumen → stages, spin classification
  (3-corner rule), `after` derivation, 7-bag witness search, checks 1–8.
- `bench/check-templates.mjs` — standalone checker; **all 1,025 entries pass
  checks 1–8 including mirrored forms** (run in 7 chunks of 150 during this work;
  `node bench/check-templates.mjs` re-validates the whole file).

Existing book files (`opener-lib.json`, `mids.json`, `hd-mids.json`) were not modified.

## Method (two phases)

Phase 1 fetched and cached raw pages (never re-fetching a URL; seconds between
requests per host; no challenge bypassing anywhere). Phase 2 converted only from
that cache: fumen decoded over **all** pages; a page-to-page step was adopted only
when it is exactly one placed piece (operation data when present, else a diff of
exactly 4 cells of one color); static boards (single-page fumens, shiwehi text
boards) were adopted only when the piece partition is **unique** and a
support/reachability-valid placement order exists. Everything else is needsCheck
with a reason — positions were never guessed.

## Phase 1 — coverage per source

Cached pages total: **3,404** at the phase-2 snapshot (fetchers kept running
afterwards; the cache has since grown past 4,000 records).

| Source | Site total (site's own listing) | Fetched | Status |
|---|---|---|---|
| Hard Drop Wiki | article namespace (bounded crawl from Opener/Polymer + 12 category pages) | 75 + 129 + 618 = 822 | crawl of the template/setup area complete; whole-wiki exhaustiveness not claimed (bounded by design, remainder = non-template articles) |
| tetris.johnbeak.cz | 64 internal pages referenced | 81 | **done** — link graph exhausted, 0 missing |
| four.lol | 66 sitemap routes | 39 HTML + 66 page-data JSON + 28 + 35 | **done** — every route covered |
| shiwehi.com | /tetris/ subtree | 250 + 29 = 279 | **done** for /tetris/ (remainder of the domain is non-template personal content) |
| tetristemplate.info | its template list + detail pages | 51 + 125 + 123 = 299 | **done** — queue empty |
| knewjade.github.io (discovered) | — | 110 + 39 | **done** — queue empty |
| tetrisch.github.io (discovered) | — | 61 + 32 | **done** |
| tetrisbabel.net (discovered) | forum | 46 + 627 | nearly done (single-digit queue left) |
| tetrisopener.wicurio.com (discovered) | PukiWiki, ~3,500 content+attach URLs | 466 ok, 199 errors, 111 Cloudflare challenges | **partially blocked** — challenge pages not bypassed; most of the remaining queue is `plugin=attach` diagram images (image-only class) |
| other discovered hosts | — | waka.nu 19, docs.google.com 18, sites.google.com 14, hse30.tistory.com 5, tetrainer.com 2, note.com 2, + 6 single pages | fetched what was linked |
| tetris-matome.com | **site closed** (direct fetch fails from every network tried) | 0 of 189 Wayback-listed page URLs | Wayback snapshots are the only source; snapshot downloads are throttled by archive.org (HTTP 429 via the shared egress IP) — 5 attempts, all errored so far; fetcher still running |
| sasasa123 wiki (w.atwiki.jp) | 1,562 pages (`wiki-list-2026-11-13.tsv`) | see below | **blocked — not bypassed** |

### sasasa123 wiki escalation (owner's order)

1. **Wayback**: snapshot coverage enumerated for all 1,562 TSV URLs — **1,302 have
   snapshots, 260 have none**. Snapshot fetching is running but archive.org
   rate-limits this egress IP hard (HTTP 429): at report time **0 snapshots fetched,
   6 errored attempts**, fetcher still retrying with backoff.
2. **Runtime text fetcher**: read 3 pages successfully (pages/1051, /836, /1851 —
   the live テンプレ一覧 at pages/1851 lists ~600 template names). Following one
   fumen link recovered 1 complete fumen (はちみつ砲 簡易パフェ狙い, J-hold) — it is
   in the **D115** format, which `tetris-fumen` 1.1.3 cannot decode → needsCheck.
   At ≥2 calls per page, recovering 260 pages through this channel was not feasible
   in-session; no challenge was encountered or bypassed.
3. **Final wiki coverage**: snapshot-fetched **0** / fetcher-fetched **3 pages
   (0 templates adopted)** / still-missing **1,562** as fetched pages (1,302 queued
   behind Wayback rate limiting; the 260 with no snapshot are listed in the
   appendix). This is the collection's biggest gap and it is a rate-limit/block
   problem, not a conversion problem: the moment snapshots land in the cache, the
   phase-2 pipeline converts them unchanged.

### Outbound links

5,283 external links were extracted from collected pages (224,683 raw fumen-string
matches — heavily duplicated/fragmentary; phase 2 deduped them to 5,805 unique
fumens). Template-relevant external hosts were crawled as their own roots (table
above). Recorded as found-but-not-template: jstris.jezevec10.com (120 links —
game/profile URLs), tinyurl.com (36 — shorteners), strategywiki.org (15),
tetris.wiki (4).

## Phase 2 — conversion results

Candidates (unique after global dedupe): **10,866** — 5,805 fumens + 5,061 static
boards, from the 3,404 cached pages.

Adopted: **1,663 entry instances → 1,019 distinct shapes carrying 1,662 names.**
Per primary source host: shiwehi.com 522, tetris.johnbeak.cz 394, four.lol 94,
harddrop.com 6, tetristemplate.info 2, knewjade.github.io 2 (the low harddrop /
tetristemplate counts are because most of their fumens are multi-solution or
gray-terrain boards — see needsCheck).

needsCheck: **10,072 records** (a candidate can produce several). Grouped reasons:

| Count | Reason |
|---|---|
| 7,843 | gray terrain cells in the board — the format has no terrain field, so PC-solve boards and pre-drawn setups with gray residue are not expressible |
| 1,052 | fumen produced no stages (quiz/animation fumens with no clean single-piece transitions) |
| 587 | **bag rule violated** (check 8 — sequence not drawable under 7-bag + hold) |
| 299 | page transition is not a single-piece placement (animation frames, branches, multi-piece jumps) |
| 212 | board does not partition into tetrominoes / partition impossible or ambiguous |
| 53 | fumen decode failed |
| 19 | no placement order passes support + reachability |
| 3 | fewer than 2 pieces |
| 2 | fumen version not supported by tetris-fumen (v105@/m105@) |
| 2 | stage check failed |

Plus, outside the cache pipeline: 1 D115 fumen from the wiki (undecodable, above).

**Image-only templates**: pages whose templates exist only as images/diagrams
produced no candidates by construction (list-only rule). They are concentrated in
the wicurio attach queue (~3,000 diagram files, partially Cloudflare-blocked) and
in Hard Drop's image-based articles. A per-name image-only list needs the parallel
catalog crawl, which had not landed when phase 2 ran.

**Name collisions**: 108 names are attached to more than one distinct shape
(kept as separate entries, per the owner's rule).

## opener-lib.json overlap — position differences

**No position differences to list — and the overlap set is empty.** None of the
1,019 collected shapes carries a name that matches an `opener-lib.json` entry
(normalized comparison): the collected names come from page titles/headings of
the sources that were reachable, while the names in `opener-lib.json` come
overwhelmingly from the sasasa123 wiki, which is precisely the blocked source.
The position-difference check must be re-run once wiki snapshots land.

## Skipped for permission

- The owner's old collection copy in `~/Downloads/template-fumen/` on the Mac is
  behind macOS TCC ("Operation not permitted" over SSH) — skipped, not requested.
  (It is also moot: Claude Code confirmed it holds 101 pages of HTTP 403 bodies.)
- Nothing else required elevated access; no approval prompts were raised.

## Remaining work

1. Wayback queues (atwiki 1,693 URLs, matome 189) — fetcher running; conversion
   is a cache-only re-run of `bench/collect-templates.mjs` afterwards.
2. The 260 no-snapshot wiki URLs — appendix below; the text-fetcher channel works
   but is slow (≥2 calls/page).
3. D115-format fumens need a decoder path (tetris-fumen 1.1.3 rejects them).
4. Gray-terrain boards (7,843 needsCheck records) become adoptable if the entry
   format gains a terrain field — a format decision for the owner/Claude Code.
5. Wicurio attach diagrams (image-only) and its Cloudflare-blocked pages.

## Appendix — sasasa123 wiki URLs with no Wayback snapshot (260)

These 260 URLs from `wiki-list-2026-11-13.tsv` have no archived snapshot; they are
uncollected unless the text-fetcher channel is run over them.

- https://w.atwiki.jp/sasasa123/pages/869.html
- https://w.atwiki.jp/sasasa123/pages/1638.html
- https://w.atwiki.jp/sasasa123/pages/819.html
- https://w.atwiki.jp/sasasa123/pages/1058.html
- https://w.atwiki.jp/sasasa123/pages/166.html
- https://w.atwiki.jp/sasasa123/pages/595.html
- https://w.atwiki.jp/sasasa123/pages/1656.html
- https://w.atwiki.jp/sasasa123/pages/1667.html
- https://w.atwiki.jp/sasasa123/pages/1744.html
- https://w.atwiki.jp/sasasa123/pages/1528.html
- https://w.atwiki.jp/sasasa123/pages/1827.html
- https://w.atwiki.jp/sasasa123/pages/1916.html
- https://w.atwiki.jp/sasasa123/pages/1497.html
- https://w.atwiki.jp/sasasa123/pages/1666.html
- https://w.atwiki.jp/sasasa123/pages/450.html
- https://w.atwiki.jp/sasasa123/pages/1838.html
- https://w.atwiki.jp/sasasa123/pages/246.html
- https://w.atwiki.jp/sasasa123/pages/1833.html
- https://w.atwiki.jp/sasasa123/pages/1765.html
- https://w.atwiki.jp/sasasa123/pages/1831.html
- https://w.atwiki.jp/sasasa123/pages/955.html
- https://w.atwiki.jp/sasasa123/pages/1116.html
- https://w.atwiki.jp/sasasa123/pages/1653.html
- https://w.atwiki.jp/sasasa123/pages/1698.html
- https://w.atwiki.jp/sasasa123/pages/1775.html
- https://w.atwiki.jp/sasasa123/pages/217.html
- https://w.atwiki.jp/sasasa123/pages/1932.html
- https://w.atwiki.jp/sasasa123/pages/1941.html
- https://w.atwiki.jp/sasasa123/pages/1120.html
- https://w.atwiki.jp/sasasa123/pages/1789.html
- https://w.atwiki.jp/sasasa123/pages/1433.html
- https://w.atwiki.jp/sasasa123/pages/946.html
- https://w.atwiki.jp/sasasa123/pages/1112.html
- https://w.atwiki.jp/sasasa123/pages/1416.html
- https://w.atwiki.jp/sasasa123/pages/1488.html
- https://w.atwiki.jp/sasasa123/pages/944.html
- https://w.atwiki.jp/sasasa123/pages/945.html
- https://w.atwiki.jp/sasasa123/pages/1681.html
- https://w.atwiki.jp/sasasa123/pages/1774.html
- https://w.atwiki.jp/sasasa123/pages/1707.html
- https://w.atwiki.jp/sasasa123/pages/1736.html
- https://w.atwiki.jp/sasasa123/pages/1749.html
- https://w.atwiki.jp/sasasa123/pages/1755.html
- https://w.atwiki.jp/sasasa123/pages/1805.html
- https://w.atwiki.jp/sasasa123/pages/1866.html
- https://w.atwiki.jp/sasasa123/pages/1879.html
- https://w.atwiki.jp/sasasa123/pages/1745.html
- https://w.atwiki.jp/sasasa123/pages/1864.html
- https://w.atwiki.jp/sasasa123/pages/1859.html
- https://w.atwiki.jp/sasasa123/pages/1421.html
- https://w.atwiki.jp/sasasa123/pages/597.html
- https://w.atwiki.jp/sasasa123/pages/1706.html
- https://w.atwiki.jp/sasasa123/pages/1798.html
- https://w.atwiki.jp/sasasa123/pages/1799.html
- https://w.atwiki.jp/sasasa123/pages/1800.html
- https://w.atwiki.jp/sasasa123/pages/1954.html
- https://w.atwiki.jp/sasasa123/pages/442.html
- https://w.atwiki.jp/sasasa123/pages/1463.html
- https://w.atwiki.jp/sasasa123/pages/1821.html
- https://w.atwiki.jp/sasasa123/pages/1861.html
- https://w.atwiki.jp/sasasa123/pages/867.html
- https://w.atwiki.jp/sasasa123/pages/1804.html
- https://w.atwiki.jp/sasasa123/pages/1637.html
- https://w.atwiki.jp/sasasa123/pages/1810.html
- https://w.atwiki.jp/sasasa123/pages/1695.html
- https://w.atwiki.jp/sasasa123/pages/776.html
- https://w.atwiki.jp/sasasa123/pages/1740.html
- https://w.atwiki.jp/sasasa123/pages/621.html
- https://w.atwiki.jp/sasasa123/pages/1837.html
- https://w.atwiki.jp/sasasa123/pages/1761.html
- https://w.atwiki.jp/sasasa123/pages/631.html
- https://w.atwiki.jp/sasasa123/pages/829.html
- https://w.atwiki.jp/sasasa123/pages/831.html
- https://w.atwiki.jp/sasasa123/pages/830.html
- https://w.atwiki.jp/sasasa123/pages/1676.html
- https://w.atwiki.jp/sasasa123/pages/1320.html
- https://w.atwiki.jp/sasasa123/pages/756.html
- https://w.atwiki.jp/sasasa123/pages/1778.html
- https://w.atwiki.jp/sasasa123/pages/1814.html
- https://w.atwiki.jp/sasasa123/pages/1807.html
- https://w.atwiki.jp/sasasa123/pages/1809.html
- https://w.atwiki.jp/sasasa123/pages/1822.html
- https://w.atwiki.jp/sasasa123/pages/949.html
- https://w.atwiki.jp/sasasa123/pages/1684.html
- https://w.atwiki.jp/sasasa123/pages/1873.html
- https://w.atwiki.jp/sasasa123/pages/1947.html
- https://w.atwiki.jp/sasasa123/pages/1787.html
- https://w.atwiki.jp/sasasa123/pages/1592.html
- https://w.atwiki.jp/sasasa123/pages/1881.html
- https://w.atwiki.jp/sasasa123/pages/1956.html
- https://w.atwiki.jp/sasasa123/pages/1764.html
- https://w.atwiki.jp/sasasa123/pages/1688.html
- https://w.atwiki.jp/sasasa123/pages/884.html
- https://w.atwiki.jp/sasasa123/pages/938.html
- https://w.atwiki.jp/sasasa123/pages/1849.html
- https://w.atwiki.jp/sasasa123/pages/1815.html
- https://w.atwiki.jp/sasasa123/pages/1937.html
- https://w.atwiki.jp/sasasa123/pages/1928.html
- https://w.atwiki.jp/sasasa123/pages/1783.html
- https://w.atwiki.jp/sasasa123/pages/887.html
- https://w.atwiki.jp/sasasa123/pages/1770.html
- https://w.atwiki.jp/sasasa123/pages/1828.html
- https://w.atwiki.jp/sasasa123/pages/1746.html
- https://w.atwiki.jp/sasasa123/pages/1951.html
- https://w.atwiki.jp/sasasa123/pages/1675.html
- https://w.atwiki.jp/sasasa123/pages/1132.html
- https://w.atwiki.jp/sasasa123/pages/1829.html
- https://w.atwiki.jp/sasasa123/pages/1987.html
- https://w.atwiki.jp/sasasa123/pages/1988.html
- https://w.atwiki.jp/sasasa123/pages/1989.html
- https://w.atwiki.jp/sasasa123/pages/1726.html
- https://w.atwiki.jp/sasasa123/pages/1674.html
- https://w.atwiki.jp/sasasa123/pages/1668.html
- https://w.atwiki.jp/sasasa123/pages/542.html
- https://w.atwiki.jp/sasasa123/pages/1741.html
- https://w.atwiki.jp/sasasa123/pages/1655.html
- https://w.atwiki.jp/sasasa123/pages/526.html
- https://w.atwiki.jp/sasasa123/pages/1742.html
- https://w.atwiki.jp/sasasa123/pages/1797.html
- https://w.atwiki.jp/sasasa123/pages/1709.html
- https://w.atwiki.jp/sasasa123/pages/1786.html
- https://w.atwiki.jp/sasasa123/pages/974.html
- https://w.atwiki.jp/sasasa123/pages/1762.html
- https://w.atwiki.jp/sasasa123/pages/1945.html
- https://w.atwiki.jp/sasasa123/pages/749.html
- https://w.atwiki.jp/sasasa123/pages/1844.html
- https://w.atwiki.jp/sasasa123/pages/425.html
- https://w.atwiki.jp/sasasa123/pages/1990.html
- https://w.atwiki.jp/sasasa123/pages/1964.html
- https://w.atwiki.jp/sasasa123/pages/1944.html
- https://w.atwiki.jp/sasasa123/pages/1943.html
- https://w.atwiki.jp/sasasa123/pages/1779.html
- https://w.atwiki.jp/sasasa123/pages/766.html
- https://w.atwiki.jp/sasasa123/pages/1568.html
- https://w.atwiki.jp/sasasa123/pages/1900.html
- https://w.atwiki.jp/sasasa123/pages/1901.html
- https://w.atwiki.jp/sasasa123/pages/1926.html
- https://w.atwiki.jp/sasasa123/pages/1739.html
- https://w.atwiki.jp/sasasa123/pages/1785.html
- https://w.atwiki.jp/sasasa123/pages/1909.html
- https://w.atwiki.jp/sasasa123/pages/1942.html
- https://w.atwiki.jp/sasasa123/pages/1759.html
- https://w.atwiki.jp/sasasa123/pages/1771.html
- https://w.atwiki.jp/sasasa123/pages/1760.html
- https://w.atwiki.jp/sasasa123/pages/1788.html
- https://w.atwiki.jp/sasasa123/pages/1819.html
- https://w.atwiki.jp/sasasa123/pages/922.html
- https://w.atwiki.jp/sasasa123/pages/1890.html
- https://w.atwiki.jp/sasasa123/pages/1910.html
- https://w.atwiki.jp/sasasa123/pages/1913.html
- https://w.atwiki.jp/sasasa123/pages/1946.html
- https://w.atwiki.jp/sasasa123/pages/1832.html
- https://w.atwiki.jp/sasasa123/pages/1982.html
- https://w.atwiki.jp/sasasa123/pages/589.html
- https://w.atwiki.jp/sasasa123/pages/1751.html
- https://w.atwiki.jp/sasasa123/pages/1792.html
- https://w.atwiki.jp/sasasa123/pages/950.html
- https://w.atwiki.jp/sasasa123/pages/1565.html
- https://w.atwiki.jp/sasasa123/pages/1696.html
- https://w.atwiki.jp/sasasa123/pages/616.html
- https://w.atwiki.jp/sasasa123/pages/1218.html
- https://w.atwiki.jp/sasasa123/pages/1356.html
- https://w.atwiki.jp/sasasa123/pages/1757.html
- https://w.atwiki.jp/sasasa123/pages/1701.html
- https://w.atwiki.jp/sasasa123/pages/1750.html
- https://w.atwiki.jp/sasasa123/pages/1614.html
- https://w.atwiki.jp/sasasa123/pages/1662.html
- https://w.atwiki.jp/sasasa123/pages/1673.html
- https://w.atwiki.jp/sasasa123/pages/1694.html
- https://w.atwiki.jp/sasasa123/pages/1593.html
- https://w.atwiki.jp/sasasa123/pages/1429.html
- https://w.atwiki.jp/sasasa123/pages/1460.html
- https://w.atwiki.jp/sasasa123/pages/1669.html
- https://w.atwiki.jp/sasasa123/pages/1818.html
- https://w.atwiki.jp/sasasa123/pages/1572.html
- https://w.atwiki.jp/sasasa123/pages/1554.html
- https://w.atwiki.jp/sasasa123/pages/1795.html
- https://w.atwiki.jp/sasasa123/pages/1753.html
- https://w.atwiki.jp/sasasa123/pages/1357.html
- https://w.atwiki.jp/sasasa123/pages/1115.html
- https://w.atwiki.jp/sasasa123/pages/1340.html
- https://w.atwiki.jp/sasasa123/pages/1342.html
- https://w.atwiki.jp/sasasa123/pages/1417.html
- https://w.atwiki.jp/sasasa123/pages/1598.html
- https://w.atwiki.jp/sasasa123/pages/1679.html
- https://w.atwiki.jp/sasasa123/pages/1680.html
- https://w.atwiki.jp/sasasa123/pages/1540.html
- https://w.atwiki.jp/sasasa123/pages/1444.html
- https://w.atwiki.jp/sasasa123/pages/940.html
- https://w.atwiki.jp/sasasa123/pages/941.html
- https://w.atwiki.jp/sasasa123/pages/1840.html
- https://w.atwiki.jp/sasasa123/pages/1841.html
- https://w.atwiki.jp/sasasa123/pages/1852.html
- https://w.atwiki.jp/sasasa123/pages/1683.html
- https://w.atwiki.jp/sasasa123/pages/1358.html
- https://w.atwiki.jp/sasasa123/pages/914.html
- https://w.atwiki.jp/sasasa123/pages/1754.html
- https://w.atwiki.jp/sasasa123/pages/742.html
- https://w.atwiki.jp/sasasa123/pages/1341.html
- https://w.atwiki.jp/sasasa123/pages/1553.html
- https://w.atwiki.jp/sasasa123/pages/1782.html
- https://w.atwiki.jp/sasasa123/pages/1117.html
- https://w.atwiki.jp/sasasa123/pages/1352.html
- https://w.atwiki.jp/sasasa123/pages/1524.html
- https://w.atwiki.jp/sasasa123/pages/746.html
- https://w.atwiki.jp/sasasa123/pages/1168.html
- https://w.atwiki.jp/sasasa123/pages/620.html
- https://w.atwiki.jp/sasasa123/pages/629.html
- https://w.atwiki.jp/sasasa123/pages/939.html
- https://w.atwiki.jp/sasasa123/pages/713.html
- https://w.atwiki.jp/sasasa123/pages/863.html
- https://w.atwiki.jp/sasasa123/pages/868.html
- https://w.atwiki.jp/sasasa123/pages/1532.html
- https://w.atwiki.jp/sasasa123/pages/1489.html
- https://w.atwiki.jp/sasasa123/pages/712.html
- https://w.atwiki.jp/sasasa123/pages/865.html
- https://w.atwiki.jp/sasasa123/pages/651.html
- https://w.atwiki.jp/sasasa123/pages/1455.html
- https://w.atwiki.jp/sasasa123/pages/1469.html
- https://w.atwiki.jp/sasasa123/pages/635.html
- https://w.atwiki.jp/sasasa123/pages/948.html
- https://w.atwiki.jp/sasasa123/pages/886.html
- https://w.atwiki.jp/sasasa123/pages/51.html
- https://w.atwiki.jp/sasasa123/pages/1447.html
- https://w.atwiki.jp/sasasa123/pages/1515.html
- https://w.atwiki.jp/sasasa123/pages/885.html
- https://w.atwiki.jp/sasasa123/pages/1462.html
- https://w.atwiki.jp/sasasa123/pages/947.html
- https://w.atwiki.jp/sasasa123/pages/937.html
- https://w.atwiki.jp/sasasa123/pages/1121.html
- https://w.atwiki.jp/sasasa123/pages/590.html
- https://w.atwiki.jp/sasasa123/pages/1436.html
- https://w.atwiki.jp/sasasa123/pages/866.html
- https://w.atwiki.jp/sasasa123/pages/1396.html
- https://w.atwiki.jp/sasasa123/pages/1118.html
- https://w.atwiki.jp/sasasa123/pages/1437.html
- https://w.atwiki.jp/sasasa123/pages/693.html
- https://w.atwiki.jp/sasasa123/pages/917.html
- https://w.atwiki.jp/sasasa123/pages/854.html
- https://w.atwiki.jp/sasasa123/pages/1114.html
- https://w.atwiki.jp/sasasa123/pages/24.html
- https://w.atwiki.jp/sasasa123/pages/1359.html
- https://w.atwiki.jp/sasasa123/pages/1051.html
- https://w.atwiki.jp/sasasa123/pages/1939.html
- https://w.atwiki.jp/sasasa123/pages/41.html
- https://w.atwiki.jp/sasasa123/pages/1902.html
- https://w.atwiki.jp/sasasa123/pages/1079.html
- https://w.atwiki.jp/sasasa123/pages/1877.html
- https://w.atwiki.jp/sasasa123/pages/605.html
- https://w.atwiki.jp/sasasa123/pages/1843.html
- https://w.atwiki.jp/sasasa123/pages/1929.html
- https://w.atwiki.jp/sasasa123/pages/1767.html
- https://w.atwiki.jp/sasasa123/pages/1610.html
- https://w.atwiki.jp/sasasa123/pages/1793.html
- https://w.atwiki.jp/sasasa123/pages/1991.html
- https://w.atwiki.jp/sasasa123/pages/1993.html
- https://w.atwiki.jp/sasasa123/pages/961.html
- https://w.atwiki.jp/sasasa123/pages/763.html
- https://w.atwiki.jp/sasasa123/pages/1992.html
- https://w.atwiki.jp/sasasa123/pages/1986.html
## Update 2026-12-10 (later) — fumen archive, gray re-evaluation, wiki harvest batch 1

### Part A — parsed-fumen archive (owner's v115-parse proposal)

- New repo file `bench/fumen-archive.mjs`: every decoded fumen is also saved in
  fully parsed form to the collection work dir's `fumen-archive.jsonl` —
  source (site, page URL, template name), the canonical v115 string (original
  mode letter kept as `origMode` metadata), and per page: the field as rows
  with piece colors (plus the raw cell numbers), the operation (piece type,
  rotation, position) when present, and the page comment.
- **Per-bag units**: each record's page sequence is segmented into bag units
  (7 placed pieces per unit, hold swaps accounted with the same bag-witness
  machinery as adoption check 8). Each unit carries its bag index, its stage,
  its starting board, and a `partial` flag when it holds fewer than 7 pieces
  (pattern fumens and end-of-sequence remainders are stored as partial units,
  never forced). Entry bag numbers and archive segmentation agree by
  construction (same witness code).
- **v115 canonical rule applied everywhere**: stored fumen strings in the
  candidate cache, the external-fumen log, the wiki harvest and
  `wiki-templates.json` were rewritten locally to the v115-normalized form
  (293 strings changed; original mode letters preserved as `origMode`).
  Nothing was re-fetched for this.
- Backfill: **228,891 archive records** written from the existing caches
  (decode failures 107, unsupported 4). Bag units total 229,449.
- **Verification**: 8 sampled adopted entries were regenerated from their
  archive records alone (archive pages → stages → entry) and diffed against
  the stored entries — book (cells + bag + after), then, rows and empty all
  identical, and the archive's bag segmentation matched the entries' per-piece
  bag numbers in all 8 cases (including a hold-interleaved sequence
  [1,1,1,1,1,1,2,2,2,1,2,2,2] and a 17+1-piece entry spanning 3 bags).
  Sampler scope: entries with a source fumen and an empty stage start board;
  board-derived and predrawn-stage entries are outside this check.

### Gray-terrain re-evaluation (owner's gray interpretation)

Rule applied: gray = free-fill foundation (flat-fill base, the `#` role in
hd-mids), valid iff the gray region has **no enclosed gaps**; gray that
coincides with pieces placed by earlier pages' operations is resolved back to
those pieces (sequential graying) and stays book; only first-page gray with no
operation history is base. Adopted gray entries are a distinct class
(`base: "gray"`, counted separately; base cells are part of the shape key).

- Backlog: 7,843 needsCheck records → 4,112 unique candidates (269 records
  matched no candidate and are counted as unmatched).
- **Adopted under the gray rule: 1,664 records → 1,092 distinct shapes, of
  which 1,086 carry `base: "gray"`** (6 resolved entirely to colored pieces).
  All 1,086 were appended to `wiki-templates.json`; no names merged onto
  pre-existing shapes.
- Still failing: 5,869 records. Reasons (per candidate): board does not
  partition into tetrominoes 4,097; fewer than 2 pieces 770; gray base has
  enclosed gaps 502; bag rule violated 390; pre-drawn board partition
  impossible 42; no placement order passes support + reachability 42;
  partition ambiguous 10; decode failed 10; check failed 6.
- Class split: free-fill base 7,437 records; resolved-from-history 1;
  both 1. (The backlog's gray is overwhelmingly drawn foundation, not
  grayed-out earlier steps.)
- Worked examples:
  - Adopted-with-gray-base: "▀█▀ Tetris - Jigsaw 1st PC"
    (tetris.johnbeak.cz/1st/jigsaw.php) — colored pieces form the book over a
    gray base.
  - Still failing (gaps): "▀█▀ Tetris - PCO 1st PC" (same site) — the gray
    region encloses a gap, so it is not a solid foundation under the rule.
  - Godspin: exactly one Godspin-family record is in the set — Hard Drop
    "Polymer T-Spins — Godspin" (via four.lol/methods/polymer-tspin), whose
    stage 1 starts from a pre-drawn board with 32 gray cells. It still fails:
    the pre-drawn board's colored part does not partition into tetrominoes,
    so the setup cannot be recovered as book + base from this diagram alone.

### Wiki (sasasa123) harvest — batch 1

Channel: the runtime text fetcher reads live atwiki pages (programmatic fetch
is Cloudflare-challenged from both the VM and the owner's Mac; not bypassed).
Fumen data lives in the fumen.zui.jp link URLs on each page; each link was
followed exactly once. URLs the channel truncated are stored as partial
(prefix only) and counted as needsCheck — never re-requested.

- Pages harvested: **165 of 1,562** (worklist order; this batch = 148 pages,
  cumulative 165 including the 17 from the first pass).
- Link fumens: 375 — **227 complete (v115 101, D115 126)** and 148 partial
  (truncated in transit). Tag fumens: 405, all decoded and archived.
- Conversion: **47 entries adopted pre-dedupe → 39 distinct shapes → 38
  appended to `wiki-templates.json` + 1 name merged onto an existing shape.**
  Of the 39 shapes, 21 are `base: "gray"`. needsCheck: 354 records —
  pattern-collection fumens with no build operations ("fumen produced no
  stages") 175; truncated URLs 148; pre-drawn partition impossible 5; gray
  base enclosed gaps 8; non-single-piece page transitions 5; decode failed 4;
  no valid placement order 4; unreadable page fields (−1 / unknown piece
  codes) 4; bag rule violated 1.
- Archive: +628 records this batch (total 229,519).
- **Derivation provenance**: harvest records capture page-stated relations
  verbatim (relation type + note). 9 of the new entries carry `derivedFrom`
  metadata (stated only — nothing inferred), e.g. MKO積み亜種 → MKO積み
  （亜種）, and the recombinations stated on their pages (Anytime PC's IJ-base
  組み換え; Always C-Spin as a TKI 組み換え) are recorded on their harvest
  records for the entries they produce. Alignment with the name catalog's
  派生元・関係 column is by page URL + name.
- **ネタ**: none of this batch's adopted entries is a ネタ template (the
  harvested range covers regular template pages; the ネタ list page is later
  in the worklist). The marking path is in place: names flagged ネタテンプレ
  in the catalog get `category: "ネタ"` on adoption.

### 積み込み (build-up) notes — from decoded operations/archive data only

- **Godspin (Hard Drop Polymer T-Spins)**: the source presents the setup as a
  pre-drawn terrain (32 gray cells in stage 1) with the spin executed on top;
  the build-up pieces are not recorded as operations, and the drawn board
  does not partition into tetrominoes, so the archive cannot show which
  pieces build the foundation, in which order. What the data does show: the
  template assumes a finished foundation — the T slot is part of the drawn
  terrain, not built by the fumen's own placements.
- **Honey Cup （はちみつ砲)**: the fumen's own comments state the build-up —
  "1巡目 Jホールド 積み込み" (bag 1: build with J held) and "2巡目 TST3
  パフェ率96.87%". The adopted book (PR #25) is the bag-2 TSD form: 5 pieces
  (I, Z, O, L, J — J last, resting on Z) over a pre-existing stack; on the
  completed diagram the T has no entry path, i.e. in real play the T spins in
  before the roof piece J lands.
- **途中DT (mid-game DT)**: the book form is a down-pointing TSD head over a
  pre-existing 4-row Tetris base with a side well — the base is assumed
  terrain (recorded as rows cells covered by neither book nor then), the TSD
  fires first, then the Tetris on the base. The cannon's follow-up is not
  part of any pre-existing book (all ~200 DT-named books encode only the
  first TSD).
- **クラウンTSD (this batch)**: 6 adopted stage entries, each a 6-piece bag-1
  build + TSD (all pieces bag 1 per the archive segmentation) — the whole
  setup is a single-bag build with no pre-existing terrain.

### opener-lib.json overlap — re-run with wiki data

The check was re-run over all 2,149 entries now in `wiki-templates.json`.
Name matches against `opener-lib.json` (162 entries): **exactly 1** —
MKO積み. It is a genuine position difference: opener-lib's MKO積み has 11
book pieces (48 cells incl. its T-slot cells); the wiki page 177 form has 6
book pieces + 0 then (24 cells), with 17 cells in type conflict and 4 cells
outside the opener-lib shape. Same name, different arrangement — both are
kept as distinct shapes per the owner's rule. The wiki page's continuation
fumen （2巡目TSD補完） was truncated in transit, so the later stages could not
be compared. All other opener-lib names still have no collected counterpart
(their wiki pages are later in the worklist or among the unfetchable set).

### Status / endgame

Per the owner's decision (reports/2026-12-10-templates-wait-claude.md),
PRs #25/#26 stay unmerged and this file's branch is **not** pushed further as
the final word. Collection continues (wiki worklist remainder, tetris-matome
via Wayback within archive.org limits, wicurio remainder without bypass).
When collection is finished — or the truly unfetchable set is established —
the deliverable is one consolidated final PR with final counts, the
unfetchable list, and the opener-lib cross-check.
`tools/butter/wiki-templates.json` currently holds **2,149 entries**
(1,025 initial + 1,086 gray-base + 38 wiki batch 1), all passing
checks 1–8 with the shipped checker (full re-run after the gray `empty`-padding fix and the wiki merge: **2,149/2,149 pass, 0 fail**).

## Update 2026-12-10 (later still) — wiki harvest batch 2

Same channel and rules as batch 1 (live atwiki pages via the text fetcher;
each fumen.zui.jp link followed exactly once; truncated URLs stored as
prefixes, never re-requested; D115/d115 decoded via the mode-letter → v
normalization; nothing committed or pushed — the consolidated final PR
decision stands).

- Pages harvested: **150 this batch** (worklist order; page ids 112, 184,
  210–222, 224–255, 257–311, 314–347, 350–352, 354–358, 361–366) →
  **cumulative 315 of 1,562**. Remaining: 1,247; next unprocessed page in
  worklist order is 367 シュガーDDP.
- Link fumens this batch: 334 — **145 complete (v115 63, D115 82)** and
  **189 truncated** (v115 87, D115 101, d115 1 — page 358's link uses a
  lowercase `d115` mode letter, a new variant, normalized the same way).
  One short URL recovered in full from a fetch error message (page 361
  S①→インペリアルクロス) decode-verified locally and stored as complete.
  Tag fumens: +326 (cumulative 731, all decoded and archived).
  Cumulative link fumens: 372 complete (v115 180, D115 191, m115 1),
  337 truncated.
- Conversion: cumulative converted set is now 54 pre-dedupe → 46 distinct
  shapes; **this batch appended 7 entries, 0 name merges** →
  `tools/butter/wiki-templates.json` now holds **2,156 entries**, and the
  shipped checker re-run passes **2,156/2,156 (checks 1–8 incl. mirrors)**.
  Archive: 229,981 records (+462 new).
- needsCheck this batch: **337** — truncated URLs 189; pattern/continuation
  fumens with no build stages 121; stage check failures 11; decode failed 9
  (complete-form URLs that tetris-fumen rejects, e.g. pages 218/222/226/331 —
  flagged, not re-fetched); multi-page range issues 7. Cumulative
  needsCheck: 691. The low adoption yield is structural: this worklist range
  is dominated by TD templates whose pages carry mostly long continuation /
  PC-pattern fumens (which truncate or form no stages) rather than clean
  first-bag builds.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 138 relation entries this batch; 14 file entries received
  `derivedFrom` in this merge)**: 2BX砲 ← ajanbaTSD (「ajanbaTSDの1巡目を
  TSSにしたテンプレ」, p274); カルデラ積み ↔ はちのす mutual
  derivation/complement (pp226/293, stated both ways); JOS ↔ Jay Bird —
  same 1巡目 terrain, JOS the developed form (pp294/296); ジャスパーキャノン's
  only fumen is itself labeled LST積み派生 (p291); Mr. T-Spin's STD →
  のそみ砲 派生 / のそみ砲の亜種的な派生 亜種 / インペリアルクロス 派生
  (p232); SDメカニカル → メカニカルTSD stated in body prose (p305);
  DMD砲改 as templated revision of DMD砲 (p308); O砲 ↔ 王砲 reciprocal
  O-float similarity (pp320/324); SZDDT砲 ↔ 女児バズーカ same SZ-confirm
  class (pp321/327, stated both ways); フラミンゴDT merges into ajanbaTSD
  and 形影積み at 2巡目 (p338); 石見の光ホールド不可ver as the hold-less
  variant of 石見の光 (p339); 迷走砲's 30-link derivation tree incl. the
  メカニカルTSD派生 family (p340); 更待月積み S③ derivations incl.
  「間をあけたLST積みをしてSTMB-Caveを繰り返す」 (p355); 孤月積み ↔
  グラビティーTD 1巡目 mutual complement by left-roof direction (p351);
  hg's ideal form readily derives into STMB-cave (prose, p357);
  enihcaM gniweS ↔ seicepsbuS enihcaM gniweS — 亜種 pair whose names are
  themselves the stated derivation ('Subspecies' reversed and appended,
  pp363/364); 狸積み → 狸積み亜種 → 狸積み亜種亜種 chain, each step's name
  origin stated on its page (pp365/366).
- **ネタ**: none of this batch's adopted entries is ネタ (merge marked 0);
  the ネタ list pages are later in the worklist.
- Blocked / skipped, noted not bypassed: page 236 予備テンプレ一覧 is
  members-only (ログイン限定) — recorded with a note, no fumens/tags.
  Pages 347 (editor working list), 350 (name index) and 356 (article index)
  carry no fumens and were recorded as such. Collapsed atwiki sections
  （派生一覧 continuations, 2巡目 Standard/Advance/Extra, パフェパターン)
  are not expanded by the text fetcher, so fumen links inside them were
  missed — noted on each affected page's harvest record.

## Update 2026-12-10 (batch 3) — wiki harvest batch 3

Same channel and rules as batches 1–2 (live atwiki pages via the text
fetcher; each fumen.zui.jp link followed exactly once; truncated URLs stored
as prefixes, never re-requested; mode letter normalized to v with origMode
kept; nothing committed or pushed — the consolidated final PR decision
stands).

- Pages harvested: **150 this batch** (worklist order; page ids 367, 375,
  377–381, 383, 387, 388, 390–392, 394–405, 407, 411–425, 428, 431, 437,
  439, 440, 442–445, 450, 451, 453, 455, 457–459, 461–463, 466–468,
  470–477, 481, 483–487, 491, 494, 495, 502, 505, 506, 508, 509, 511,
  514–516, 518–520, 522, 523, 526, 528–531, 533–536, 540, 542, 544–548,
  550, 552–557, 559–571, 573–582, 587–592, 594, 595, 597–599) →
  **cumulative 465 of 1,562**. Remaining: 1,097; next unprocessed page in
  worklist order is 603 iX砲.
- Link fumens this batch: 405 — **240 complete (v115 95, D115 144, m115 1)**
  and **165 truncated** (v115 69, D115 96). Method note: every error-carried
  URL was validated locally with the archive decoder before recording;
  short error URLs that decode were stored complete with a note (this
  recovered, among others, p421's main fumen, p550's 3巡目Iミノ後入れ操作
  at 8 pages, p553's I→L pattern at 7 pages, p588's 削り整地ルート at
  6 pages, and p597's main fumen at 2 pages). `?` characters inside a URL
  are not by themselves corruption — several complete URLs containing them
  decode cleanly (pp534/540/544/550/560/588); judged by local decode result
  only. Complete-form URLs that fail local decode are recorded complete-form
  with a "copy unverified" note (pp367, 437, 455, 534 link 3, 547 link 9).
  Tag fumens: +374 (cumulative 1,105, all decoded and archived).
  Cumulative link fumens: 612 complete (v115 275, D115 335, m115 2),
  502 truncated.
- Conversion: cumulative converted set is now 69 pre-dedupe → 61 distinct
  shapes; **this batch appended 15 entries, 0 name merges** →
  `tools/butter/wiki-templates.json` now holds **2,171 entries**, and the
  shipped checker re-run passes **2,171/2,171 (checks 1–8 incl. mirrors)**.
  11 of the 15 new entries are `base:"gray"` (drawn foundation boards:
  VriwGurs, ピラミッドSDTD ×4 stages, ベーカリーTD, グラビティーTD,
  （　ﾟдﾟ）ﾎﾟｶｰﾝ積み ×4). Archive: 230,587 records (+606 new).
- needsCheck this batch: **395** — pattern/continuation fumens with no
  build stages 198; truncated URLs 165; decode failed 8; check-1 failures
  (book+then != fumen stage board) 4; pre-drawn board partition impossible
  6; non-single-piece page transitions 5; gray base with enclosed gaps 6;
  fumen page field not readable 1; no valid placement order 1; bag rule
  violated 1. Cumulative needsCheck: 1,086. The dominant "no stages" share
  is again structural: this range is heavy on PC-pattern and continuation
  fumens rather than sequential builds.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 33 relation entries this batch; all 15 new file entries
  carry source provenance, 1 received an explicit `derivedFrom`)**:
  BL砲EXT's 類似関係 lists five 1巡目一部分組み換え sources — BL砲, WL砲,
  富嶽LK砲, クリムゾンソウル, 真紅一閃 (p450); the SZのOと family is fully
  cross-stated: 真SZのOと lists SZのOと （改良前）, SZのOと改 （改良後） and
  水面上の鰐+SZのOと （新完全体） (p494), and 水面上の鰐+SZのOと lists
  SZのOと （改良前）, SZのOと改 （改良後）, 真SZのOと （旧完全体）, 水面上の鰐
  （改良前）, 水面上の鰐改 （改良後）, its ポイント stating it combines both
  templates' elements （組み換え） (p502); the TZT improvement chain is
  stated at both ends — ET砲's その他 traces TZT砲 → TZT砲改 → 真TZT砲 →
  ET砲 as successive 改良 (p516), and 真TZT砲's own page calls it
  「TZT砲改の後継」 (p546); CTスキャン積み ↔ DQ砲 組み合わせ is stated
  reciprocally on both pages (pp519/523, the two pages even share one
  fumen URL); Riif積み v5 is page-stated as 「ベーカリーTDのSミノ固定版」
  (p528), and ブラクソンTD ↔ ベーカリーTD 1巡目一部分積み換え is stated on
  both pages (pp468/540); IM積み's name origin is page-stated as named
  after IM砲 (p589); 塩焼き砲4号's adopted entry carries a `derivedFrom`
  from its own fumen label listing the 派生 forms (777式型メカニカルTSD派生,
  SBZメカニカルTSD派生, TDQDパフェ) (p552). Name-only cases were NOT
  treated as derivations: 永久テトリスループ改 (p545), SE砲改 (p577) and
  ツインラブ改 (similarity listing only, p590) have no explicit revision
  statement on their pages and were recorded as notes only.
- **ネタ**: none of this batch's adopted entries is ネタ (merge marked 0);
  the ネタ list pages are later in the worklist.
- Blocked / skipped, noted not bypassed: pages 578 デジタル3砲 and 587
  ISOT are **image-only** templates (attached image, no fumen links at
  all) — recorded as such. Member-profile / meta pages with no fumens:
  508 笹 (wiki admin), 509 アオタクaotaku, 511 作成途中のページ一覧,
  515 銀山, 518 せるりあん, 559 かざぐるま, 598 DT砲についてのあれこれ
  （解説記事）, 599 簡易更新履歴. Older-style pages (468 ベーカリーTD,
  470 グラビティーTD, 475 伯父砲, 485 Loyal TD, 491 伯父蜜砲,
  548 Loyal TD(Sホールド)) show no main テト譜 link in the usual position
  and no tag section; their derivation-list fumens were harvested.
  Collapsed atwiki sections' fumen links remain missed — noted on each
  affected page's harvest record (e.g. p424 はちみつ砲's 1巡目/2巡目 build
  sections). No failed request was re-issued; nothing committed or pushed.

## Update 2026-12-10 (batch 4) — wiki harvest batch 4

Same channel and rules as batches 1–3 (live atwiki pages via the text
fetcher; each fumen.zui.jp link followed exactly once; truncated URLs stored
as prefixes, never re-requested; mode letter normalized to v with origMode
kept; nothing committed or pushed — the consolidated final PR decision
stands).

- Pages harvested: **150 this batch** (worklist order; page ids 603–605,
  608–610, 612–624, 626–655, 657–661, 663, 666–668, 670–682, 685–719,
  721–722, 725–734, 737–744, 746–769) → **cumulative 615 of 1,562**.
  Remaining: 947; next unprocessed page in worklist order is 770 奈良の埃.
  Worklist-title caveat, stronger than in earlier batches: the worklist
  title mismatched the live page title on nearly every page in this range
  (for most of 674–769 the worklist title was 開幕TSSミニ→TSD, which is
  none of those pages' live titles). The live title was recorded on every
  page and the discrepancy noted in each harvest record.
- Link fumens this batch: 315 — **179 complete (v115 67, D115 112)** and
  **136 truncated** (v115 60, D115 76). Method note: every error-carried
  URL was validated locally with the archive decoder before recording;
  short error URLs that decode were stored complete with a note (this
  recovered, among others, all six of p766 氷炎砲's route-pattern fumens
  and several of p679 みりょん砲's and p687 塩焼き砲3号's links). One
  deduplication across pages: p687's 「S→Iの場合のインペリアルクロス」
  fumen URL is identical to the one already fetched in full on p686, so
  the full URL was taken from that record — the link was not re-fetched.
  Complete-form URLs that fail local decode are recorded complete-form
  with a "transcription unverified" note and land in needsCheck as
  decode-failed (p636 開幕TT積み, p637 アンカースタート, p752 塩焼き砲
  link 3, p754 Steady TST link 2); p615 救急パフェ's J→O pattern decodes
  to 19 pages against a source listing of 18 and is flagged in its record.
  Tag fumens: +370 (cumulative 1,475, all decoded and archived).
  Cumulative link fumens: 791 complete (v115 342, D115 447, m115 2),
  638 truncated.
- Conversion: cumulative converted set is now 83 pre-dedupe → 74 distinct
  shapes (50 of the distinct shapes are gray-base); **this batch appended
  12 entries and merged 1 name onto an existing shape** →
  `tools/butter/wiki-templates.json` now holds **2,183 entries**, and the
  shipped checker re-run passes **2,183/2,183 (checks 1–8 incl.
  mirrors)**. Archive: 231,132 records (+545 new).
- needsCheck this batch: **314** — pattern/continuation fumens with no
  build stages 142; truncated URLs 136; gray base with enclosed gaps 15;
  non-single-piece page transitions 12; decode failed 4; pre-drawn board
  partition impossible 3; fumen page field not readable 1; check-1
  failure 1. Cumulative needsCheck: 1,400. The "no stages" share is
  again structural: this range is heavy on PC-pattern fumens (the many
  最少パフェパターン links) rather than sequential builds.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 100 relation entries this batch; the merge attached
  provenance to 22 file entries — 21 on new shapes, 1 on a merged
  shape)**: TZT砲改 (p612) is page-stated 「TZT砲の後継」, extending the
  batch-3 TZT砲 → TZT砲改 → 真TZT砲 → ET砲 chain, with 真TZT砲 listed as
  類似 on the same page; INペリSP's own fumen title states it is built
  from イソトレハロース + ネオペリ砲 (「イソトレハロース+ネオペリ砲？」,
  question mark in the original — recorded as 組み換え with the hedge
  kept) (p629); 罰金砲（へるまん砲） ↔ 超BT 類似 (1巡目Tミノちがい) is
  stated on both pages (pp626/682), and 罰金砲's name origin is
  page-stated (T-Spin Fin → FinT → 直訳で罰金); 塩焼き砲3号 ↔ SHio焼き砲
  類似 is reciprocal (pp686/687), and p687 states its 「2巡目 S→I」 is
  the same shape as Riif積み v3's S→I (パフェ率98.85%); 2(JT) ↔ TRT砲
  類似 (1巡目Sミノちがい) is reciprocal (pp670/694) and p694 also
  carries a 派生 fumen labelled TRT砲同形派生; メカニカルTSD v2's page
  states 63積みメカニカルTSD v3 as a 派生 (11巡目に確定で派生できる)
  and グッ's機械的TSD改 as 類似 （機構一致）, reciprocated on p719
  (pp718/719); マーガリン積み is identified as Riif積み v4 in its own
  page title (p716); 七篠積み's ポイント states its 2巡目確定1 derives
  to HTSD and ダブルダガー (p750), with 砂漠積み 類似 cross-stated
  (pp750/751); ウォーター積み's creator （笹） and namer （大晦日江璃）
  are page-stated (p721) and cross-confirmed by the namer's own profile
  page (p737); イーグルDD's page states that ホークTSD (posted on
  Twitter) is a prior-existing form deliberately not listed (p711).
  Name-only cases were NOT treated as derivations: 開幕超未来改 (p622),
  SZDT改 (p692), 紅孔雀改 (p693), チーズ積み2号 (p701), ドット砲v2/v3
  (pp703/704), 塩焼き砲2号 (p753), DDT砲あめみや 安定版 (p631) and
  塩焼き式メカニカルTSD其の参 (p634) carry version/revision-looking
  names but state no derivation on their pages — recorded as notes only.
- **ネタ**: the merge marked 1 entry ネタ this batch. Joke-flavoured
  pages harvested include 犬 (p676 — builds the kanji 犬 in one bag,
  page-stated 弱み： 火力がない), オワタ＼(^o^)／パフェ (p618) and the
  kaomoji-named v(￣Д￣)v ｲｴｲ積み (p696) and (,,`･ω･´)ﾝﾝﾝ？積み (p698).
- Blocked / skipped, noted not bypassed: pages 604 5分の1引いたら
  何もできない砲， 641 IT砲3, 699 インチキTST and 714 メカニカルTSD v4
  are **image-only** (no fumen links at all) — recorded as such. Page
  661 積んでいるとなぜ汚くなるのかという小話 is **members-only**
  (atwiki login required) — recorded blocked, not bypassed; it is an
  essay page, not a template. Meta/profile/list pages with no fumens:
  605 Terlance (member profile), 722 名無しテンプレ一覧 (index; its
  category sections are collapsed in text extraction), 737 大晦日江璃
  (member profile), 738 テト譜でテンプレ検索 (explains the tag-fumen
  search), 740 SandBox. Collapsed atwiki sections' fumen links remain
  missed — noted on each affected page's harvest record (e.g. p608
  オリーブ積み's main build fumens are inside collapsed sections; its
  exposed 派生一覧 links were harvested). No failed request was
  re-issued; nothing committed or pushed.

## Update 2026-12-10 (batch 5) — wiki harvest batch 5

Same channel and rules as batches 1–4 (live atwiki pages via the text
fetcher; each fumen.zui.jp link followed exactly once; truncated URLs stored
as prefixes, never re-requested; mode letter normalized to v with origMode
kept; nothing committed or pushed — the consolidated final PR decision
stands).

- Pages harvested: **150 this batch** (worklist order; page ids 770,
  772–798, 815–823, 825, 829–831, 833, 836, 839, 842–844, 846–851,
  853–872, 874–892, 894–896, 898–915, 917–935, 937–941, 944–950, 955,
  956, 959–962) → **cumulative 765 of 1,562**. Remaining: 797; next
  unprocessed page in worklist order is 963 Badger TST.
- Link fumens this batch: 301 — **190 complete (v115 109, D115 81)** and
  **111 truncated** (v115 54, D115 56, d115 1). The single d115 truncation
  is Drawbridge (p919), whose テト譜 link points at harddrop.com/fumen/
  rather than fumen.zui.jp; the fetch was rejected 403 and the
  error-carried URL is stored as a prefix, not bypassed. Method note:
  every error-carried URL was validated locally with the archive decoder
  before recording; short error URLs that decode were stored complete
  with a note (recoveries incl. p944 レックウザ積み, p947 超超螺旋 and
  p950 24(42)REN). Complete-form URLs that fail local decode are recorded
  complete-form with a "copy unverified" note and land in needsCheck as
  decode-failed (p836 はちみつ砲（Jホールド) 完全パフェ狙い, p850
  ガムシロ積み 変則的O→L, p839 皐月積み 5巡14段パフェ — the last with a
  p615-style near-duplicate-chunk note — and p902 BT砲 4巡目 中凸ルート
  パフェ率98.97% 反転）; page-count mismatches are flagged on p884 練習砲
  (21 decoded vs 17 listed) and p890 Blue Dire Mondo 最少パフェパターン
  (15 vs 16). Tag fumens: +362 (cumulative 1,837, all decoded and
  archived). Cumulative link fumens: 981 complete, 749 truncated.
- Conversion: cumulative converted set is now 102 pre-dedupe → 93 distinct
  shapes (67 of the distinct shapes are gray-base); **this batch appended
  19 entries and merged 0 names** → `tools/butter/wiki-templates.json`
  now holds **2,202 entries**, and the shipped checker re-run passes
  **2,202/2,202 (checks 1–8 incl. mirrors, run in 8 parallel chunks)**.
  Archive: 231,676 records (+544 new). The 19 new entries: 釜茹で砲,
  ソバージュTD, Lost TST, ファーストDT（Lホールド),
  グリッターブローチ（Oホールド), ガムシロ積み, 山岳積み2号, ジオMC ×2,
  SF砲 ×5, へるまん砲2号 ×2, ISod spin（改善前） ×3 — 17 of the 19 are
  gray-base, and ガムシロ積み / 山岳積み2号 now also exist as per-piece
  wiki-sourced forms alongside their hd-mids string diagrams.
- needsCheck this batch: **327** — pattern/continuation fumens with no
  build stages 153; truncated URLs 111; non-single-piece page transitions
  32; gray base with enclosed gaps 20; decode failed 4; fumen page field
  not readable 3; check-1 failures 2; no valid placement order 1; bag
  rule violated 1. Cumulative needsCheck: 1,727. The "no stages" share
  remains structural: this range is heavy on PC-pattern and
  continuation fumens (BT砲's 31 route links, the many 最少パフェパターン
  links) rather than sequential builds.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 115 relation entries this batch; the merge attached
  provenance to 28 file entries cumulatively, +6 this batch)**: the
  BL砲EXT 組み換え group — BL砲 / WL砲 / 富嶽LK砲 / クリムゾンソウル /
  真紅一閃 as 1巡目一部分組み換え sources — is restated on the
  クリムゾンソウル, WL砲, BL砲 and 富嶽LK砲 pages (pp815–823), the fifth
  through eighth statements of the same recombination family; 銀山式
  開幕インペリアルクロス is stated as an LK式かざぐるま 派生 (p825);
  モルトシロップ積み is a ガムシロ積み 同形派生 (p853); DRUF砲 is a
  メタリックグローブ 派生 (p869); 暁闇砲 ↔ You式メカニカルTSD 類似
  （1巡目Jミノ固定） (p889); LightBlue Dire Mondo lists Blue Dire Mondo
  and Hart as 類似 (p891); 糸砲 lists 山岳積み and 塩焼き砲4号 as 類似
  (p892); Riif積み v3 carries a six-way 類似 group （タンドリーチキン積み,
  満月積み, Riif積み v3(Sホールド), 暁積み, 10分の1引いたら何もできない砲,
  跳び箱積み） (p901); BT砲 lists 超BT and 罰金砲（へるまん砲） as 類似
  (p902), closing the batch-4 罰金砲 ↔ 超BT reciprocal pair into a
  triangle; 銀山積み改³ lists CTスキャン積み, イルミネイトDT, 開幕SZDT砲,
  ピラミッドDT and 婿DT as a 類似 group (p924); 真PT積み・裏 is
  page-stated as 真PT積み's first-bag shape shifted by one column
  （真PT積みの1巡目全体形を1列ずらしたテンプレ）, with 真PT積み also
  listed under 類似関係 (p959); Cat TST ↔ Badger TST 類似 （2巡目合流）
  (p960) and Good TST ↔ Lost TST 類似 (p962). Name-only cases were NOT
  treated as derivations: チーズ積み改, あいりんTSD亜種, 二方法砲 v2/v3,
  笹式開幕STSD改, ジオラマTD v3/v4/v5, 銀山積み改, ISod spin
  改善前/改善後, ダルスフレイムパフェ 改善前/改善後, レックウザ積み亜種
  and 開幕ヨグソトース 改良前/改良後 carry version/revision-looking
  names but state no derivation on their pages — recorded as notes only.
- **ネタ**: the merge marked 9 entries ネタ this batch (cumulative 10):
  ジオMC ×2, SF砲 ×5 and へるまん砲2号 ×2, all adopted and kept like any
  other entry.
- Blocked / skipped, noted not bypassed: チーズ積み, ILSZパフェ積み
  （分離）, PC-Cross (p829), 仏積み (p847), イクリプスセット (p865) and
  風穴砲 (p886) are **image-only** (no fumen links at all) — recorded as
  such. Meta/list pages with no fumens: p788 未記入 (14
  pending-registration names), the DTテンプレ list page, similarity-index
  pages 817/820, and p961 TSTの位置別TDアタックテンプレ一覧 (members-only
  banner; its 1列–7列 category sections are collapsed in text
  extraction). Collapsed atwiki sections' fumen links remain missed —
  noted on each affected page's harvest record. No failed request was
  re-issued; nothing committed or pushed.

## Update 2026-12-10 (batch 6) — wiki harvest batch 6

Same channel and rules as batches 1–5 (live atwiki pages via the text
fetcher; each fumen link followed once; truncated URLs stored as
prefixes; mode letter normalized to v with origMode kept; nothing
committed or pushed — the consolidated final PR decision stands).
This batch was harvested in parallel page chunks, which caused
browser-service 429s: seven page fetches initially failed and were
recovered by a strictly sequential page retry, while three fumen
follows returned no URL at all and were not retried.

- Pages harvested: **150 this batch** (worklist order; page ids
  963–966, 968–970, 972–994, 996–1000, 1003–1010, 1014–1016,
  1019–1030, 1032–1051, 1054–1061, 1063–1065, 1067–1089, 1092–1110,
  1112, 1114–1118, 1120–1122, 1124–1133) → **cumulative 915 of 1,562**.
  Remaining: 647; next unprocessed page in worklist order is 1134
  STZパフェ 端凹.
- Link fumens this batch: 303 recorded — **180 complete (v115 65,
  D115 115)**, **120 truncated (v115 40, D115 80)**, and **3 labels
  with no URL returned** (browser-service 429 on the fumen follow:
  p1082 MDF ×2, p1096 呼隊の岩 ×1; recorded with labels/notes, never
  retried). Tag fumens: +438 (cumulative 2,275, all decoded and
  archived). Cumulative link fumens: 1,161 complete, 869 truncated,
  3 missing-URL. Error-carried URLs were validated locally with the
  archive decoder before recording; short error URLs that decode were
  stored complete with a note. One complete-form URL failed local
  decode and is flagged copy-unverified, never re-fetched (p1094
  Spade v2 テト譜). The seven recovered 429 pages (pp964, 993, 1025,
  1054, 1055, 1058, 1107) contributed 12 link fumens and 16 tag
  fumens on sequential retry.
- Conversion: cumulative converted set is now 108 pre-dedupe → 99
  distinct shapes (72 of the distinct shapes are gray-base); **this
  batch appended 6 entries and merged 0 names** →
  `tools/butter/wiki-templates.json` now holds **2,208 entries**, and
  the shipped checker re-run passes **2,208/2,208 (checks 1–8 incl.
  mirrors, run in 8 parallel chunks)**. Archive: 232,290 records
  (+614 new). The 6 new entries: Gogol_WELL＿TSD, Eliminated TST 2,
  ナズ砲１号, skylee, トロDTD (all gray-base) and FF砲(別形), the
  last marked ネタ.
- needsCheck this batch: **300** — pattern/continuation fumens with no
  build stages 160; truncated URLs 120; non-single-piece page
  transitions 11; pre-drawn/single-page board partition impossible 3;
  missing URL (429, no URL returned) 3; no valid placement order 1;
  decode failed 1; gray base with enclosed gaps 1. Cumulative
  needsCheck: 2,027.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 117 relation entries this batch; the merge attached
  provenance to 31 file entries cumulatively, +3 this batch)**:
  Badger TST lists Cat TST （2巡目合流） and 塩焼き砲4号 (2巡目確定
  route agreement) as 類似 (p963), reciprocating batch 5's Cat TST
  note; 山岳積み3号's ideal shape is page-stated equal to はちみつ砲
  and ガムシロ積み's PC terrain, with 山岳積み2号/メープル積み/山岳積み
  as 類似 (p974); SkDPC becomes 同形 with SDパフェ (p975); Cerise
  Stacking merges into QT砲 （同形・2巡目合流） and lists DQ砲 (p976);
  SeaL ↔ 桟橋TSM is a mutual 1巡目Iミノずらし pair (pp979/980);
  座椅子ブリッジ（Iホールド） is stated as 座椅子ブリッジ with the
  1巡目 I held, also aiming at STパフェ (p1015); the
  パフェ率93.02%ルートの同形テンプレと共通派生 group is restated on
  universalTD (p1019), 朔望月積み (p1023), 双剣積み (p1034),
  カーリング積み(Tホールド) (p1038), ジオラマTD(Sホールド) (p1045),
  帆船TD (p1072) and ノーブルTD (p1087); VIPPER＿CANNON lists
  Badger TST and 真PT積み as 類似 (p1048); 山岳積み lists 糸砲,
  はちみつ砲(Jホールド), 山岳積み2号 and 山岳積み3号 as 類似 (p1073);
  Jigsaw lists 2連パフェ and DPC as 派生 (p1058); FF砲(別形) is
  page-stated as FF砲's 別形 (p1132). Name-only cases were NOT treated
  as derivations: SeaL vs Seal spin (p979), 小望月積み vs the other
  月積み pages (p1025), 天秤積みv2 (p1032), 角煮ーけーあい改 (p1042),
  New Freezer vs Old Freezer (p1083), Spade v2 (p1094), and the
  ぴろしきパフェ variants (pp1130/1131) — recorded as notes only.
- **ネタ**: the merge marked 1 entry ネタ this batch (cumulative 11):
  FF砲(別形), adopted and kept like any other entry. TSTフレーバー's
  page also states ネタ派生/ネタ補完 branches in prose (p1067).
- Blocked / skipped, noted not bypassed: no page remained blocked
  after the sequential 429 recovery. Image-only in exposed text:
  p972 スターチ積み, p1049 小石積み and p1083 New Freezer (the last
  still yielded tag fumens). Meta/profile/list/how-to pages with no
  or example-only fumens: pp964, 981, 1050, 1051, 1059, 1060, 1079,
  1088, 1122, 1127; members-only banners on pp964/981/1088/1127 were
  noted, not bypassed. Collapsed atwiki sections' fumen links remain
  missed — noted on each affected page's harvest record. The three
  429 missing-URL fumen labels (pp1082/1096) are the batch's only
  unrecovered link data. Nothing committed or pushed.

## Update 2026-12-10 (batch 7) — wiki harvest batch 7

Same channel and rules as batches 1–6 (live atwiki pages via the text
fetcher; each fumen link followed once; truncated URLs stored as
prefixes; mode letter normalized to v with origMode kept; nothing
committed or pushed — the consolidated final PR decision stands).
Unlike batch 6, this batch was harvested strictly sequentially (one
fetch at a time, in 25-page chunks): no page-fetch failures and no
429s.

- Pages harvested: **150 this batch** (worklist order; page ids
  1134–1139, 1141–1168, 1171–1178, 1180–1184, 1186–1191, 1193–1211,
  1213–1237, 1239–1250, 1252, 1255–1257, 1259–1262, 1267–1269,
  1271–1281, 1284, 1286–1294, 1297–1305) → **cumulative 1,065 of
  1,562**. Remaining: 497; next unprocessed page in worklist order is
  1307 水無月積み.
- Link fumens this batch: 348 recorded — **196 complete (v115 76,
  D115 120)**, **151 truncated (v115 56, D115 94, m115 1)**, and **1
  label with no URL returned** (p1278 確定かつ簡単な10巡目パフェ; the
  follow returned no URL during a service restart; recorded with
  label/notes, never retried). Tag fumens: +484 (cumulative 2,759, all
  decoded and archived). Cumulative link fumens: 1,357 complete,
  1,020 truncated, 4 missing-URL. Error-carried URLs were validated
  locally with the archive decoder before recording; short error URLs
  that decode were stored complete with a note. Two complete-form URLs
  failed local decode and are flagged copy-unverified, never
  re-fetched (p1174 ｢2巡目 O→L｣ → 派生, p1225 ADT Opener 3
  最少パフェパターン).
- Conversion: cumulative converted set is now 114 pre-dedupe → 105
  distinct shapes (74 of the distinct shapes are gray-base); **this
  batch appended 6 entries and merged 0 names** →
  `tools/butter/wiki-templates.json` now holds **2,214 entries**, and
  the shipped checker re-run passes **2,214/2,214 (checks 1–8 incl.
  mirrors, run in 8 parallel chunks)**. Archive: 232,968 records
  (+678 new). The 6 new entries: Cherry Cross'em (gray-base),
  ナズ砲２号, まくらネコ, 麝香砲 (gray-base) and
  なんでもコメント欄/ログ ×2.
- needsCheck this batch: **353** — pattern/continuation fumens with no
  build stages 170; truncated URLs 151; non-single-piece page
  transitions 9; pre-drawn/single-page board partition impossible 7;
  gray base with enclosed gaps 7; bag rule violated 3; decode failed
  2; no valid placement order 2; fewer than 2 pieces 1; missing URL 1.
  Cumulative needsCheck: 2,380.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 210 relation entries this batch; the merge attached
  provenance to 37 file entries cumulatively, +6 this batch)**:
  隼磨TD is a stated 組み換え of くろみつ砲 (1巡目OZミノ組み換え) and
  同形 with オリーブ積み確定ルート at 2巡目Z→S (p1166); ヴィルヌーガ
  lists メカニカルTSD as 派生 (p1164); あんみつSP's ideal shape is
  stated 同形 with 孤月積みA① (p1191); ペストリー確定-builds the
  ベーカリーTD 8段パフェ率93.02% shape (p1213); 開幕SZDT砲 補完
  開幕DT砲（あずにゃん砲） at a stated combined 98.89% (p1245);
  くろみつ砲 can build a shape 同形 with はちみつ砲's ideal form and
  lists 牡蠣積み/如月積み/山岳積み2号/新月積み/はちみつ砲/迷走砲 as
  類似 (p1293); しろみつ砲 is page-stated as buildable when はちみつ砲
  is misbuilt (p1301). Name-only cases were NOT treated as
  derivations: the 削り節 trio (pp1181/1183/1184), AiKu砲改 vs AiKu砲
  (p1224), 恐縮積み2号 (p1305) — recorded as notes only.
- **ネタ**: no new ネタ-marked entries this batch (cumulative 11).
- Blocked / skipped, noted not bypassed: no page remained blocked.
  Image-only in exposed text: p1164 ヴィルヌーガ main shape, p1252
  ドーナツ積み 1巡目, p1262 牡蠣積み, p1272 牡蠣積み2号. Collapsed
  atwiki sections remain unexpanded — notably p1293 くろみつ砲, whose
  exposed text yielded only one derivation fumen and no tag section,
  and pp1252/1262/1272; links inside are missed, noted on each
  affected page's harvest record. Meta/profile pages: p1260 まくらネコ,
  p1268 爾子田, p1269 里乃, p1273 なんでもコメント欄/ログ (27 fumen
  outlinks followed), p1294 どつ, p1297 Lovemantis; members-only
  banners noted, not bypassed. The one missing-URL fumen label (p1278)
  is the batch's only unrecovered link data. Nothing committed or
  pushed.

## Update 2026-12-10 (batch 8) — wiki harvest batch 8

Same channel and rules as batches 1–7 (live atwiki pages via the text
fetcher; each fumen link followed once; truncated URLs stored as
prefixes; mode letter normalized to v with origMode kept; nothing
committed or pushed — the consolidated final PR decision stands).
Harvested strictly sequentially in six 25-page chunks (one fetch at a
time): no page-fetch failures and no 429s.

- Pages harvested: **150 this batch** (worklist order; page ids
  1307–1308, 1310, 1312–1315, 1317, 1319–1326, 1329, 1331–1332,
  1334–1342, 1344–1348, 1352, 1354–1363, 1365, 1367–1370, 1372,
  1374–1375, 1377–1381, 1383–1385, 1387–1388, 1390–1397, 1399–1400,
  1402, 1406, 1408–1419, 1421–1422, 1424–1429, 1433–1467, 1469–1472,
  1474–1475, 1479–1483, 1485–1486, 1488–1495) → **cumulative 1,215 of
  1,562**. Remaining: 347; next unprocessed page in worklist order is
  1496 アンブレラDT.
- Link fumens this batch: 289 recorded — **181 complete (v115 98,
  D115 83)**, **108 truncated (v115 74, D115 34)**, and **0 labels with
  no URL returned**. Tag fumens: +647 (cumulative 3,406, all decoded
  and archived). Cumulative link fumens: 1,538 complete, 1,128
  truncated, 4 missing-URL. Error-carried URLs were validated locally
  with the archive decoder before recording; short error URLs that
  decode were stored complete with a note. One complete-form URL
  failed local decode and is flagged copy-unverified, never re-fetched
  (p1338 shohei909, 間をあけたLST積みをしてSTMB-Caveを繰り返す);
  p1445's 63積みメカニカルTSD v2 loop fumen decodes to 19 pages
  against a 21-page listing and is flagged in its record. Three
  fumens have fields tetris-fumen cannot read (unknown piece values;
  pp1347, 1445, 1454) and land in needsCheck as field-not-readable.
- Conversion: cumulative converted set is now 118 pre-dedupe → 109
  distinct shapes (75 of the distinct shapes are gray-base); **this
  batch appended 4 entries and merged 0 names** →
  `tools/butter/wiki-templates.json` now holds **2,218 entries**, and
  the shipped checker re-run passes **2,218/2,218 (checks 1–8 incl.
  mirrors, run in 8 parallel chunks)**. Archive: 233,794 records
  (+826 new). The 4 new entries: スマッシュボールTSS, 開幕X砲,
  ミグシスDT (gray-base) and マスターボールTSS.
- needsCheck this batch: **289** — pattern/continuation fumens with no
  build stages 156; truncated URLs 108; gray base with enclosed gaps
  10; check failures 4; pre-drawn/single-page board partition
  impossible/ambiguous 4; non-single-piece page transitions 3; fumen
  field not readable 3; decode failed 1. Cumulative needsCheck: 2,669.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 213 relation entries this batch; the merge attached
  provenance to 37 file entries cumulatively, +0 this batch — none of
  the four new entries carried `derivedFrom`)**: 管砲 and 管砲2号 list
  each other as 類似 and state QT砲/DT砲/TKI derivations, with the
  QT&DT → QD → QuDa → 管砲 name origin (pp1315/1331); しじみ砲 lists
  角煮ーけーあい/角煮ーけーあい改 as 類似 and a derivation to
  インペリアルクロス (p1319); TDテンプレからのメカニカルTSD records
  extensive stated TD-template → メカニカルTSD v2 routes （山岳積み2号,
  はちみつ砲, 迷走砲, ホットケーキ積み, ガムシロ積み, 皐月積み,
  Riif積み v3, ヴィルヌーガ, 塩焼き砲3号 and others, p1337);
  最強砲2号 ↔ 最強砲2号改 cross-list each other as 改良前/改良後 and
  both list 最強砲 as 類似 (pp1340/1342); チーズフェスティバル is
  stated to build and complete using only チーズ積み/チーズケーキ積み/
  シリアル積み ideal shapes (p1369); Milky ways v1 ↔ v2 are mutual
  類似 with a stated 6LINEPC派生 on v1 (pp1381/1384); the
  63積みメカニカルTSD chain is stated at multiple points — v1 → v2 as
  改良前/改良後, v2 continuing into the v3 system and v4 合流， v3 as
  v2 rebalanced for setup rate (pp1443/1445/1454); ギャンブルTD v1/v2
  are mutually stated 1巡目ずらし, and ラスベガス砲/モンテカルロ砲 are
  stated ギャンブルTD-concept 亜種 (pp1448/1449/1457/1458); PCC-Spin
  is stated as Cold Clear's opener against Zetris, with a 中あけREN
  derivation (p1450); 仄積み states it can build はちみつ砲/迷走砲/
  ホットケーキ積み ideal shapes (p1456); Riif積み v3(Sホールド) is
  stated as the S-hold version of Riif積み v3 (p1466); 閣TSD(CC砲2号)
  is stated as a template ColdClear built in the opening, its TD
  derivation 同型 with 閣積み (p1475); 詛增駑蠟DT砲亜種 reciprocates
  the batch's earlier 詛增駑蠟DT砲 類似 listing (pp1461/1491).
  Name-only cases were NOT treated as derivations: 開幕超通気砲v2
  (name origin only, p1425), X砲 vs 開幕X砲 (p1482), and other
  version-looking names without a stated relation — recorded as notes
  only.
- **ネタ**: the merge marked 3 entries ネタ this batch (cumulative 14):
  スマッシュボールTSS, 開幕X砲 and マスターボールTSS, adopted and kept
  like any other entry. Two further pages state ネタ status in prose
  without yielding adopted entries: DBT砲 (p1352) and
  フィスフィディちゃん (p1416).
- Blocked / skipped, noted not bypassed: no page remained blocked.
  Image-only or image-centered in exposed text: p1314 Shining Knight
  Stacking （循環 1–3巡目）, p1319 しじみ砲 (1st/2nd-bag builds), p1321
  雨宿り積み (1st-bag build), p1335 洞窟積み (procedure), p1337 (most
  terrain/build detail), p1357 極・最強砲 (no fumen link exposed),
  p1435 ステーブルレストア v.PC (PC-pattern section), p1460 超疾風
  (main shape, no fumen link exposed) and p1495 DTTD砲 (points
  section). Meta/profile/list/guide pages: pp1337, 1338, 1339, 1359,
  1360, 1380, 1385, 1391, 1393; members-only banners on
  pp1339/1380/1393 were noted, not bypassed. Collapsed atwiki
  sections remain unexpanded on pp1319, 1326, 1337, 1368, 1369, 1381,
  1393 and 1466; links inside are missed, noted on each affected
  page's harvest record. Nothing committed or pushed.

## Update 2026-12-10 (batch 9) — wiki harvest batch 9

- Pages: +150 this batch (worklist order; ids 1496–1498, 1501–1502,
  1504–1505, 1507–1520, 1522–1526, 1528, 1532–1535, 1540, 1542, 1544,
  1549–1551, 1553–1556, 1560–1562, 1564–1565, 1568–1569, 1571–1572,
  1575, 1578–1579, 1581–1583, 1585, 1588–1589, 1591–1593, 1595–1596,
  1598–1601, 1603–1604, 1606, 1608–1611, 1613–1614, 1617–1627,
  1629–1632, 1634–1647, 1649–1650, 1652–1662, 1664–1676, 1679–1686,
  1688–1689, 1691, 1693–1696, 1698–1700) → **cumulative 1,365 of
  1,562**. Remaining: 197; next unprocessed page in worklist order is
  1701 LB式開幕こちねこ砲2号. Harvested strictly sequentially in six
  chunks (one fetch at a time); no page-fetch failures and no 429s.
- Link fumens this batch: 336 recorded — **190 complete (v115 121,
  D115 67, m115 2)**, **145 truncated (v115 79, D115 65, m115 1)**, and
  **1 label with no URL returned** (p1683 ツインラブ改 反転テト譜;
  service restart during the follow, never retried). Tag fumens: +381
  (cumulative 3,787, all decoded and archived). Cumulative link fumens:
  1,728 complete, 1,273 truncated, 5 missing-URL. Error-carried URLs
  were validated locally with the archive decoder before recording;
  short error URLs that decode were stored complete with a note. Four
  complete-form URLs failed local decode and are flagged
  copy-unverified, never re-fetched (p1514 弾丸TST TTDTDなどへの派生,
  p1595 インスタントTSDホール, p1599 永劫回帰, p1619 クッション).
  One link is http:// (p1518) and p1601's fumens are on
  knewjade.github.io; stored verbatim.
- Conversion: cumulative converted set is now 127 pre-dedupe → 118
  distinct shapes (81 of the distinct shapes are gray-base); **this
  batch appended 9 entries and merged 0 names** →
  `tools/butter/wiki-templates.json` now holds **2,227 entries**, and
  the shipped checker re-run passes **2,227/2,227 (checks 1–8 incl.
  mirrors, run in 8 parallel chunks)**. Archive: 234,360 records
  (+566 new). The 9 new entries: 弾丸TST, 丸ぱくr SD ×5 (4 gray-base),
  ライトニングトリガー, インフェルノSP (gray-base) and orioA砲
  (gray-base).
- needsCheck this batch: **334** — pattern/continuation fumens with no
  build stages 161; truncated URLs 145; non-single-piece page
  transitions 9; decode failed 4; fumen field not readable 4;
  pre-drawn/single-page board partition impossible/ambiguous 3; no
  valid placement order 3; check failures 2; gray base with enclosed
  gaps 2; missing URL 1. Cumulative needsCheck: 3,003.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 171 relation entries this batch; the merge attached
  provenance to 46 file entries cumulatively, +9 this batch — all nine
  new entries carry `derivedFrom`)**: 弾丸TST, 中開けTT and TTTT砲
  cross-state 類似/同形 with each other and with 名無し(TTDTまで全巡
  確定の2巡目TST) (pp1514/1518/1519); 63積みメカニカルTSD v4 merges
  into the v2 system from bag 6 (p1520); 真紅一閃 restates the
  BL砲/BL砲EXT/WL砲/富嶽LK砲/クリムゾンソウル 1巡目一部分組み換え
  family (p1550); Angel spin is a stated Godspin改変 (TSFIN→アイちゃん
  砲) and Angel spin (gemini ver.) states 1巡目相互補完 with it
  (pp1565/1696); ジトロール ↔ インフェルノSP mutual 類似
  (pp1592/1593); インスタントTSDホール's 派生一覧 lists ダブルダガー,
  インペリアルクロス and メカニカルTSD その1/その2 (p1595);
  2BX砲(Lホールド) is stated 同型 with 2BX砲 apart from the L hold
  (p1666); orioA砲 is stated as Aoiro砲の逆バージョン (p1667);
  ラクダTT ↔ 第1象限TT 2巡目同形 (pp1670/1671); スイカバー砲改 and
  ツインラブ改 are stated 改良版 of their bases (pp1672/1683);
  Primary Color is a stated Stickspin 補完 for the broken under-hole
  case (p1686). Name-only cases were NOT treated as derivations —
  recorded as notes only.
- **ネタ**: the merge marked 1 entry ネタ this batch (cumulative 15):
  orioA砲, adopted and kept like any other entry. Further pages state
  ネタ status in prose without yielding adopted entries: めっちゃ壁DT
  (p1504), 逆位相砲 (p1554), Angel spin (p1565), 富士山TD (p1568),
  ジトロール/インフェルノSP/シトラスミクロス/NM−ATSD 30
  (pp1592/1593/1598/1600), 星空TST (p1617, originally ネタ), GK砲
  (p1664), 竪穴式TD (p1650), 珠算砲/珠算砲2号 (pp1679/1680), True FT
  Cannon (p1673) and Angel spin (gemini ver.) (p1696).
- Blocked / skipped, noted not bypassed: no page remained blocked.
  Image-only or image-centered in exposed text: p1526 DTT(TT)積み
  （補完 sections), p1641 Deep Tidal Darkness, p1644 2D4T, p1662
  Technical Wave 4, p1664 GK砲 and p1689 もっと詳しく！補完解説
  (guide article; examples image-only). Meta/profile/list pages:
  pp1542, 1610, 1613, 1619, 1622, 1643, 1654; members-only banners
  noted, not bypassed. Collapsed atwiki sections remain unexpanded on
  many pages (empty 派生一覧/類似関係 in extracted text); links inside
  are missed, noted on each affected page's harvest record. Nothing
  committed or pushed.

## Update 2026-12-10 (batch 10) — wiki harvest batch 10

- Pages: +150 this batch (worklist order; ids 1701–1709, 1712–1716,
  1718–1721, 1723–1724, 1726, 1729, 1734, 1736, 1739–1742, 1744–1746,
  1749–1751, 1753–1768, 1770–1775, 1778–1779, 1782–1783, 1785–1793,
  1795–1807, 1809–1811, 1814–1815, 1817–1819, 1821–1823, 1825–1833,
  1835, 1837–1841, 1843–1844, 1849, 1851–1853, 1855, 1858–1859, 1861,
  1863–1871, 1873, 1876–1877, 1879, 1881–1884, 1886, 1889–1892, 1895,
  1898, 1900–1902, 1909–1913) → **cumulative 1,515 of 1,562**.
  Remaining: 47; next unprocessed page in worklist order is 1916
  超絶技巧TSM. Harvested strictly sequentially in six 25-page chunks
  (one fetch at a time); no page-fetch failures and no 429s.
- Link fumens this batch: 455 recorded — **296 complete (v115 146,
  D115 150)**, **158 truncated (v115 59, D115 99)**, and **1 missing**
  (p1772 確定ふぃにそいそ砲 10巡目28LPC最小パターンテト譜: full URL
  was displayed but the recorded transcription failed local decode;
  stored url_missing with reason noted, never re-fetched per the
  once-only rule). Tag fumens: +378 (cumulative 4,165, all decoded
  and archived). Cumulative link fumens: 2,024 complete, 1,431
  truncated, 6 missing-URL. Error-carried URLs were validated locally
  with the archive decoder before recording; error-detail URLs
  truncate at exactly 416 chars (verified this batch). Two
  complete-form URLs failed local decode and are flagged
  copy-unverified, never re-fetched (p1883 配管工DDD 五巡目
  パフェ率100.00%, p1913 みだれTST2号 確定TST→TST…); two more
  decode failures surfaced in conversion (p1741, p1766).
- Conversion: cumulative converted set is now 132 pre-dedupe → 123
  distinct shapes (84 of the distinct shapes are gray-base); **this
  batch appended 5 entries and merged 0 names** →
  `tools/butter/wiki-templates.json` now holds **2,232 entries**, and
  the shipped checker re-run passes **2,232/2,232 (checks 1–8 incl.
  mirrors, run in 8 parallel chunks)**. Archive: 235,028 records
  (+668 new). The 5 new entries: TTパフェ ×2 (gray-base), Beta DDT
  (gray-base), 開幕RUF (marked ネタ) and テンプレ投稿関連欄/ログ.
- needsCheck this batch: **460** — pattern/continuation fumens with no
  build stages 250; truncated URLs 158; check failures 16; pre-drawn/
  single-page board partition impossible/ambiguous 12; non-single-piece
  page transitions 10; decode failed 4; gray base with enclosed gaps
  3; no valid placement order 4; missing URL 1; bag rule violated 1;
  fumen field not readable 1. Cumulative needsCheck: 3,463.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 187 relation entries this batch; the merge attached
  provenance to 50 file entries cumulatively, +4 this batch)**:
  陰 series mutual 類似 (pp1703/1719/1720); すのこ's stated 派生 to
  6段パフェ後テンプレ/ST積み/LST積み/63積み (p1716) and the TPC
  family's stated base templates (p1718); アイスモナカ積み2号 改良 of
  アイスモナカ積み (p1723); NCTI砲改 改良 of NCTI砲 (p1750);
  ウォーター積み亜種 as ウォーター積み全体ズラし (p1751);
  LB式開幕インペルダウン 類似 r0ny式開幕インペルダウン (p1757);
  確定ふぃにそいそ砲 改良 of ふぃにそいそ砲 (p1772); 最果てTSM α/β
  mutual 類似 and both 類似 ミニダガー (pp1799/1800/1805); 万々歳/
  大喝采/LSFNEO mutual 類似 with LSFNEO as 改良元 (pp1802–1804);
  鉄骨MTT's stated 派生 set (p1817); 開幕ケイブダガー as 中盤
  ケイブダガー opened up (p1826); タルトスピン v1→v2→v3 chain
  (pp1840/1841/1852); みずあめ砲's はちみつ/ガムシロ対抗 naming and
  インペリアルクロス派生 (p1859); ホイップ積み/2号/3号 series 類似
  (pp1900/1901); みだれTST/2号/3号 類似 (pp1910/1913). Name-only
  cases were NOT treated as derivations — recorded as notes only.
- **ネタ**: the merge marked 1 entry ネタ this batch (cumulative 16):
  開幕RUF, adopted and kept like any other entry. Further pages state
  ネタ status in prose without yielding adopted entries: るっふぃん砲
  and 犬型開幕空中TSS (listed as ネタ on p1767), シー…砲改 (p1791),
  クッション式Switchback+D (p1795), T2D (p1871), TransFar spin
  (p1895), and taitai10202's ネタテンプレ専門 profile (p1877).
- Blocked / skipped, noted not bypassed: no page remained blocked.
  Image-only main shapes: p1703 日・陰, p1704 TTパフェ, p1718
  6段パフェ後テンプレ, p1745 カラメル砲, p1746 希望, p1859
  みずあめ砲, p1869 黒積み, p1900 ホイップ積み, p1901
  ホイップ積み2号. Meta/profile/list pages: pp1767, 1793, 1823,
  1825 (comment log; ~130 short-URL comment links not followed per
  the p1273 precedent, 4 direct fumen links harvested), 1843, 1851
  テンプレ一覧 (master list; internal links not followed), 1877,
  1902; members-only banners noted, not bypassed. Collapsed atwiki
  sections remain unexpanded on many pages; links inside are missed,
  noted on each affected page's harvest record. Nothing committed or
  pushed.

## Update 2026-12-11 (batch 11, final) — wiki harvest complete

- Pages: +47 this batch (ids 1916, 1921, 1925–1926, 1928–1932, 1937,
  1939, 1941–1947, 1949–1952, 1954–1956, 1961, 1963–1965, 1968,
  1970–1971, 1975, 1977–1982, 1986–1993) → **cumulative 1,562 of
  1,562; the wiki worklist is complete and no pages remain unread**.
  Harvested strictly sequentially; no page-fetch failures and no 429s.
  One fumen follow (p1937 お天気予砲 妥協形パフェパターン) returned no
  URL during a service restart and was not retried.
- Link fumens this batch: 236 recorded — **161 complete (v115 32,
  D115 129)**, **74 truncated**, **1 missing-URL**. Tag fumens: +120
  (cumulative 4,285, all decoded and archived). Cumulative link
  fumens: 3,697 — 2,188 complete (v115 1,502, D115 682, m115 4),
  1,508 truncated, 1 missing-URL. One complete-form URL failed local
  decode and is flagged copy-unverified (p1945 七変化 超簡易補完).
- Missing-URL recovery (owner-pre-approved, sequential): p1082 MDF
  4段パフェ率16.19% recovered complete (D115, 3 pages) and p1096
  呼隊の岩 テト譜 recovered complete (v115, 9 pages); p1082 MDF テト譜
  recovered as a complete-form v115 URL but local decode fails, stored
  copy-unverified; p1278 確定かつ簡単な10巡目パフェ, p1683 ツインラブ改
  反転テト譜 and p1772 10巡目28LPC最小パターンテト譜 each returned only
  a 416-char truncated prefix and remain url_partial. None of the six
  remained without any URL; in conversion the two recovered completes
  produced no stages, the copy-unverified one is decode-failed, and the
  three prefixes are truncated-URL needsCheck.
- Conversion: cumulative converted set is now 136 pre-dedupe → 127
  distinct shapes (87 gray-base); **this batch appended 4 entries and
  merged 0 names** → `tools/butter/wiki-templates.json` now holds
  **2,236 entries**, and the shipped checker re-run passes
  **2,236/2,236 (checks 1–8 incl. mirrors, 8 parallel chunks)**.
  Archive: 235,310 records (+282 new). The 4 new entries: Rough Studio
  Stacking ×2 (gray-base), くじらMTパフェ (gray-base), SparkShade.
- needsCheck this batch: **234** — pattern/continuation fumens with no
  build stages 150; truncated URLs 74; gray-base enclosed gaps 2;
  check failures 2; non-single-piece page transitions 2; partition
  impossible/ambiguous 1; missing URL 1; fumen field not readable 1;
  decode failed 1. Cumulative needsCheck: 3,697.
- **Derivation provenance (all page-stated, recorded verbatim in
  `harvest.jsonl`; 50 relation entries this batch; the merge attached
  provenance to 54 file entries cumulatively, +4 this batch)**:
  SingleYou as the stated source of null ST/雫砲/漣砲 and 1巡目同形
  with SDパフェ/Stickspin (p1932); 社畜DTD from 社畜トレイン and 類似
  Seal spin (p1928); TeaL → メカニカルハート (p1961); Rough Studio
  Stacking and くじらMTパフェ → メカニカルTSD (pp1965/1968);
  ウニミエルMT → 中あけREN (p1971); SparkShade 類似 Spade/Spade v2
  (p1975); ユニくろ 類似 くろみつ砲/ユニカール積み (p1980); 狐火砲
  1号/2号/3号 mutual 類似 (pp1987–1989, 1993); 天衣無砲 → 6-3積み
  (p1990). Name-only cases were NOT treated as derivations.
- **ネタ**: no new ネタ-marked entries this batch (cumulative 16).
- Blocked / skipped, noted not bypassed: no page remained blocked and
  no worklist page is unread. Image-only main shapes include p1926
  ホイップ積み3号, p1930 ダルスフレイムSDTD, p1931 Render TSD and
  p1991 水金地火木土天海冥そ. Meta/profile/guide pages: p1929 零,
  p1939 SFinder Site の使い方, p1993 狐火砲2号，狐火砲3号.
  Members-only banners noted, not bypassed. Collapsed atwiki sections
  remain unexpanded on many pages; links inside are missed, noted on
  each affected page's harvest record. Nothing committed or pushed;
  the consolidated final PR is the next step.

## Update 2026-12-11 — per-template generated fumens (`fumen` / `mirrorFumen`)

Owner/Claude Code instruction: so the templates can be browsed as fumens,
every entry now carries a generated `fumen`, and `mirrorFumen` for the
mirrored form. These are **rebuilt from the checked book coordinates, never
cut from the source site's fumen** (a source fumen may pack several shapes
into one fumen or be truncated); `source.fumen` is untouched and remains
the provenance record. Code: `bench/template-fumen.mjs` (generation +
verification), `bench/add-template-fumens.mjs` (idempotent regeneration),
and check 9 in `bench/check-templates.mjs`.

Conventions:

- 1 template = 1 fumen, one page per placed piece in `book` order; the
  `then` firing pieces are the final page(s). Each page's field is the
  cumulative board before that page's piece and the piece is the page
  operation (rotation derived from the book cells; `then` pieces prefer
  their declared `rot`), so field + operation is the cumulative board up
  to and including that page. The field is written explicitly on every
  page — 986 entries have full rows in the completed shape, and lock +
  line-clear inheritance would destroy the schematic board.
- Pre-existing cells (the gray base of the 1,173 `base:"gray"` entries,
  and the pre-existing stack of 6 hand-authored mid forms) are drawn gray
  from page 1. Flags are lock + colorize on every page, so placed pieces
  keep their colors instead of graying out.
- Fumen has no hold slot: an entry's `hold` (2 entries) is a page-1
  comment `hold: L`, explicitly cleared on the next page (fumen comments
  otherwise persist). A `then` page is commented `then: TSD` (the stored
  spin label; 123 entries have a `then`) or `then: clear N` for a
  non-spin firing piece.
- The mirrored form mirrors piece types (j↔l, s↔z) and cells (x → 9−x),
  base and hold included, then follows the same procedure.

Derivations (owner addition): an entry with a stated derivation parent
present in the file starts its fumen with the parent's page sequence, then
continues into its own pieces, recursively (chain from the root), so
viewing shows the derivation from the original. The first page of each
derived segment is commented `derived from <parent name>`. Parent
selection: `derivedFrom` also records similarity relations （類似/同形/同型）,
which are not parents, so the parent is the first `derivedFrom` entry with
a derivation-type relation （派生/亜種/組み換え/別形/派生・補完/逆バージョン/
*ホールド版） whose name resolves to exactly one other entry in the file
(name/en/names[].name; a same-name sibling shape counts). Counts over the
54 `derivedFrom`-bearing entries: **8 carry a parent prefix** （グレートDDT
×2, MKO積み亜種 → MKO積み, グリッターブローチ(Oホールド) →
グリッターブローチ, TTパフェ ×2, Rough Studio Stacking ×2 — the three
same-name pairs derive from each other, so their chains are
cycle-truncated after one prefix segment, 6 entries in all); **29 are
parent-not-in-file** and generated standalone (listed below); 16 state
only similarity relations and are standalone (no parent claimed); 1 has
no named relation. Parent-not-in-file (entry → named parent):
開幕パフェ積み(中あけ型) → 開幕パフェ積み(中あけ型), 合掌TSDパフェ →
More式合掌, アニィティメパフェ ×2 → アニィティメパフェ (IJ土台),
にはち砲 → にはち砲, カルデラ積み → 確定火力派生1,
Mr. T-Spin's STD → のそみ砲, やにやに積み → 3巡目 3パターン確定STSD,
seicepsbuS enihcaM gniweS → 理想形 → 5巡目14段パフェ, 塩焼き砲4号 →
塩焼き砲4号, 2(JT) ×2 → TRT砲, 七篠積み → HTSD,
ファーストDT(Lホールド) → ファーストDT, ガムシロ積み → 確定STSD,
山岳積み2号 → 山岳積み2号, Eliminated TST 2 → Eliminated TST 2,
FF砲(別形) → FF砲, Cherry Cross'em → インペリアルクロス, ナズ砲２号 →
TSD（例）, なんでもコメント欄/ログ ×2 → Rlif積みv3, 弾丸TST →
6段パフェなどのパフェ重視のルート, ライトニングトリガー → DT砲,
orioA砲 → Aoiro砲, Beta DDT → BT砲, テンプレ投稿関連欄/ログ →
テンプレ投稿関連欄/ログ, くじらMTパフェ → DQ, SparkShade →
6段パフェ後テンプレ.

Verification (check 9, all entries, both orientations): decode each
generated fumen and require every page's field, operation cells and piece
type to reproduce the expected cumulative board cell-for-cell — parent
prefix pages against the parent's book, the entry's own pages against its
own book — plus the hold/then/derived comments. **2,236/2,236 entries
pass, 0 exceptions** (no piece's cells failed to match an SRS rotation).
24,420 pages in total across both orientations; fumen length avg 73.9
chars, max 360. File size 4,666,552 → 5,077,615 bytes (+411,063).

## Update 2026-12-11 — derived-template `parent` / `startFrom`

Request: `reports/2026-12-11-derived-templates-claude.md` (main) — for the
derived templates excluded from the search site, identify the single parent
template in the file and the typed board the derivation starts from, read
from the original source fumen; list derivations whose parent is not in the
collected data instead of forcing a match.

Count correction first: in `wiki-templates.json`, entries whose
`derivedFrom` states relation 派生 number **27 in total, of which 20 have a
gray base** (`base:"gray"`); the other 7 have no pre-existing cells at all,
so there is no starting board to continue from and no fields were added
（グレートDDT [stage pages 3–4], ナズ砲２号, なんでもコメント欄/ログ ×2,
弾丸TST, テンプレ投稿関連欄/ログ, SparkShade). グレートDDT is 2 entries
in the file, 1 of them gray-base — not 6. The work below covers the 20
gray-base entries.

### Schema

- `startFrom: {kind: "completed"|"afterFire", rows: [string, ...]}` — the
  typed starting board, top row first, piece-type letters (`iotszjl`) and
  `.` for empty, never gray. `completed` = parent shape as built (book
  placed, not yet fired); `afterFire` = after the parent's `then` piece
  fires and full rows clear. The cells are exactly the entry's
  pre-existing (base) cells, with types read from the entry's own source
  fumen (pages up to the stage's first page; field / field+operation /
  after-clear boards whose positions are exactly the base cells).
- `parent: {name, fumen}` — the single other entry in the file whose
  completed/afterFire board equals `startFrom` cell-for-cell, types
  included; identified uniquely by its generated `fumen`.
- Generated `fumen`/`mirrorFumen` now draw the base typed (not gray) for
  entries carrying `startFrom`.
- Tooling: `bench/add-derived-parents.mjs` (recomputes the fields
  idempotently, prints the resolved/unresolved table, refuses to write if a
  resolved book fails checks 1–8 on top of its `startFrom`),
  `bench/template-fumen.mjs` (schema helpers), check 10 in
  `bench/check-templates.mjs` (startFrom cells == base cells, no gray;
  book passes checks 1–8 on top of startFrom, mirror included; parent
  resolves uniquely by fumen and its completed/afterFire board ==
  startFrom cell-for-cell, mirrored too). `startFrom` without `parent` is
  allowed and means the parent stage is not in the file.

### Resolved: 3 of 20 gray-base entries carry `startFrom`; 1 also `parent`

- **グレートDDT** (stage pages 6–7) — `parent` = the other グレートDDT
  entry (stage pages 3–4), `startFrom.kind = "afterFire"` (8 cells, read
  from source pages 3–4: the parent's TSD fires and the residue is the
  base). Parent afterFire board == startFrom cell-for-cell, mirror too.
  This is the entry whose generated fumen page 1 previously showed the
  gray base after the parent prefix; the derived segment now starts from
  the typed residue.
- **にはち砲** — `startFrom` only (`afterFire`, 14 cells, source page 3
  「3巡目」 after its T-spin clears). No entry in the file has this
  completed/afterFire board: the parent stage exists only as earlier
  pages of the same source fumen and was never adopted as an entry.
- **くじらMTパフェ** — `startFrom` only (`afterFire`, 18 cells, source
  page 1 「1巡目」 after clear). Same parent situation as にはち砲.

Parent search was by board equality over all 2,236 entries (completed and
afterFire boards), not by name — consistent with the request's finding
that name lookup matches 0. Only グレートDDT matched.

### Unresolved: 17 gray-base entries (parent/startFrom not established)

For these, the source fumen does not establish the starting board typed:
the residue is already gray when the fumen starts (earlier bags are not
shown), so cell types would have to be guessed. No fields added; they stay
out of the site for now. Types established / base cells, from the source
fumen:

| entry | typed / base | note |
|---|---|---|
| 開幕パフェ積み（中あけ型） | 18/34 | residue gray from page 1 |
| カルデラ積み | 20/48 | fumen starts at 「2巡目終了時」, gray |
| Mr. T-Spin's STD | 27/34 | 7 residue cells pre-grayed |
| やにやに積み | 21/34 | 13 residue cells pre-grayed |
| seicepsbuS enihcaM gniweS | 19/34 | page 1 is the gray residue board |
| 塩焼き砲4号 | 0/26 | page 1 「2巡目終了時」 all gray |
| 2(JT) ×2 | 0/26 | page 1 「2(JT)妥協形3巡目」 all gray |
| 七篠積み | 27/44 | 17 residue cells pre-grayed |
| ガムシロ積み | 0/26 | base positions never appear as a whole board in the source fumen (S-piece animation pages; gray subset only) |
| 山岳積み2号 | 0/26 | 「2巡後 …の地形」 boards all gray |
| Eliminated TST 2 | 20/24 | 4 residue cells pre-grayed |
| Cherry Cross'em | 24/34 | 10 residue cells pre-grayed |
| TTパフェ (pages 3–4) | 16/34 | 18 residue cells pre-grayed |
| TTパフェ (pages 2–3) | 0/26 | page 1 all gray |
| Rough Studio Stacking ×2 | 24/44, 19/44 | 8巡目 residue partly pre-grayed (earlier pages schematic/gray) |

Archive check: the other fumens collected from the same wiki pages
(`fumen-archive.jsonl`, 129 records for these pages) were also searched
for a typed board on the base positions. None fully types any of the 17;
the only improvement is 山岳積み2号 (another fumen on its page types
17/26 cells, still 9 gray). Resolving the rest needs source material
showing the earlier bags typed (e.g. the parent template's own build
fumen), or adopting the parent stages as entries in their own right —
neither was forced here.

### Verification

Full checker re-run after the change (`node bench/check-templates.mjs`,
single process, check 1 active): **2,236/2,236 entries pass checks 1–10
incl. mirrors; check 9 round-trip 2,236/2,236; check 10 (parent/startFrom)
3/3 entries carrying the fields pass.** Regenerating fumens is idempotent
(`add-derived-parents.mjs` then `add-template-fumens.mjs` reproduces the
file byte-for-byte; the latter now rewrites `parent.fumen` pointers when a
parent's generated fumen changes). File size 5,077,615 → 5,078,280 bytes.
