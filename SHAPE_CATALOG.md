# Shape catalogue

Phase 9.1 separates the versioned shape definitions from the dealer. Classic, Adventure, Daily and Tutorial still use the same 38 orientations through the existing `js/pieces.js` facade. Existing board cells, revealed hands, bag order, authored trays and backups keep their original IDs and meaning.

## Audit and expansion

| Pack | IDs | Oriented footprints | Families | Fingerprint |
| --- | --- | ---: | ---: | --- |
| `classic-v1` | 0–37 | 38 | 14 | `fnv1a32:88733476` |
| `lab-pentomino-v1` | 0–53 | 54 | 17 | `fnv1a32:c7e5394e` |

The [Phase 9.0 audit](PHASE_9_BASELINE.md#shape-inventory) found all one- to four-cell free polyomino families in the production pack, plus the five-cell I, V and X, both orientations of the 2×3 rectangle, and the 3×3 square. The lab pack adds these geometric candidates for varied board gaps.

| Family | IDs | Distinct rotations | Additional reflected orientations | Placement to explore |
| --- | --- | ---: | ---: | --- |
| U pentomino | 38–41 | 4 | 0 | Fits around a one-cell protrusion. |
| P pentomino | 42–49 | 4 | 4 | Fits a 2×2 pocket with one extra adjacent cell. |
| T pentomino | 50–53 | 4 | 0 | Reaches a bar of three cells from a narrow stem. |

Six of the twelve standard pentomino families remain outside the lab pack. The added shapes are AlanBlox experiment choices. The Phase 9.0 audit documents the limits of the reference-game evidence.

## Version and ID contract

- IDs are pack indices. IDs 0–37 are frozen for saves, backups, authored content and V2. An experimental pack may extend the pinned manifest by appending entries. Any change to pack composition or the ID-to-footprint mapping requires a new pack version. Reusing a legacy ID for a new footprint would require an explicit migration.
- Each family contains every distinct rotation and reflection of its first listed member. Coordinates start at the minimum occupied x and y and sort by row, then column. A clockwise rotation applies after an optional left/right reflection. Symmetric duplicates share the first representative encountered, with unreflected rotations taking precedence.
- Geometry must contain unique integer cells, fit the 8×8 board, and be connected along edges. Enclosed holes are valid if the occupied cells remain connected. Exact normalized masks set bit `8*y + x` for each occupied cell.
- The manifest contains `[id, family, name, color, width, height, cells]` entries in ID order. The fingerprint is FNV-1a 32 over the UTF-8 JSON manifest. It serves as a regression identifier. The [pre-refactor test fixture](tests/fixtures/legacy-shapes-v1.json) independently pins a SHA-256 of the original shape records plus seeded shuffle-bag and V2 outputs.

## Use the development viewer

From the repository root, run `python -m http.server 8000` and open [the local shape catalogue](http://localhost:8000/tools/shape-catalog.html). The localhost [Gameplay Lab](http://localhost:8000/tools/gameplay-lab.html) also links to it. Cards use the game's DOM piece renderer. Open **Family weights and frequencies** to show the family table. The table and orientation cards display weights, theoretical draw shares and benchmark counts. Filter by family to inspect specific orientations. The benchmark runs in a worker with a seeded synthetic board corpus. Edits live in the current viewer session.

Click **Measure distribution** to run either of these profiles.

- **Production V2** uses the production strategy mix and an empty proposal bag at the start of each sampled board. The displayed nominal weight is one for each orientation, so the family weight equals its orientation count. Observed proposals count raw bag draws, including retries. Accepted slots count the returned tray, including any constructed or fallback pieces.
- **Experimental pentominoes** draws a family by weight, then draws one of its orientations by a separate within-family weight. A family with eight orientations has the same total chance as a family with one when the family weights are equal. Defaults are one at both levels. Zero disables a family or orientation. At least one family and at least one orientation within every enabled family must carry positive weight. The worker samples with replacement, checks tray completion using the same placement and line-clearing rules, and skips a board after 12 unsuccessful attempts. It reports proposal timeouts separately. A skipped board establishes only that no sampled hand was accepted within the limits.

Both profiles use the same four synthetic occupancy settings for a seed. Percentages use all proposed or accepted piece slots as their respective denominators. Filtering changes the accepted distribution. For example, with seed 9179 and 180 boards, V2 logged 461 proposed hands and accepted 180. The default lab profile logged 318 proposals and accepted 179, with one skipped board and zero proposal timeouts. Each of the three added families contributed 39 of the 537 accepted slots. The profiles use different acceptance policies. These figures describe the synthetic boards and cannot establish live session frequencies, balance or player preference.

## Verification

`npm run verify:release` exercises the legacy shape contract, save and backup compatibility, all 48 Adventure witnesses, all 11 Daily witnesses, four tutorials and the V2 benchmark. `npm run verify:input` checks the viewer and DOM/Canvas footprint agreement in Chromium at a GitHub Pages-style project path. The catalogue is a localhost development tool and requires its source files to be available from the local server.
