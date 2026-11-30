# V4 benchmark results

The short simulations found more all-clear opportunities and more achieved clears with V4 B and C. Longer strong-policy runs were still capped, and their all-clear estimates were too sparse to establish a durable gain. The shape and score concentrations also need playtest review. V4 remains experimental.

## Matched board verification

All five dealers received the same 10,000 boards and independent per-case seeds. The eight equally sized categories were empty, sparse, scattered, clumped, dense, narrow wells, checker/conflict and row–column intersections. The corpus SHA-256 is `ff66e0664ca2d852afc7d52270af667f0f1f1e86dcf778f52ca71faefa6abf5c`. Each dealer returned 10,000 independently solvable hands, zero invalid or unresolved deals, and 250 correct full-board impossibility controls. Separate malformed input tests passed for V4. Every objective counted as delivered was independently replayed, including simultaneous lines and all-clear prefixes. Standard hands were independently searched for completion.

| Dealer | Verified trays | Raw proposals | Solvability fallbacks | Objective misses | All-singleton V4 fallback | p50 / p95 / p99 / max (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [V2](matched/v2.json) | 10,000 | 42,088 | 1,268 | 2,039 | 0 | 0.068 / 3.803 / 10.619 / 58.482 |
| [V3](matched/v3.json) | 10,000 | 40,960 | 1,271 | 2,879 | 0 | 0.399 / 5.234 / 17.483 / 68.869 |
| [V4 A](matched/v4a.json) | 10,000 | 44,991 | 1,356 | 3,240 | 625 | 0.215 / 5.508 / 11.586 / 63.564 |
| [V4 B](matched/v4b.json) | 10,000 | 50,757 | 1,348 | 4,075 | 625 | 0.360 / 7.979 / 12.887 / 39.674 |
| [V4 C](matched/v4c.json) | 10,000 | 55,409 | 1,355 | 4,717 | 625 | 0.834 / 9.521 / 13.094 / 68.424 |

The JSON reports include family and orientation distributions, separated budget misses, validated objectives and stage-specific check totals. The V4 A/B/C all-clear objectives delivered 509/757/1,001 times and hit a budget without delivering 1,238/1,887/2,571 times. V4 confirmed two distinct playable first anchors for 9,441/9,445/9,418 trays and had an incomplete choice probe for 415/426/448. Each V4 profile used its all-singleton fallback 625 times on the pure checkerboard controls. Those boards permit only singletons before any line can clear. The V4 fallback counters are explicit; V2 and V3 carry a combined solvability fallback counter. Latencies are Node measurements of dealing alone, with host scheduling and no mobile device claims.

## Paired runs with six policies

Each row combines 48 seeds across random, greedy, combo, cleanup, solver and all-clear policies. The primary metric divides confirmed opportunities by accepted moves after the opening tray. Actual clears exclude the opening tray too. Unknowns are separate tray-level budget misses of the common measurement solver. The 95% interval is the paired-seed bootstrap interval for the opportunity-rate difference against V2, in percentage points per 100 moves. Strong columns combine solver and all-clear policies.

| Opening | Dealer | Non-opening moves | Opportunities | Opportunities / 100 | Actual clears / rate | Unknowns | 95% delta vs V2 | Strong opportunities / actual per 100 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| empty | V2 | 42,960 | 12 | 0.028 | 9 / 0.021 | 1,324 | — | 0.018 / 0.014 |
| empty | V3 | 43,226 | 14 | 0.032 | 12 / 0.028 | 1,648 | [-0.005, 0.015] | 0.018 / 0.014 |
| empty | V4 A | 39,622 | 34 | 0.086 | 25 / 0.063 | 910 | [-0.010, 0.134] | 0.042 / 0.028 |
| empty | V4 B | 39,142 | 45 | 0.115 | 33 / 0.084 | 889 | [0.019, 0.164] | 0.060 / 0.039 |
| empty | V4 C | 38,678 | 75 | 0.194 | 49 / 0.127 | 885 | [0.074, 0.262] | 0.098 / 0.063 |
| varied | V2 | 41,855 | 11 | 0.026 | 9 / 0.022 | 1,234 | — | 0.011 / 0.011 |
| varied | V3 | 42,829 | 16 | 0.037 | 8 / 0.019 | 1,639 | [-0.002, 0.036] | 0.018 / 0.011 |
| varied | V4 A | 39,639 | 25 | 0.063 | 21 / 0.053 | 940 | [-0.012, 0.092] | 0.028 / 0.021 |
| varied | V4 B | 39,700 | 65 | 0.164 | 53 / 0.134 | 929 | [0.067, 0.216] | 0.077 / 0.060 |
| varied | V4 C | 40,283 | 85 | 0.211 | 65 / 0.161 | 869 | [0.109, 0.272] | 0.102 / 0.070 |

In strong policies, the 95% opportunity deltas against V3 were 0.004 to 0.084 for B and 0.028 to 0.133 for C with empty starts. With varied starts they were 0.018 to 0.105 and 0.035 to 0.133. All baseline absolute rates were small. V4 A’s short-run interval included zero in both openings. The observed rates are lower bounds. There were more search unknowns than confirmed opportunities, and some played clears were unavailable to the bounded opportunity probe.

The random median was 8–14 moves across profiles and openings. Every solver and all-clear policy run reached 300 moves. Counts of capped sessions across all six policies were 114/113/99/100/101 for V2, V3, A, B and C on empty starts and 105/110/101/100/97 on varied starts. That shows a gap between weak and strong policies within the cap. Survival beyond the cap is unmeasured. When V4 C runs achieved repeated clears, the median interval was three moves in both openings with 32 and 38 observed intervals, respectively.

The all-clear policy saw all 38 orientations in every profile. Under V4, singletons occupied about 1.9–2.0% of its slots and no all-singleton fallback occurred in those trajectories. The most frequent V4 orientation occupied 6.8–7.7% of slots, compared with 3.1–3.3% under V2/V3. Equal family ticket weights with small orientation sets contribute to this concentration. The full family and orientation counts are available in the matched reports and the per-policy simulation JSON.

## Sensitivity and remaining limitations

Each long cohort used the first 12 shared seeds for solver and all-clear policies, for 24 runs and 23,928 non-opening moves per dealer per opening. Every run still hit the 1,000-move cap. Each table entry in the two count columns is confirmed opportunities / actual clears. Score uses the approved rules.

| Dealer | Empty counts | Varied counts | Empty score p50 / p90 | Varied score p50 / p90 |
| --- | --- | --- | --- | --- |
| V2 | 2 / 1 | 1 / 1 | 31,498 / 34,742 | 31,761 / 36,259 |
| V3 | 2 / 1 | 3 / 2 | 28,904 / 32,177 | 28,162 / 32,859 |
| V4 A | 3 / 2 | 0 / 0 | 49,884 / 151,383 | 51,700 / 66,637 |
| V4 B | 4 / 3 | 0 / 0 | 52,247 / 97,641 | 48,864 / 398,481 |
| V4 C | 4 / 3 | 6 / 3 | 51,708 / 64,445 | 54,053 / 74,944 |

The end-to-end survival advantage is still censored. The long cohorts have few clear events, and the paired intervals for C cross zero in both openings. The upper score tail grew materially even though the formula stayed fixed. More line opportunities can extend the existing uncapped combo. Long-cohort p90 scores reached 151,383 for A with empty openings and 398,481 for B with varied openings. That distribution deserves separate scoring review.

The score-aware sensitivity run used the combo policy on the first 12 seeds per opening and dealer. Its move selection used seven points per simultaneous line pair, while the game state and verification kept production scoring. Entries show confirmed opportunity rate / achieved clear rate / median moves.

| Dealer | Empty | Varied |
| --- | --- | --- |
| V2 | 0.039 / 0.039 / 206 | 0.039 / 0.039 / 191 |
| V3 | 0.073 / 0.073 / 300 | 0.100 / 0.100 / 149 |
| V4 A | 0.227 / 0.227 / 104 | 0.000 / 0.055 / 134 |
| V4 B | 0.118 / 0.176 / 125 | 0.000 / 0.054 / 164 |
| V4 C | 0.272 / 0.182 / 71 | 0.237 / 0.356 / 140 |

These synthetic boards and scripted policies cannot establish choice quality, satisfaction or difficulty for human players. Comparison holds the pack fixed at 38 orientations and evaluates A/B/C as complete configurations, so the gain cannot be attributed separately to the objective mix, weighted tickets or geometric ranking. The two-tray tool is bounded and prospective. Live V4 adoption requires human playtesting and a review of orientation concentration, score inflation and physical-device worker latency. Chromium was checked with mobile emulation. Safari, WebKit and physical devices were unavailable here.

The current exact replay rejects a score outside the safe integer range. Guest Classic retains the existing arithmetic, including its extreme synthetic precision limit. Older Classic saves and backups load on the new build. Earlier builds may reject a new backup that includes the optional deterministic deal field.

[Algorithms and reproduction commands](V4.md)
