# Phase 9.0 baseline and repository audit

Audited on 2026-11-30. The branch starts from GitHub `main` at `97bf691708d87a2e3291e606e7cbfac24469148d`, the Phase 8.3 merge. Its tree matches the approved `1f656f3` release candidate, **0.8.0-rc.4**. This checkpoint records behavior and design only.

| Status | What exists |
| --- | --- |
| Implemented | Static vanilla-JS PWA, offline guest Classic using V2 and empty starts, current scoring, touch/mouse/keyboard placement, 48 Adventure levels, 11 rotating UTC Daily puzzles, four tutorial lessons, 24 materials, local bests/stats/achievements and portable backups. |
| Experimental | V3, varied starting boards, same-transcript alternative scores, two-hand witnesses, and the isolated DOM/Canvas-board and haptics labs. |
| Planned | Immutable versioned shape packs, deterministic pure engine and V4, material and feedback polish, optional Firebase competition and native iOS. |
| Awaiting manual verification | Physical iOS Safari and Home Screen behavior, hardware haptics and device render timing, novice/skilled balance trials, config verification, real auth and deployment/cost approvals. |

[README](README.md) · [Release candidate](RELEASE_CANDIDATE.md) · [Phase 9 roadmap](PHASE_9_ROADMAP.md)

## Verification and repeatability

Run from the project root. This environment used Node 24.22.3 and Chromium 156.0.8078.79 on Linux. Repository CI runs `npm run verify:release` on Node 22. The app, test suite and local comparison tools require no installed npm runtime dependencies.

| Command or check | Observed result |
| --- | --- |
| `npm run verify:release` | 230 tests passed, zero failures. Includes independent replay of 11 Daily and four tutorial witnesses, storage, feedback, legacy backup, campaign, worker and lab coverage. Both Adventure validators replayed all 48 witnesses. |
| `node scripts/benchmark-hands.js v2` | 10,000 dealt hands verified independently, 250 full-board impossibility controls, zero invalid deals or returned timeouts. 25,154 rejected proposals, 693 solvability fallback searches including controls, and 1,929 goal fallbacks. |
| `node scripts/benchmark-hands.js v3` | 10,000 dealt hands verified independently, 250 full-board impossibility controls, zero invalid deals or returned timeouts. 21,379 rejected proposals, 693 solvability fallback searches including controls, 1,831 goal fallbacks and 3,859 constructive fallbacks to V2 including controls. 20 independent checks each of four delivered objectives. |
| `node scripts/validate-openings.js` | 10,000 seeded openings, including 1,977 empty, 3,036 light, 3,023 medium and 1,964 dense, 73 occupancy patterns and zero fallback results. Independent replay verified nonempty opening witnesses. |
| `CHROMIUM_NO_SANDBOX=1 npm run verify:input` | Passed at small/large portrait, landscape, desktop and simulated standalone sizes including 320×448 and 390×844. Checks touch geometry and exact release, cancellations, rapid pickup, keyboard/mouse, focus, stationary gameplay in four modes, Settings scrolling, pagination, unsupported haptics, material save/restore, offline and lab isolation. |
| Service-worker upgrade over a project URL | Replayed shell 15 → 16 in Chromium under `/AlanBlast/` with a waiting worker and an open old client. Closing the old client activated the new worker. Pre-existing Classic, Adventure, Daily and settings restored, and saved content and material collection opened offline. |

The isolated rerun measured **0.686 / 4.225 / 40.598 ms** for V2 and **0.856 / 4.388 / 25.263 ms** for V3 (mean / p95 / maximum). These are warm Node measurements over the respective seeded synthetic corpora. Compare distribution and tail behavior after pinning a shared corpus.

Independent hand verification uses the separate array-based implementation in `tests/reference-solver.js`. It shares the published shape definitions with the optimized solver. Separately pin shape geometry and independently validate catalog normalization when changing the catalog. Use the exact same archived board corpus and seed list to compare future dealers per board. The current hand benchmark shares the PRNG stream between board creation and the dealer, so equivalent seed values and scenario sizes do not imply identical sampled boards across algorithms. Timing includes generation and excludes worker startup and independent verification.

### Seeded gameplay

