# AlanBlox Phase 9 roadmap

## Status

| State | Scope |
| --- | --- |
| Implemented | Version 0.8.0-rc.4 provides guest offline Classic with V2, Adventure (48 levels), Daily (11 puzzles), tutorial, 24 materials, original art and sound, save recovery and a fixed gameplay viewport. |
| Experimental | Varied starts, scoring variants, V3 and its two-hand witness, the hybrid Canvas board and the device performance/haptics labs. |
| Planned | Versioned shape packs and deterministic engine, V4 trial, measured rendering polish, material expansion, then optional competitive services. |
| Awaiting manual verification | Safari and installed iOS PWA profiling, hardware haptics, player trials, owner-authorized Firebase configuration, privacy/operations and billing review, and native authentication. |

This branch completes Phase 9.0. Use independently reviewable branches for the stages below. Keep lab-only rules behind an explicit development route and separate from local records. Promote shape, deal, renderer and scoring changes separately after evidence and review. Guest play, offline modes, installed app identity, responsive controls, local history and accessibility are acceptance gates for every implementation stage. Difficulty inputs remain limited to board geometry, bag/RNG and published rules. [Audit and benchmark baseline](PHASE_9_BASELINE.md) · [Gameplay V4](GAMEPLAY_V4_DESIGN.md) · [Competitive protocol](COMPETITIVE_ARCHITECTURE.md)

## Phase 9.1 — Versioned shape catalog and development viewer

### Implementation

Use branch `alanblox-phase-9-1`. Start here next. Extract validated, frozen shapes from `js/pieces.js` into proposed `js/shapes/catalog.js` and `js/shapes/packs.js`. Keep the existing import facade. Add a stable manifest/fingerprint for IDs 0–37, a D4 normalization/deduplication helper, family and orientation metadata, and original experimental pack definitions. Add `tools/shape-catalog.{html,js,css}` or a panel in the existing gameplay lab and wire observed proposal and accepted counts from the benchmark worker. Show ID, family, cell coordinates, width/height, distinct rotations/reflections, configured weight and observed orientation/family frequency. Use current visual primitives. Keep new families and weighting opt-in for the lab.

### Acceptance

Golden legacy footprints and IDs, exact normalized shape masks, one entry per distinct transform, immutability at all nesting levels, and clear version semantics for composition changes. Demonstrate independent family and orientation weights without biasing a family by transform count. Candidate families are chosen for board utility. The source record supports only the limited shapes identified in the audit.

### Tests and dependencies

Add `tests/shapes.test.js` and a saved catalog manifest fixture. Test all IDs and transforms, connectivity, holes allowed only with connected cells, malformed or disconnected geometry, duplicate orientations, deterministic weights, and invalid profile values. Check near-edge placement and Canvas/DOM preview consistency for the test pack, old saves and backups, and the 48 Adventure and 11 Daily witnesses using their pinned library. Needs only 9.0 and the existing Node/browser tooling.

## Phase 9.2 — Deterministic engine, then V4 experiment

### Implementation

Use branches `alanblox-phase-9-2-engine` and `alanblox-phase-9-2-v4`. First use golden vectors to extract pure state, scoring and placement from `js/game.js`, `js/geometry.js` and `js/scoring.js` into `js/engine/` and pin rules in `js/rules/registry.js`. Introduce an explicit deterministic PRNG and serialize pending deal state through `js/hand-request.js`, `js/hand-worker.js`, `js/classic.js`, `js/storage.js` and `js/backup.js`. Keep the facade for legacy casual saves. In the second review add `js/dealers/v4.js`, bounded geometry planning, and the V4 strategy and scoring panel within `tools/gameplay-lab.{html,js,css}` and `tools/lab-worker.js`. Extend `scripts/benchmark-hands.js`, `scripts/simulate-balance.js` and the independent solver.

### Acceptance

Pin the rules, shapes, scoring, PRNG, dealer and work limits for each experimental run. Browser and Node replay agree from a seed. Retrying an interrupted worker restores the exact pending result. Every delivered hand has a completion, objective misses are visible in lab diagnostics, and termination requires proof. Compare V2, V3, and A/B/C on matched fixtures and all six policies. Seek a 2–3× increase in confirmed non-opening all-clear opportunities per 100 accepted moves with actual improvements among skilled policies and a preserved weak/strong separation. Publish absolute rates, uncertainty, fallback/unknown and censoring. Require human playtest review before production adoption. Keep the approved scoring formula for the initial comparison.

### Tests and dependencies

