# Phase 9.2.1 results

**Start human playtests with Generous and Very Generous.** Generous is a lower-concentration step up from V4 C. Very Generous provides the clearest increase in actual clears and tests the upper end for repetition. Include Balanced as the lower setting. The experimental results do not pick a production profile.

## Why previous rates were low

V2 and V3 reserve solvable hands, then pursue weighted objectives. V4 improves construction but still requests an all-clear on a subset of trays and can stop at its work limit. A standard or line clear can still leave scattered blocks. A new hand must match the exact gaps of the remaining board, so increasing the all-clear weight alone spends more search on many implausible positions.

In 830 sampled non-opening deals across V2, V3 and V4, the common 16,000-check solver found 3 offered all-clears, ruled out 753 and left 74 unresolved. An expanded 96,000-check search on the unresolved trays found just one more, ruled out 68 and left five unresolved. A missing measurement matters, but higher budget alone recovered little here. The sampled group medians were 26–31 occupied cells and three to four empty components. Most boards had a nearly completed line and remaining blocks outside it. The approved library screened out 780 of 827 occupied boards for the direct route, and produced 14 short all-clears when it could choose pieces. On the same sampled boards and seeds, Generous had 13 witnessed all-clear deals versus four with its opportunistic acceptance set to zero. These are descriptive audit samples. They do not prove global impossibility or isolate fragmentation from player policy. [Audit records](audit.jsonl)

The pipeline shifts candidate construction toward missing footprints and prioritizes short clears. It retains the V4 ticket mix and shape pack. That shows gains without needing new shapes or a change to scoring. Shape weighting still matters to diversity, and the pipeline changes multiple search choices at once. The simulations do not isolate each contribution.

## Matched independent verification

All eight dealers used the same 10,000 boards and per-case seeds. The corpus SHA-256 is `ff66e0664ca2d852afc7d52270af667f0f1f1e86dcf778f52ca71faefa6abf5c`. Each returned 10,000 independently solvable hands, with zero invalid or unresolved results. Each correctly returned impossible on 250 additional full boards. The benchmark replays all witnessed objectives. The baseline all-clear count includes published objective witnesses. The new profile count includes incidental all-clears in the witnessed completion sequence.

| Dealer | Verified | Witnessed all-clear | Accepted / found opportunistic | Effective all-clear requests | Solvability fallback | p50 / p95 / p99 / max (ms) |
| --- | ---: | ---: | --- | ---: | ---: | --- |
| [V2](matched/v2.json) | 10,000 | 256 | — | — | 1,268 | 0.071 / 3.928 / 10.623 / 76.257 |
| [V3](matched/v3.json) | 10,000 | 256 | — | — | 1,271 | 0.402 / 5.216 / 18.068 / 35.637 |
| [V4 A](matched/v4a.json) | 10,000 | 509 | — | — | 1,356 | 0.220 / 5.438 / 11.717 / 82.916 |
| [V4 B](matched/v4b.json) | 10,000 | 757 | — | — | 1,348 | 0.360 / 7.562 / 12.001 / 70.595 |
| [V4 C](matched/v4c.json) | 10,000 | 1,001 | — | — | 1,355 | 0.817 / 9.453 / 12.652 / 39.685 |
| [Balanced](matched/balanced.json) | 10,000 | 1,381 | 74.5% (934/1,253) | 27.07% | 1,325 | 0.206 / 3.780 / 7.950 / 74.047 |
| [Generous](matched/generous.json) | 10,000 | 1,589 | 89.5% (1,121/1,253) | 37.41% | 1,327 | 0.200 / 4.410 / 7.715 / 40.715 |
| [Very Generous](matched/veryGenerous.json) | 10,000 | 1,839 | 100.0% (1,253/1,253) | 52.00% | 1,321 | 0.233 / 5.071 / 9.170 / 68.619 |

The opportunistic pass found 1,253 verified hands in the 10,000-board corpus for each profile. It screened 6,593 boards, skipped 1,250 empty boards, found no solution within its scope on 642, and reached its budget on 262. The success rate is 12.53% of all matched deals, 14.32% of occupied boards, or 58.09% of boards that passed the screen. Actual acceptance varies with the seed. Detailed reports separate nominal draws, effective requests, witnessed outcomes, checks, raw and realized orientation shares and fallback. Latencies measure warmed Node dealing time and exclude the independent reference solver and browser rendering.

## Paired simulations

