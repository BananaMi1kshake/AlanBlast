# Phase 8.3 checkpoints

Base `65cbea9` (0.8.0-rc.3). Experiments are isolated from normal Classic saves, deals, and scoring.

- [x] Research and baseline. `npm run verify:release` passed 221 tests, replayed 48 Adventure witnesses, and independently validated 10,000 V2 hands with zero invalid deals or timeouts. Algorithm p95 was 3.794 ms in cloud Node.
- [x] Starting board construction and independent validation. 10,000 seeded openings and their recorded continuations passed independent replay.
- [x] Scoring experiments and identical-transcript comparison. Lab witness replay shows five model breakdowns; production scoring is untouched.
- [x] Constructive V3 and balance simulations. 10,000 V3 hands independently verified; four 72-session cells and two score-aware samples recorded.
- [x] Mobile performance laboratory and renderer comparison. Controlled board paint A/B measured in Chromium; actual Safari and device capture remain open.
- [x] Haptics diagnostics and future native interface documentation. Standard requests and direct native switch taps are isolated; no production workaround.
- [x] Final regression and release documentation. 230 tests passed; Chromium input and local HTTPS diagnostics passed; shell 15 → 16 preserved saves and opened offline.
