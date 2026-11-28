# Classic balance research

## Reference evidence

The developer’s Phase 8.3 reference describes a Classic opening with zero score, 26 occupied cells and three visible pieces on iPhone. Confidence is high for that individual supplied board transcription. The app version and run history are unknown. A single opening establishes the existence of prefilled starts. Start frequencies, conditioning on past sessions, dealt shape probabilities, and any internal algorithm remain unknown.

| Question | Reference platform and version | Confidence and evidence |
| --- | --- | --- |
| Empty versus occupied opening frequency | iOS, version unrecorded | One occupied opening supplied. Population frequency unknown. |
| Placement, one line, simultaneous lines, combo growth and expiration, all-clear points | Official mobile, version unverified | Unverified. Requires before/after scores with the exact board, placed cells, complete row/column counts and prior combo. |
| Piece and shape distribution, repeated combo opportunities | Official mobile, version unverified | Unverified. Requires multiple recorded sessions and external counting. |
| Material transformation trigger and cadence | Official mobile, version unverified | Unverified. Record material and remaining hand before and after clears across versions. |

The official product and store endpoints and Apple lookup were inaccessible from this environment. Browser clones and community formulas cannot establish official app behavior, so this phase has no reference-derived scoring candidate. [Product site](https://blockblast.com/) · [Hungry Studio](https://hungrystudio.com/) · [iOS listing](https://apps.apple.com/us/app/block-blast/id1617391485) · [Android listing](https://play.google.com/store/apps/details?id=com.block.juggle)

## AlanBlox baseline

The approved release starts Classic on an empty board; V2 verifies a completion for each new hand. The scoring source matches the documented formula. Each accepted move earns placed cells plus `(10n + 5n(n−1)/2) × c`, where `n` counts rows and columns together and `c` is the combo after the move. Each clear refreshes a three-placement window. The third non-clear expires it. Full-board clears add 100 after multiplication. Invalid and canceled moves never call the scorer. Animation displays committed totals, and the canonical score feeds storage, bests, stats and achievements. Save validation requires safe integers, so a mathematically unbounded long run beyond JavaScript's safe integer range can lose score precision and fail validation. This is a theoretical edge case for production; experiment totals saturate at the safe integer limit.

The Phase 8.2 baseline passed 221 tests and 48 Adventure witness replays. V2 passed 10,000 independent generated deals and 250 full-board impossibility cases. The local algorithm timing was 0.605 ms mean, 3.794 ms p95, and 33.604 ms maximum. Physical iPhone feedback identifies perceived sluggishness, with no browser trace supplied. The Chromium 4× drag trace at 390×844 had 16.7 ms p95 and two bounding-rectangle reads. [Scoring audit](CLASSIC_PARITY.md) · [V2 methods and results](GENERATION_V2.md) · [Phase 8.2 verification](docs/phase-8-2/VERIFICATION.md)

## Constructed opening study

Lab openings partition the seed stream into 20% empty, 30% light, 30% medium and 20% dense. Nine original gap-lane templates are transposed and reflected. Independent lane gaps admit differently oriented bars, with consecutive aligned gaps permitting simultaneous clears. The generator shuffles their tray ordering and fills remaining slots from a seeded shape pool. It replays each recorded tray before revealing the first hand. A failure falls back to the verified empty opening. The construction uses a separate seed source from cosmetic rotation. Prefilled cells are part of the initial state, so score, combo and combo window start at zero. The isolated lab omits progress and achievements entirely.

`node scripts/validate-openings.js` independently checked 10,000 boards with seed `0x83d009`. Counts were 1,977 empty, 3,036 light, 3,023 medium and 1,964 dense, with 73 occupancy patterns, zero invalid or fallback results, and 0.017 / 0.043 / 0.935 ms generation median / p95 / max. Every occupied opening had a witnessed line on the first move. 1,174 openings had a simultaneous multi-line on their recorded first-tray path. 3,768 had a witnessed first-tray all-clear, and 4,255 more could reach one with the explicit second tray. The lab can replay the measured continuation. Normal post-opening deals remain separate and free play may miss every recorded opportunity. Opening bars dominate the shape distribution and 2,219 of the 30,000 revealed pieces were single cells. Both are reasons to keep these templates experimental.

The supplied 26-cell transcription maps to stable shape IDs 15, 17 and 18. Independent search found a complete sequence, a line-clear sequence and an all-clear sequence. The exact fixture is available as a lab preset.

## Scoring experiments

The gameplay lab applies all candidates to the same witnessed moves. Each report separates placement, base lines, incremental combo, and all-clear points, with score per move and per line. Seven per line pair is a modest concurrency experiment. Quadratic base rewards amplify simultaneous clears more sharply. Bonus candidates of 100, 300 and 500 are design probes.

For the supplied fixture, place ID 17 at (4,3), ID 18 at (0,5), then ID 15 at (0,2), with zero-based anchors. The first two moves clear nothing. The last clears six lines simultaneously and empties the board at combo one. Independent search verified the all-clear. Placement adds 13 in each model and the combo increment over base is zero.

| Candidate | Base line points | All-clear bonus | Score after each move | Per accepted move | Per cleared line |
| --- | ---: | ---: | --- | ---: | ---: |
| Current | 135 | 100 | 4, 8, 248 | 82.67 | 41.33 |
| Quadratic + 100 | 360 | 100 | 4, 8, 473 | 157.67 | 78.83 |
| Quadratic + 300 | 360 | 300 | 4, 8, 673 | 224.33 | 112.17 |
| Quadratic + 500 | 360 | 500 | 4, 8, 873 | 291.00 | 145.50 |
| Seven per pair | 165 | 100 | 4, 8, 278 | 92.67 | 46.33 |

Keep current rules until human play and verified reference transcripts support calibration. Seven per pair is the smallest candidate for further concurrency testing. Production saves retain their original score interpretation. A future accepted rule change should store its version per Classic run and per record, let legacy runs finish under their saved version, and maintain legacy achievements and statistics.