Phase 9.1 manifest and existing independent array and Adventure validators. Add `tests/engine-vectors.test.js`, `tests/dealer-v4.test.js`, `tests/replay.test.js`, and migration/worker interruption fixtures. Independently verify at least 10,000 dealt hands per serious candidate, compare serialized hand and state hashes across supported engines, freeze revealed hands on retry/resume, and review score arithmetic on synthetic long/combo-heavy inputs. Mark objective budget misses separately from genuinely exhausted games. Report p50/p95/p99 time and per-stage work counts. [Detailed V4 design](GAMEPLAY_V4_DESIGN.md)

## Phase 9.3 — Mobile responsiveness

### Implementation

Use branch `alanblox-phase-9-3`. Profile the shipped DOM using `js/input.js`, `js/drag-geometry.js`, `js/preview-state.js`, `js/view.js`, `js/effects.js`, `js/save-buffer.js`, `js/hand-request.js`, `sw.js` and `tools/performance-lab.{html,js,css}`. Fix the fixture initialization ordering in the dev lab. Extend instrumentation for input handler duration, next-frame estimate, commit save time, geometry reads, worker startup/steady latency, long tasks where exposed, memory and background/foreground reloads. Compare full and reduced effects on the same fixtures. Separately try a Canvas particle overlay only if physical traces implicate those effects.

### Acceptance

Production keeps the existing DOM unless a measured alternative preserves exact placement, accessibility, material fidelity and offline recovery with a repeatable improvement. Aim for at least 95% of drag frames within 20 ms at 60 Hz on representative devices, with a refresh-adjusted target on faster displays. Document commits and long frames separately and prevent new effects from regressing drag. Compare at least five paired repetitions per variant and device, cold/warm, Safari and Home Screen. Keep input available during every effect and preserve the pinned worker result through interruption. Browser estimates and compositor presentation are separate measures.

### Tests and dependencies

Physical iPhone and Android access, Safari/Web Inspector, current viewport/keyboard/touch tests, and matching full/reduced/effect-board fixtures. Use narrow portrait, notched portrait, landscape and desktop plus the checklist below. Profile DOM before any renderer redesign. This work can run independently from shape expansion with a fixed legacy fixture set.

## Phase 9.4 — Materials and identity

### Implementation

Use branch `alanblox-phase-9-4`. Audit the 24 live definitions and gallery before making additions. Consolidate lookup metadata spread across `js/themes.js`, `js/material-library.js`, `js/material-rotation.js` and `js/profile.js` into a proposed `js/materials/registry.js` while retaining compatibility exports and IDs. Keep asset paint in `materials.css`, precaches in `sw.js`, provenance in `assets/materials/README.md` and asset/synthesis rules in `audio/README.md`. Extend `tools/release-preview.js` and the existing gameplay lab with tiles, shaped hands, populated boards, clear effects and theme transitions.

### Acceptance

Audit individual readability, distinct material relief, stable drag silhouette and contrast before expanding to 36–48 total. Add staged original candidates such as porcelain, painted wood, rubber, retro pixels or lava stone for review. Handcrafted texture, depth, particle and optional sound choices should be distinguishable without hue alone. Preserve declared originals, unlocks, all-clear transitions, timing preferences and independent cosmetic RNG. Use static compressed assets and set a per-material/offline-shell byte budget after inspecting measured assets.

### Tests and dependencies

Baseline performance measurements, reviewed assets and licensing/provenance. Extend material/rotation/profile/route tests for every registered material, default and unknown texture fallbacks, preserved backups, installed shell upgrades, reduced motion, and all-clear before the tray is spent. Capture fixture boards side by side, record per-material load/paint timing, and recheck color and motion on mobile.

## Phase 9.5 — Game feel

### Implementation

Use branch `alanblox-phase-9-5`. Extend `js/feedback.js` as the event routing layer. Refactor adapters in `js/effects.js`, `js/motion.js`, `js/audio.js`, `js/sound-bank.js`, `js/haptics.js` and `js/view.js` against accepted engine events with canonical clear/score/combo data. Define pickup, valid preview, invalid return, ordinary placement, one line, multi-line, combo continuation/milestone, all-clear, personal best, game-over and theme transitions. A coordinated event can reach several adapters without repeating score mutations. Preview changes should remain silent/light and start no expensive per-move recomputation.

### Acceptance

Crisp pickup and placement, a clear hierarchy from quiet steps to special clears, material-specific cues, and stronger multi-line/all-clear/record presentation with immediate committed score. Optional waves or shake remain preferences or experiment-only and never alter pointer geometry. Cancel or replace small effects when needed. Keep scheduler and particle budgets explicit and bounded. Respect reduced motion and audio/haptic settings separately. No feedback adapter can delay a legal move, save, worker or replay.

