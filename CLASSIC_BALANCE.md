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
