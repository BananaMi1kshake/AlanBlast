# Clear Priority Classic and Random

## Rules and replay

Classic pins `clear-priority-v1` to the existing 38 playable orientations, current scoring, the existing PCG stream and fixed work limits in `js/rules/endless.js`. The existing worker receives board occupancy, proposal bag, seed and deal index. The worker keeps the witness internal. The replay engine can reconstruct the deal from the same inputs. Inputs such as score, identity, past outcomes, engagement and rank play no part in this generation.

1. Search for a full-board clear on the occupied board. The direct search covers one placement, then two and three using line unions, including row/column intersections. Eligible boards also get a wider bounded search that simulates intermediate clears. Accept every verified all-clear. If the board empties before the tray is spent, verify a legal suffix and preserve all revealed pieces.
2. Search for an immediate line clear. Prefer placements that clear more lines, then leave fewer occupied cells. Complete the tray with a verified suffix.
3. Search for a clear after two or three moves. Reuse the V4 geometry beam and a direct search for covering a row or column across several placements. Replay the actual transitions with simultaneous line removal.
4. Search for a constructive setup with better line readiness or placement shape. The reused beam considers filled lines and intersections, empty-region size, isolated holes and fragmentation.
5. Use the existing solvable-hand fallback, including a deterministic legal library suffix when weighted tickets are unavailable. A later-stage witness can reveal a higher objective and is labeled accordingly. A full board is terminal. If the entire deal is unresolved, the same job remains retryable. With a revealed hand, ordinary game-over rules still apply if the player leaves no legal placement.

The generator works from weighted tickets, then searches other allowed orientations where appropriate. A seed picks ticket order and presentation order within its fixed ruleset. Budget exhaustion means the search stopped at a configured limit. `not-found` means the configured search completed without a witness and may leave other paths unexplored. `unavailable` for an immediate line means the full single-placement footprint scan completed. `unavailable-empty` means there is no occupied board to clear yet. All-clear and sequential searches are bounded. There is no guarantee that other orderings of the same tray will work.

Random pins the previous production dealer `classic-v2-pcg-v1`, with the same V2 weights (40% standard, 30% line, 20% cleanup, 10% all-clear), tickets, deterministic streams and scoring. It retains the old save slot and envelope. The former Classic session comes over with its seed, tray, index, score, best and combo if present. The profile reads pre-upgrade Classic totals as Random. New Classic gets a separate session and profile record. Material unlocks, achievements and settings stay shared. Version 2 backups carry both modes. Importing a version 1 backup puts its old Classic progress in Random. Both mode and rules ID can identify a future independent record.

## Matched board benchmark

Each dealer ran on the same 10,000 seeded boards across eight scenarios (empty, sparse, scatter, clumps, dense, wells, checker/conflict and intersections), plus 250 full-board controls. The independent array solver accepted every emitted tray. It also replays supplied witnesses without the dealer's masks. Each dealer had zero invalid or unresolved trays on the playable corpus and recognized the terminal controls. The common line probe reports confirmed opportunities and keeps unclassified cases visible. An unknown ordering with a verified line is counted under any line.

| Dealer | Immediate line | Sequential-only line | Any line | No line proven | Line availability unknown | Dealer all-clear witnesses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Random | 41.40% | 39.27% | 80.68% | 6.93% | 12.39% | 251 |
| Generous | 52.75% | 33.40% | 86.21% | 6.89% | 6.90% | 1,589 |
| Very Generous | 53.67% | 33.64% | 87.38% | 6.89% | 5.73% | 1,839 |
| Clear Priority | 60.39% | 33.36% | 93.75% | 6.25% | 0% | 1,833 |

Dealer all-clear witnesses include incidental clears, even when a higher stage excluded an empty starting board. Different dealers intentionally seek different objectives, so those counts are lower bounds and should be read alongside the session probe. Clear Priority selected 1,253 all-clears on occupied boards, 4,789 immediate trays, 3,333 sequential trays, and 625 regular trays. The setup stage was selected zero times (0%). An isolated fixture exercises constructive planning. The 625 regular trays came from pure checkerboards and used the legal singleton fallback. The remaining boards received a clearing tray. At least one stage reached its work budget on 2,584 deals. None of those deals stalled.

| Dealer | Recorded fallbacks | Solvability fallbacks | p50 / p95 / p99 / max compute time (ms) | Most frequent orientation |
| --- | ---: | ---: | --- | --- |
| Random | 2,023 | 1,271 | 0.067 / 3.918 / 11.165 / 48.027 | Single, 13.98% |
| Generous | 3,474 | 1,327 | 0.203 / 4.252 / 7.543 / 46.872 | Single, 16.57% |
| Very Generous | 4,376 | 1,321 | 0.224 / 4.949 / 8.447 / 24.536 | Single, 16.64% |
| Clear Priority | 625 | 625 | 0.402 / 5.117 / 6.248 / 37.825 | Single, 19.78% |

The fallback columns report objective fallback for Random, mixed objective or reserve fallback for the two generosity profiles, and the regular stage for Clear Priority. The solvability column identifies reserve or legal-library recovery under each dealer's instrumentation. All 38 orientations and 14 families appeared in each cohort. The per-orientation and family counts, work counts and classification totals are in [matched JSON](matched/). In simulated sessions Clear Priority generated singleton pieces in 12.56% of slots from empty boards and 12.10% from varied starts. Random generated them in 3.25% and 3.30%. Playtest whether this concentration feels repetitive. Timings measure Node 24 compute on x86-64 AMD EPYC 9V74. Clear Priority p95 by selected board scenario was opening 1.64 ms, clumps 5.92 ms, dense 2.48 ms, checker/conflict 0.68 ms. Timings exclude worker startup, messaging, painting and physical phone conditions.