The 300-move cohort uses 20 seeds per dealer, starting board and policy. There are eight policies, including random, casual, greedy, combo, cleanup, straightforward, completion solver and all-clear solver. The straightforward policy detects exact one-move finishes or fills one visible line with two current pieces. It receives no deal diagnostics or future tray. Varied starts use the same prefilled board and first tray for a seed regardless of dealer. Agents use the same 16,000-check opportunity probe and exact first-move confirmation. The unknown column counts budget misses without a confirmed witness. Uncertainty uses 2,000 paired-seed bootstrap draws with all policies for a seed kept together. Rates use accepted moves or offered trays after the opening tray.

| Opening | Dealer | Mid-game moves | Confirmed / achieved per 100 moves | Deals with confirmed clear | Opening confirmed / achieved | Unknown deals | 95% actual-rate delta vs V3 |
| --- | --- | ---: | --- | ---: | --- | ---: | --- |
| empty | V2 | 19,869 | 0.035 / 0.020 | 0.11% | 0 / 0 | 638 | — |
| varied | V2 | 19,039 | 0.032 / 0.026 | 0.09% | 56 / 49 | 604 | — |
| empty | V3 | 20,095 | 0.050 / 0.040 | 0.15% | 16 / 12 | 795 | — |
| varied | V3 | 19,159 | 0.057 / 0.042 | 0.17% | 56 / 49 | 744 | — |
| empty | V4 A | 17,383 | 0.138 / 0.098 | 0.41% | 32 / 21 | 449 | [-0.050, 0.198] |
| varied | V4 A | 18,260 | 0.071 / 0.082 | 0.21% | 56 / 49 | 457 | [-0.042, 0.145] |
| empty | V4 B | 17,441 | 0.206 / 0.132 | 0.61% | 40 / 28 | 445 | [-0.022, 0.229] |
| varied | V4 B | 18,592 | 0.140 / 0.134 | 0.42% | 56 / 49 | 464 | [-0.017, 0.234] |
| empty | V4 C | 16,910 | 0.266 / 0.171 | 0.79% | 64 / 48 | 450 | [0.002, 0.296] |
| varied | V4 C | 18,590 | 0.290 / 0.237 | 0.87% | 56 / 49 | 436 | [0.064, 0.341] |
| empty | Balanced | 18,939 | 0.671 / 0.364 | 2.00% | 32 / 28 | 639 | [0.106, 0.551] |
| varied | Balanced | 19,317 | 0.673 / 0.559 | 2.01% | 56 / 49 | 608 | [0.356, 0.685] |
| empty | Generous | 18,840 | 1.619 / 0.414 | 4.82% | 40 / 33 | 621 | [0.152, 0.614] |
| varied | Generous | 19,824 | 0.979 / 0.726 | 2.92% | 56 / 49 | 654 | [0.534, 0.842] |
| empty | Very Generous | 20,185 | 3.047 / 0.718 | 9.09% | 80 / 67 | 647 | [0.407, 0.963] |
| varied | Very Generous | 19,794 | 1.384 / 1.061 | 4.13% | 56 / 49 | 716 | [0.847, 1.207] |

| Opening | Dealer | Straightforward actual per 100 moves (count) | Straightforward survival median | All-policy single / multi-line moves per 100 | Capped / observed game overs |
| --- | --- | --- | ---: | --- | --- |
| empty | V2 | 0.000 (0) | 56 | 40.3 / 2.7 | 48 / 112 |
| varied | V2 | 0.000 (0) | 32 | 41.9 / 2.7 | 45 / 115 |
| empty | V4 C | 0.294 (2) | 35 | 41.4 / 4.2 | 40 / 120 |
| varied | V4 C | 0.660 (6) | 35 | 43.0 / 4.0 | 41 / 119 |
| empty | Balanced | 0.637 (7) | 41 | 39.5 / 5.2 | 45 / 115 |
| varied | Balanced | 1.048 (13) | 53 | 41.3 / 4.7 | 41 / 119 |
| empty | Generous | 1.287 (11) | 35 | 39.2 / 5.6 | 42 / 118 |
| varied | Generous | 1.372 (15) | 59 | 41.5 / 4.7 | 43 / 117 |
| empty | Very Generous | 1.094 (13) | 38 | 38.6 / 6.1 | 48 / 112 |
| varied | Very Generous | 1.927 (21) | 58 | 42.3 / 4.4 | 45 / 115 |