### Tests and dependencies

Phase 9.3 measurements and the chosen material interface. Use `tests/feedback.test.js`, `tests/audio.test.js`, `tests/motion.test.js` and the browser script for priority, coalescing, reduced motion, target stability mid-effect, and consecutive rapid placements. Compare full, reduced and disabled effects under matching fixtures and verify audio lifecycle after interruptions.

## Phase 9.6 — iOS haptics and native proposal

### Implementation

Use branch `alanblox-phase-9-6`. Build on the semantic adapter in `js/haptics.js` and `js/feedback.js`. Make supported web capability explicit, route personal-best and combo-milestone names, and extend the opt-in `tools/haptics-lab.{html,js}` observations. Extend `NATIVE_IOS.md` for a separate potential Capacitor target, native Google auth/App Check, compatible macOS, Xcode, Node and plugin versions, signing/provisioning, TestFlight, offline update policy, credential handling and maintenance.

### Acceptance

Android vibration retains preference and priority behavior. Safari and Home Screen show the supported fallback when native vibration is absent and still feel coordinated through audio and visuals. Record what was physically felt and the OS/browser/device version. No undocumented programmatic controls in production. A native proof of concept, if later approved, uses its own bundle and delivery lifecycle and keeps guest/offline play available.

### Tests and dependencies

Physical iOS/Android and Apple credentials/macOS for any native proposal validation, with relevant owner approval. Unit-test unsupported APIs, short pulses, interrupted sessions, cue priority, preference off, and bridge failure. Review the real-device matrix separately. [Current haptics audit](NATIVE_IOS.md) · [Native auth integration design](COMPETITIVE_ARCHITECTURE.md#optional-native-client)

## Phase 9.7 — Optional competitive play

### Implementation

Use branches `alanblox-phase-9-7-backend` and `alanblox-phase-9-7-web`. Implement and review the emulator-only backend and Firestore Rules before exposing the lazy competitive route. Use proposed `functions/src/ranked/`, `functions/src/accounts.js`, `tests/firebase/`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `competitive.html` and `js/competitive/`. Reuse the versioned engine or pin a reviewed deterministic V2-based pack if V4 has insufficient evidence.

### Acceptance

Auth is required for competitive routes only, Google sign-in is explicit, and guest startup/offline work with Firebase unavailable. Verified scores come from a server-issued, versioned seed and terminal deterministic replay. Show global all-time and weekly, Daily, own best and authenticated current rank with bounded reads and cursor pagination. Provide sign-out and verified data deletion. Keep personal information out of shared entries. Preserve older comparable seasons and all guest records. Owner must approve the verified config, privacy terms and billing before enabling production cloud features.

### Tests and dependencies

Shared engine, pinned content and cross-runtime vectors from 9.2, owner Web app config and permissions, Node/Java versions supported by the pinned emulator, selected regions, real Google OAuth and Safari/Home Screen staging checks, and an operating/privacy review. Test auth, rules, malformed moves, cross-UID access, duplicate/conflicting submissions, quotas, account deletion, stale rules, cached rank and service outages. [Competitive architecture, Console setup and emulator tests](COMPETITIVE_ARCHITECTURE.md)

## Manual playtest and release gates

1. Start as a guest, then restore previous Classic/Adventure/Daily progress, achievements, appearance and settings. Import/export a legacy backup. Confirm any experimental run leaves guest saves and history intact.
2. Test iPhone Safari and Home Screen, Android and available desktop browsers. Rotate and background mid-gesture and mid-deal. At narrow portrait and horizontal orientations, check corner drops, pointer cancellation, keyboard focus, stationary UI and Settings alone scrolling.
3. Replay simultaneous line and all-clear fixtures in original and textured materials. Place a piece during the previous animation, then test reduced motion, sound off and vibration off. Record device-trace frame pacing, next-frame estimate, worker round trip and save/restore results.
4. Compare V2/V3/V4 using randomized blind labels, matched seeds and disclosed limits. Record outcomes for novice and skilled players, available versus achieved clears, combo streaks, frustrating traps and perceived agency. Use fixed scoring until the rules proposal is separately approved.
5. Install a preview, upgrade from the last approved shell while an old window is open, close it, and verify offline navigation, refills, content and saves. Check project site URLs relative to the publishing directory.
6. In an approved staging project, exercise Google auth and expiry, start/resume/submit, replay rejection, UTC boundaries, paginated board and rank, sign-out/deletion and offline guest mode during an outage. Record OS/browser and emulator versus physical results explicitly. Billing, native signing and production rollout remain owner decisions.