Reran `node scripts/simulate-balance.js <v2|v3> <empty|varied> 12 300` for all four combinations. All reported non-timing fields matched the archived Phase 8.3 results. Twelve shared seeds per player policy were used across configurations, with six policies and a 300-accepted-move cap. Players include random, immediate scoring, combo, cleanup, solver-informed and all-clear-focused. Opportunities use a 16,000-check search and have a separate unknown category. Capped sessions are right-censored.

| Dealer / start | Accepted moves | Deals | Confirmed opportunities / 100 accepted moves | Unknown goal checks | Actual clears | Multi-line moves | Capped / 72 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| V2 / empty | 10,567 | 3,540 | 0.019 | 324 | 0 | 272 | 25 |
| V2 / varied | 10,995 | 3,681 | 0.246 | 380 | 22 | 308 | 27 |
| V3 / empty | 10,158 | 3,402 | 0.049 | 383 | 5 | 271 | 25 |
| V3 / varied | 11,222 | 3,756 | 0.276 | 459 | 29 | 340 | 28 |

The opening cohort drives much of the effect. Under V2/empty the random policy had median 13 moves and 62 points, greedy 47 and 1,180, combo-focused 149 and 7,908, and solver-informed 300 and 9,055. All 12 solver-informed runs hit the cap. “300 moves” marks observed lower-bound survival. Five repeat intervals appeared in V3/varied and none elsewhere in this sample. V3 delivered 74/477 simultaneous-line objectives on empty starts and 91/560 on varied starts. Draws, score and combo distributions, recurrence and orientation counts for every policy are available in the archive. Scores can reach tens of thousands under the present rules in sustained heuristic play (33,170 observed). Human distribution and the upper tail are still open. [Balance analysis](CLASSIC_BALANCE.md) · [Detailed seeded results](docs/phase-8-3/balance-results.json)

## Shape inventory

Audit normalized the live cell masks by their top-left bounds, checked connectivity and uniqueness, and derived their eight possible grid symmetries. An independent enumerator grew orthogonally connected shapes one cell at a time to establish the coverage through five cells. Every present family includes all its distinct rotations and reflections. “Family” here identifies a free polyomino, so both chiral mirrors are grouped. The live catalogue has 38 unique oriented footprints across 14 families.

| Occupied cells | Live orientations / possible | Live free families / possible | Coverage |
| --- | ---: | ---: | --- |
| 1 | 1 / 1 | 1 / 1 | Single |
| 2 | 2 / 2 | 1 / 1 | Bar |
| 3 | 6 / 6 | 2 / 2 | Bar and corner |
| 4 | 19 / 19 | 5 / 5 | Full coverage by bar, square, T, zigzag and elbow |
| 5 | 7 / 63 | 3 / 12 | I (straight five), V (large corner) and X (cross) |
| 6 and 9 | 3 live | 2 live | Both 2×3 rectangle orientations and the 3×3 square |

