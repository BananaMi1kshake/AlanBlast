# Generous and balanced generation

Phase 9.2.1 starts from `fdeaf28` and includes the deterministic engine from `3f0186b`. The experiment adds three profiles while keeping Classic on its approved V2 dealer and scoring. It uses the same 38 production footprints, the same placement and scoring engine, and the existing V2, V3 and V4 comparison dealers. Adventure and Daily still use their authored content.

| Profile | Regular | Line clear | All-clear | Accept a found opportunistic clear |
| --- | ---: | ---: | ---: | ---: |
| Balanced | 40% | 40% | 20% | 75% |
| Generous | 35% | 35% | 30% | 90% |
| Very Generous | 25% | 30% | 45% | 100% |

## Deal pipeline

1. On an occupied board, screen the current footprint against unions of up to four rows and columns. The direct search tiles their missing cells with legal approved shapes. It checks one-move solutions first, then two and three moves. It replays real line unions after each placement, including simultaneous row and column clears. A completion may occur on the first or second placement. The remaining slots receive a verified legal suffix.
2. A separate PCG32 stream accepts a verified opportunity at the profile probability. With no override, draw the ordinary objective using its own stream. Empty boards have no existing blocks for the opportunistic pass. They can receive an all-clear tray from ordinary generation.
3. The ordinary line objective seeks a direct clear. One third of line requests explicitly seek simultaneous lines. If a short construction fails, use the existing V4 line planner and its solvable reserve. An ordinary all-clear draw can reuse a rejected direct solution, try bounded V4 line covering on plausible boards, or use cleanup as a supporting strategy. Regular trays and solvability fallbacks reuse V4’s weighted ticket bag and completion rules. Rejected proposals do not consume tickets. The selected three slots remain fixed until played.
4. The independent array-based game transition replays every accepted witness and rejects a mismatched tray. The matched benchmark additionally verifies every hand with the separate reference solver and replays the claimed objective witnesses.

The direct search tests 1,600 footprint steps, immediate line detection 1,200, the broader all-clear search 6,200, and each suffix search 1,100. The inherited fallback has the original V4 limits. The screening pass has a fixed table of 2,516 combinations before equal unions are encountered. A failed screen says that the direct single-union route does not apply. Earlier clears can still open a legal path. Budget exhaustion is recorded separately from proof of game over. Weighted cleanup can leave a productive board for subsequent deals, and the localhost V4 debugger still supports two-tray witnesses.

The effective all-clear request share is `override rate + (1 − override rate) × ordinary all-clear weight` in expectation. The override rate itself is the successful opportunity rate times acceptance. The number of actual clears also depends on the board, feasibility of ordinary requests and the player’s placements. A line request or a regular tray can also contain a clear. Effective request, witnessed outcome and actual clear are separate metrics.

A run pins `generosity-v1/<regular>-<line>-<allClear>-<acceptance>`, the approved shape fingerprint and scoring rules, the seed and ordered moves. The opportunistic acceptance and simultaneous-line mix use domain 4 and 5 of the existing PCG32 stream derivation. Objective, bag and output order retain their established domains. The dealer consumes board, bag, seed, index and configuration. No player or session performance data feeds it. The Node/browser replay fixture uses the deterministic engine. A future validator can recompute from the exported inputs.

## Phone playtesting

Use the branch’s separate HTTPS preview and open `tools/gameplay-lab.html` under its project path. The same-origin HTTPS playtest frame stays in the lab namespace. For a local checkout, run `python -m http.server 3000` and open `http://localhost:3000/tools/gameplay-lab.html?playtest=1`. The localhost lab also preserves the earlier Scenario debugger.

1. Start with **Generous** and **Very Generous**. Use **Balanced** as the lower-generosity comparison and V4 C as the previous experimental baseline. Use a fixed 16-digit hexadecimal seed for paired runs or select **Random** for a new seed. To try other mixes, select **Custom** and enter the three percentages totaling 100 plus an acceptance percentage.
2. Play in Safari on iPhone and Chrome on Android. Test whether immediate and two-piece clears are recognizable, whether the trays have enough variety, and whether sessions still end naturally after mistakes. Try portrait and landscape, and reload once after an all-clear with pieces remaining. The tab should retain the exact remaining pieces. Normal play hides the diagnostics and the worker does not send solution placements to the frame.
3. Download the JSON report after each run. It includes the rules, seed, profile, moves, observed deals and clearing counts. Experimental state is in tab-local session storage, separate from progress and backups. Closing the tab can discard it. Use the downloaded report for a durable record.

The branch can be served by a private HTTPS preview or separately published static site with project-relative links. Keep the production Pages target on its current source while playtesting. Hosted previews need a configured HTTP portal or a separate static deployment. Chromium HTTPS emulation covered iPhone and Android viewports. Native Safari, mobile Chrome and physical sessions need owner testing.

[Measurements, audit and reproduction commands](RESULTS.md)
