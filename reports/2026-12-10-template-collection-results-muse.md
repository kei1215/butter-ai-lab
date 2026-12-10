# Template re-collection — results (Muse, 2026-12-10)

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