## Matched sessions

Each row represents 16 seeds × 8 policies for the indicated opening with a 300-placement cap. Counts exclude opening all-clears from the rate. A fixed-tray opportunity probe counts confirmed witnesses and records missed work limits separately. Scores are median/p90 at stop or cap. Combo is the median/p90 of each run's peak. Median length accounts for administrative censoring. A game over counts only a game that reached the ordinary terminal state by the cap.

| Opening | Dealer | Actual / confirmed all-clears per 100 moves | Confirmed / unresolved opportunity probes | Median moves | Game overs / 128 | Score median / p90 | Peak combo median / p90 |
| --- | --- | --- | --- | ---: | ---: | --- | --- |
| Empty | Random | 0.007 / 0.014 | 2 / 503 | 44 | 94 | 1,090 / 9,417 | 9 / 22 |
| Empty | Generous | 0.427 / 1.818 | 277 / 483 | 56 | 94 | 1,724 / 15,747 | 12 / 32 |
| Empty | Very Generous | 0.728 / 3.541 | 564 / 490 | 59 | 90 | 2,010 / 15,778 | 14 / 33 |
| Empty | Clear Priority | 0.828 / 3.095 | 613 / 1,241 | 101 | 80 | 7,591 / 48,646 | 30 / 82 |
| Varied | Random | 0.044 / 0.081 | 13 / 515 | 56 | 89 | 1,375 / 10,385 | 11 / 23 |
| Varied | Generous | 0.726 / 0.984 | 160 / 545 | 74 | 93 | 2,540 / 15,654 | 14 / 34 |
| Varied | Very Generous | 1.047 / 1.346 | 216 / 586 | 68 | 91 | 2,260 / 15,117 | 14 / 30 |
| Varied | Clear Priority | 1.048 / 1.315 | 261 / 1,300 | 110 | 84 | 9,090 / 37,293 | 31 / 68 |

| Dealer | Empty single / multi-line placements per 100 moves | Varied single / multi-line placements per 100 moves |
| --- | --- | --- |
| Random | 40.08 / 2.63 | 42.03 / 2.62 |
| Generous | 39.08 / 5.74 | 41.36 / 4.74 |
| Very Generous | 37.94 / 6.54 | 42.39 / 4.30 |
| Clear Priority | 37.51 / 5.05 | 39.83 / 4.18 |

The paired 95% bootstrap interval for Clear Priority's increase in actual all-clears per 100 moves versus Random was +0.477 to +1.167 from empty boards and +0.689 to +1.395 from varied boards. The straightforward policy achieved 1.160 and 1.544 respectively. Clear Priority and Very Generous produced nearly equal varied-start rates across policies. Confirmed opportunities are lower bounds. Probe budget misses were more common with Clear Priority. Among 6,758 generated empty-start session trays and 6,774 varied-start trays, at least one Clear Priority stage reached a limit on 4,164 and 4,420 respectively. No session tray selected setup or regular fallback in this run.

A secondary probe used 8 seeds × 3 policies (straightforward, solver, and all-clear) and capped sessions at 1,000. Each dealer and opening had 8 game overs in 24 sessions. The median length was unreached for all four dealers. Empty/varied actual all-clears per 100 moves were Random 0.000/0.018, Generous 0.074/0.146, Very Generous 0.184/0.268 and Clear Priority 0.424/0.285. Clear Priority's observed p90 scores were 200,560 and 148,392, and p90 peak combos were 97 and 89. These scores illustrate the effect of retaining the same scoring rules in longer, clear-rich games. They are separate from Random's records. Full policy, survival and distribution summaries are in [300-move sessions](sessions-300.json) and [1,000-move sessions](sessions-1000.json).

## Reproduce and playtest

```sh
for dealer in random generous veryGenerous clearPriority; do
  node scripts/benchmark-hands.js matched "$dealer" 10000
  for opening in empty varied; do
    node scripts/simulate-balance.js "$dealer" "$opening" 16 300
    ALANBLOX_POLICIES=straightforward,solver,allClear node scripts/simulate-balance.js "$dealer" "$opening" 8 1000
  done
done
```

Save a simulation batch as `<dealer>-<opening>.json` in a directory, then pass that directory to `node scripts/summarize-balance.js`. The unit fixtures cover the objective order, one-, two- and three-move all-clears, intersecting lines, retained suffixes, sequential clears, constructive metrics, fallback, bounded outcomes, and the legacy migration. The browser suite compares the same Clear Priority replay digest across Node and Chromium.

- Install this build from Settings on iPhone Safari and from the Home Screen app. Check that Random resumes the previous Classic tray and score and that Classic begins separately.
- Put the phone offline and reopen it. Place pieces through multiple refills in both modes. Check Adventure, Daily and one material unlock from the existing profile.
- Drag from each tray slot to board edges, including after rotating or backgrounding. Look for dropped touch frames or a pause between the last placement and refill on sparse and congested boards. Compare first refill after startup with later refills.
- Play comparable Clear Priority, Very Generous, and V2 seeds in the Gameplay Lab. Check if the hints are recognizable, if small shapes repeat too often, and if long combos stay engaging. Confirm unused slots survive an early full-board clear. Export any run to JSON before closing its tab.

[Hosted lab, updates, and rollback](../PAGES_PLAYTEST.md)