The most common orientation on empty-start trajectories occupied 7.4%, 8.0% and 8.9% of slots for Balanced, Generous and Very Generous. It was the 2×2 square in all three. V4 C peaked at 7.6%. Single and multiple lines stayed frequent. More opportunities did not convert one for one into clears. On empty starts, Very Generous offered about three confirmed opportunities per 100 moves and produced about 0.72 actual clears. With varied starts it reached 1.06 actual clears per 100 moves. The simple policy improved despite no solution hints.

The policy data records per-policy openings, accepted moves, actual and confirmed clears, unknowns, scores, combo distributions, intervals between line clears and between all-clears, occupied-cell buckets, raw/accepted orientation counts indexed by the pinned IDs, generation latency, fallback and work counters. [Per-policy measurements](policy-data.jsonl)

## Longer runs and remaining limits

The longer cohort uses eight shared seeds with straightforward, solver and all-clear policies, capped at 1,000 moves. The 16 solver/all-clear runs per dealer and opening reached the cap. The eight straightforward runs ended naturally in each cell. The restricted mean is Kaplan–Meier area up to the cap. Median full-session length is unobserved in each combined cohort. Cap counts are right-censored and any search interruptions are treated as censored.

| Opening | Dealer | Confirmed / actual per 100 moves | Capped / game overs | Restricted mean (moves) | Score p90 |
| --- | --- | --- | --- | ---: | ---: |
| empty | V2 | 0.012 / 0.006 | 16 / 8 | 684.8 | 33,800 |
| varied | V2 | 0.006 / 0.006 | 16 / 8 | 682.7 | 35,107 |
| empty | V3 | 0.012 / 0.006 | 16 / 8 | 686.0 | 31,557 |
| varied | V3 | 0.018 / 0.012 | 16 / 8 | 681.7 | 32,459 |
| empty | V4 A | 0.006 / 0.000 | 16 / 8 | 678.5 | 151,383 |
| varied | V4 A | 0.000 / 0.000 | 16 / 8 | 680.0 | 63,931 |
| empty | V4 B | 0.012 / 0.006 | 16 / 8 | 676.2 | 71,539 |
| varied | V4 B | 0.000 / 0.000 | 16 / 8 | 679.0 | 72,051 |
| empty | V4 C | 0.012 / 0.006 | 16 / 8 | 680.0 | 58,034 |
| varied | V4 C | 0.037 / 0.025 | 16 / 8 | 678.8 | 74,944 |
| empty | Balanced | 0.055 / 0.055 | 16 / 8 | 684.6 | 60,743 |
| varied | Balanced | 0.121 / 0.103 | 16 / 8 | 692.0 | 62,789 |
| empty | Generous | 0.074 / 0.074 | 16 / 8 | 680.1 | 65,786 |
| varied | Generous | 0.176 / 0.146 | 16 / 8 | 689.0 | 60,160 |
| empty | Very Generous | 0.257 / 0.184 | 16 / 8 | 683.8 | 66,275 |
| varied | Very Generous | 0.323 / 0.268 | 16 / 8 | 687.7 | 52,068 |

The long samples do not measure how long skilled humans will play. All-clear rates remain sensitive to opening and policy. A direct pass can miss solutions that need a wider multi-line plan, and budget misses leave unknown trays. The 2×2 concentration, upper-score tails and how repetitive the most generous settings feel need human review. Chromium verified HTTPS emulation, stored tray recovery, worker parity, JSON export and offline recovery. Physical iOS and Android runs remain outstanding.

## Reproduce

```sh
mkdir -p /tmp/generosity/{matched,sim,long}
for dealer in v2 v3 v4a v4b v4c balanced generous veryGenerous; do
  node scripts/benchmark-hands.js matched "$dealer" 10000 > "/tmp/generosity/matched/$dealer.json"
  for opening in empty varied; do
    ALANBLOX_AUDIT_EVERY=73 node scripts/simulate-balance.js "$dealer" "$opening" 20 300 > "/tmp/generosity/sim/$dealer-$opening.json"
    ALANBLOX_POLICIES=straightforward,solver,allClear node scripts/simulate-balance.js "$dealer" "$opening" 8 1000 > "/tmp/generosity/long/$dealer-$opening.json"
  done
done
node scripts/summarize-balance.js /tmp/generosity/sim
node scripts/summarize-balance.js /tmp/generosity/long
node scripts/audit-all-clear.js /tmp/generosity/sim/{v2,v3,v4a,v4b,v4c}-{empty,varied}.json
```

[Generation rules and phone playtest guide](GENERATION.md)