The unrepresented five-cell families are **F, L, N, P, T, U, W, Y and Z**. These are gaps in AlanBlox's geometric catalogue. The supplied 26-cell Classic opening fixture gives positive evidence only for the large corner and up/down four-cell Ts recorded there (IDs 15, 17 and 18). The earlier reference and screenshots do not establish a commercial game's full inventory or internal weights. Original candidates such as U, P or T can be evaluated by geometry and gameplay. [Earlier reference evidence](CLASSIC_BALANCE.md#reference-evidence) · [Screenshot study](docs/phase-8-2/VISUAL.md)

V2 uses one implicit ticket per orientation in a fresh shuffled proposal bag. Thus a family with more distinct transforms has more proposal weight. Verification, target filtering and fallback alter the realized frequency. The table counts dealt pieces in each 10,000-hand validation corpus, which deliberately includes difficult boards.

| Family | Stable IDs | V2 dealt | V3 dealt |
| --- | --- | ---: | ---: |
| Single | 0 | 2,081 | 1,986 |
| Two-cell bar | 1–2 | 2,047 | 2,047 |
| Three-cell bar | 3–4 | 1,726 | 1,830 |
| Four-cell bar | 5–6 | 1,542 | 1,623 |
| 2×2 square | 7 | 749 | 728 |
| 3×3 square | 8 | 377 | 377 |
| Three-cell corner | 9–12 | 3,425 | 3,631 |
| Five-cell V | 13–16 | 2,617 | 2,552 |
| Four-cell T | 17–20 | 3,029 | 3,015 |
| Four-cell zigzag | 21–24 | 2,873 | 2,836 |
| Five-cell bar | 25–26 | 1,626 | 1,541 |
| 2×3 rectangle | 27–28 | 1,066 | 1,071 |
| Four-cell elbow | 29–36 | 6,014 | 6,011 |
| Five-cell cross | 37 | 828 | 752 |

No deep freeze or structural validator protects `SHAPES` and its nested arrays. A mutable footprint can disagree with placement masks precomputed at module initialization. Appending a shape to the global array can also change legacy proposal bags, validation ranges and content acceptance. Freeze and version the catalogue before adding candidate shapes, and leave IDs 0–37, their geometry, authored levels and old saved slots pinned. [Live shape catalog](js/pieces.js) · [V4 shape design](GAMEPLAY_V4_DESIGN.md#shape-versions-and-weights)

## Architecture and debt

| Area | Current implementation | Risk or next investigation |
| --- | --- | --- |
| Live dealer | `js/hand-worker.js` runs `js/generator.js` V2 using only board and bag and weights 40/30/20/10. `js/solver.js` uses bitboards, distinct remaining shape orders, row/column unions and bounded proposals, with a separate solvability fallback. Standard reserves a legal hand. Guidance can miss or time out and return that reserve. | Production defaults to `Math.random`. Board/bag alone can regenerate a different pending hand after retry. Keep versioned RNG and explicit job identity before any ranking. Objective budget exhaustion stays different from impossibility. |
| V3 lab | `tools/constructive-dealer.js` considers fixed beam width, front-of-bag slice, occupancy/lines and singleton penalties. Expresses explicit simultaneous lines, falls back to V2 and can log a conditional two-hand witness. Its all-clear coverage remains sparse on unstructured boards. | Split geometry, proof, candidate variety and goal metrics. Benchmark realized opportunities instead of simply increasing weight. Keep the experiment separate from local records and the worker. |
| Rules/scoring | `js/game.js` places, clears and advances a cosmetic theme. `js/scoring.js` computes cells plus `(10n+5n(n−1)/2) × c` plus 100 on all-clear. The combo is uncapped, refreshes to 3, and expires after three accepted misses. | A synthetic state one below `Number.MAX_SAFE_INTEGER` plus a legal five-cell placement produced an unsafe score and failed restoration in `js/storage.js`. The failure was reproduced with a synthetic boundary fixture. Pin old scoring, separate presentation state and enforce arithmetic bounds in the next ruleset. |
| Save/content | Classic keeps the board, ordered revealed hand, bag, score, combo and cosmetics in the `alanblox.save.v1` snapshot. Adventure and Daily store move histories and recompute results from pinned content. Daily uses UTC. `js/save-buffer.js` stages coupled records and checks concurrent changes. `js/backup.js` validates before bounded transactional-style restore. | The Classic version labels the storage format and has no deterministic run seed or scoring identity. Persistence on accepted moves includes synchronous local storage, so measure that outside the lab. Ranked drafts need separate validated storage and resume. |
| Input and paint | `js/input.js` caches geometry with layout/capture/resize invalidation, separates continuous ghost and snap preview, and shares validity logic. `js/preview-state.js` tracks changed cells. `js/view.js` and `js/effects.js` use DOM, WAAPI-style effects, score scheduling and a 24-particle cap. `tools/board-bitmap.js` overlays rasterized CSS board sprites while sharing input, tray, scores and effects. | Bitmap still retains DOM preview work and differs slightly on valid/invalid shading and impact. Release rendering needs more attention than drag median. In a controlled Chromium repro, delaying the parent lab module by 1.5 s let the iframe finish before its listener, leaving controls disabled until an iframe reload. Fix readiness in the lab during Phase 9.3. |
| Audio/haptics | Original synthesized audio and musical combos, optional same-origin samples, visibility/activation guards and bounded voices. The semantic adapter supports browser vibration where exposed and records physical observations in a separate lab. | iOS Safari standard Vibration API unavailable according to compatibility data. Native HTML switch UI support supplies no programmable haptic guarantee. Personal-best haptics and native auth/signing remain future work. |
| Offline and deployment | `sw.js` shell 16 precaches runtime assets, removes retiring caches at activation and leaves developer tools out. Relative project URLs, separate lab memory, and static manifest keep guest installs autonomous. | Profile install/update/refill and background recovery on physical Safari. Keep Firebase modules out of offline/startup dependencies. Optional auth redirects on Pages need explicit validation. |

Materials span eight original world surfaces (Classic, Yarn, Jelly, Wood, Crystal, Ceramic, Ice, Confectionery) and 16 expanded surfaces (Paper, Denim, Metal, Marble, Stained Glass, Plush, Sand, Terrazzo, Circuit, Brick, Clay, Holographic, Honeycomb, Galaxy, Wicker, Glitter). CSS appearance in `materials.css`, motion attributes in `js/themes.js` and `js/material-library.js`, unlock rules, ordering and precaches are maintained in multiple seams. Keep IDs and save semantics when extracting a registry. Use the current original gallery and asset provenance as visual controls. [Materials and assets](MATERIALS.md) · [Audio pipeline](audio/README.md) · [iOS compatibility research](NATIVE_IOS.md)

## Renderer baseline

Repeated the existing performance-lab cross fixture in Chromium at 390×844, DPR 2, at 1× and 4× CPU throttle. The sandbox used Glitter with the same board and tray. Each of 24 passes used 91 dispatched touch moves and one accepted row/column intersection clear (26 points). Each gesture began in the single-cell slot, traversed the board, then ended at the upper-right cell. To repeat manually, visit `/AlanBlast/tools/performance-lab.html` under a local project server or its approved HTTPS preview. Select **Intersecting lines**, **Glitter**, and a renderer/effects combination, load the fixture, record, and drop the single into the intersection. For the trace, dispatch 90 points using `phase = i / 89`, `x = left + width × (0.5 + 0.30 × sin(12 × phase))`, and `y = top + height × (0.5 + 0.32 × cos(11 × phase))`, then one move to the target with the configured touch lift and release. Record the settling interval of about 450 ms after the score update. Repeat three times per configuration. [Lab documentation and matching-renderer captures](docs/phase-8-3/PERFORMANCE.md)

| CPU / board paint | Effects | Frame p95 | Pointer estimate p95 | Release estimate | JS view render |
| --- | --- | ---: | ---: | ---: | ---: |
| 1× DOM | Full | 16.8 | 48.9 | 31.9 | 8.0 |
| 1× DOM | Reduced | 16.7 | 65.1 | 32.4 | 8.2 |
| 1× Canvas board | Full | 16.8 | 49.0 | 40.6 | 16.8 |
| 1× Canvas board | Reduced | 16.7 | 49.0 | 33.4 | 8.6 |
| 4× DOM | Full | 16.8 | 48.9 | 81.9 | 30.1 |
| 4× DOM | Reduced | 16.8 | 47.9 | 74.7 | 28.0 |
| 4× Canvas board | Full | 16.8 | 48.9 | 158.7 | 90.7 |
| 4× Canvas board | Reduced | 16.8 | 47.0 | 128.3 | 58.4 |

Times are milliseconds and each value is the median of three passes. Pointer/release estimates end at the next sampled animation frame. They exclude actual touch hardware/pixel presentation. At 4×, full-effects DOM release ranged from 71.8 to 100.4 ms and Canvas board from 151.8 to 171.8 ms. One DOM pass reached 33.3 ms frame p95. The Canvas surface and backing store account for 3.38 MB of raw RGBA before sprites/GPU storage. Reduced effects remove particles and hide wave paint, so settings still share much of their JS, layout and animation cost. The sandbox omits persistent storage writes and this one-commit fixture excludes a hand refill. It cannot attribute actual hardware latency to input, paint, GC, audio, storage or worker startup.

The earlier geometry audit recorded two bounding-rectangle reads on the optimized path. The active drag writes transforms and changed previews while accepted placements add score, paint, effects and save work. Use physical iOS profiling to separate those costs and investigate cold audio activation, texture paint/compositing, worker startup and refill, OS scheduling and background/foreground. Keep DOM as the default evidence-based starting point. Safari/installed iOS, touch-to-photon timing and native haptics remain unverified. No installed Firefox/WebKit engine was available here. [Input and geometry audit](docs/phase-8-1/PERFORMANCE.md) · [Phase 8.2 release timing](docs/phase-8-2/VERIFICATION.md)
