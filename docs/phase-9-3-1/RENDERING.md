# Phase 9.3.1 · Gameplay renderer and touch

The baseline is **0.8.0-rc.7** at `101738d7163b993e566381d45771eb24883fc88a`. The previous diagnostics did not produce a usable physical-iPhone capture. This release uses the earlier audit, paired browser workloads, and the existing support for switching renderers. Physical iPhone responsiveness remains unverified. [Phase 9.3.0 diagnosis](../phase-9-3-0/DIAGNOSIS.md)

## Rendering and input architecture

All gameplay modes use the dedicated Canvas 2D surface by default. It paints the grid, tile sprites, gems, tray, held pieces, valid and invalid previews, nearby outlines, clear remnants, bounded particles, combo and all-clear banners, score labels, and board-local theme transitions. Menus, Settings, scores, the accessible focus grid, status messages and tray controls stay in HTML. Canvas owns the visible board and tray. Their HTML hit targets and focus indicators stay available. The engine is still the sole authority for which moves succeed. No seed, shape, scoring, dealer, persistence or progression rules changed.

The board and tray are cached. A new board, new pieces, a material change, or geometry invalidation updates those layers. Preview painting clears the previous marked rectangle and updates in the pointer frame. The ghost is one reusable small Canvas. It receives one position update per browser frame and reuses its painted sprite throughout pickup and drag. A separate effects surface redraws only while effects run. Cached text labels, a pool of up to 24 particles and at most three concurrent move effects bound the animation work. The renderer suspends paints while hidden and releases observers, frame callbacks, graphics buffers and atlas references on disposal. The old scene treatment ran a full-screen CSS cross-fade. Canvas updates the scene palette and paints a short wash inside the board.

The 24 checked-in WebP atlases reuse the CSS materials and textures. They contain five tile colors and empty wells for each palette plus a row for warm Classic, with transparent gutters to prevent edge bleed. The player sees lightweight faceted tiles until the current atlas is ready. Two atlas references are held at a time. The Canvas path uses palette colors generated from the CSS build data, which removes a synchronous style read at material changes. The Canvas tile finish is slightly softer at lower backing resolution. Effects still show the same gameplay events. Clear remnants, gem motion, particles and transitions are smaller, and new trays appear immediately. The fallback preserves the old DOM treatment. Both retain audiovisual cues and reduced-motion support.

Automatic caps backing DPR at 1× for coarse pointers and 1.5× for fine pointers. Standard and High cap at 1.5× and 2×. Lightweight keeps the same art at 1×. Settings includes **Compatibility (DOM)**, and context loss or Canvas setup failure activates that path automatically. Graphics and Placement Assistance are device-local preferences, independent of saved game records and backups. Restore the previous renderer administratively with a merge revert, or choose Compatibility in an individual game without affecting progress.

The previous hybrid renderer is still available in the lab. It replaces the board texture path and retains DOM tray, drag and feedback. The dedicated surface removes those layers from CSS painting and uses the same baked assets offline. The paired runs showed lower drag JavaScript and much less synchronous work at all-clears. A WebGL sprite pipeline would provide more control over batching and blend operations, with extra context handling and browser-specific testing. The capped Canvas path achieves the intended batching and bounded resource ownership with the browser's existing 2D API and no runtime dependencies. [Previous hybrid comparison](../phase-8-3/PERFORMANCE.md)

### Placement assistance

The two-CSS-pixel touch threshold, measured grip, board pitch and device-safe lift stay in place. The normal pickup tween is zero milliseconds. Pointer capture remains active, movement uses the latest pointer position on each animation frame, and normal preview work runs only when the anchor changes. The release event rechecks geometry and computes the intended anchor using the same snapping rule. Resizing, another touch, backgrounding, and lost capture cancel as before. Mouse, tap-selection and keyboard placement share the same validated path. The existing input lab still exposes pickup and touch lift tuning.

The outline appears once a held piece approaches the board and the intended anchor is illegal. Each selection precomputes legal anchors for the current immutable board and that exact orientation. The closest anchor within two cell pitches is selected by squared distance. An initial tie uses row-major order, and the previous eligible anchor is retained within 0.20 cell pitches of the winner. A new board invalidates that previous anchor. When the target is legal the outline goes away, the normal preview appears, and any predicted row and column clear is shown. A release on an invalid target returns the piece even when an outline exists. **Settings → Placement Assistance** turns the outline off immediately. This search uses only geometric legality and distance.

An optional **Stop recording** button now stays on the game screen during recording and opens the finished local report. Recording remains idle by default.

## Paired benchmarks

Chromium on Linux used a 390 × 844 CSS px mobile viewport at native DPR 3 with 4× CPU throttling, four repetitions and the same seeded Glitter board and moves. The drag sent 66 synthetic PointerEvents with an animation-frame boundary. Clear, rapid, invalid and refill workloads used scripted selection and placement in the isolated game view. The benchmark measures the main-thread and browser presentation scheduling workload. Trusted hardware input, compositor presentation, storage writes and Web Audio activation require separate measurement. The production Chromium suite also drives native CDP touch events and checks actual save writes.

### Drag and resolution

| Renderer | Measured FPS | Frame p50 / p95 / p99 ms | Frames >50 ms | Drag JS p95 | Preview JS p95 | Pointer-to-callback p95 | Display and backing surfaces |
| --- | ---: | --- | --- | ---: | ---: | ---: | ---: |
| rc.7 DOM | 58 | 16.7 / 16.8 / 33.4 | 2 / 336 | 13.00 ms | 1.00 ms | 26.90 ms | — |
| rc.8 compatibility DOM | 57.5 | 16.7 / 16.8 / 58.4 | 2 / 333 | 8.15 ms | 1.00 ms | 16.95 ms | — |
| rc.8 Canvas 1× | 58 | 16.7 / 16.7 / 66.7 | 2 / 334 | 3.45 ms | 1.40 ms | 17.70 ms | 1.40 MB |
| rc.8 Canvas 1.5× | 55.5 | 16.7 / 16.8 / 108.4 | 3 / 335 | 2.95 ms | 1.35 ms | 17.05 ms | 3.16 MB |
| rc.8 Canvas 2× | 55 | 16.7 / 16.8 / 108.3 | 5 / 335 | 3.15 ms | 1.85 ms | 17.30 ms | 5.61 MB |
| rc.8 Canvas native 3× | 53.5 | 16.7 / 16.8 / 133.3 | 6 / 335 | 3.15 ms | 2.20 ms | 20.10 ms | 12.62 MB |

The 1× backing reduces pixel storage by 89% versus 3× for this viewport. Estimates include the visible and cached gameplay surfaces, and exclude two decoded atlases (up to about 1.55 MB RGBA), HUD labels, and browser/GPU copies. Frame distributions are medians of each run's percentiles. Scheduling outliers persisted, including during steady drag. The pointer interval ends at a JavaScript animation callback.

### Placement and refill

| Workload | rc.7 DOM placement p95 | rc.8 DOM placement p95 | rc.8 Canvas 1× placement p95 | Frame p95 rc.7 DOM / rc.8 Canvas |
| --- | ---: | ---: | ---: | --- |
| Invalid placement attempts | 0.30 ms | 1.65 ms | 0.15 ms | 16.8 / 16.8 ms |
| Rapid placements with refill | 30.15 ms | 17.90 ms | 19.35 ms | 91.7 / 91.6 ms |
| Single clear | 24.50 ms | 15.50 ms | 11.45 ms | 75.0 / 75.0 ms |
| Simultaneous row and column | 33.95 ms | 21.95 ms | 24.45 ms | 91.7 / 125.0 ms |
| All-clear with material change | 82.15 ms | 51.55 ms | 19.10 ms | 150.0 / 108.3 ms |

Canvas paint work is asynchronous and measured separately in the raw report. Median per-run Canvas callback p95 was 0.85–2.25 ms across these scenes, including redraw and effects. Short clear captures only contain a few frames and the cross and refill cases had worse frame tails with Canvas in this batch. Click scripts create a different load from human interaction and the throttle increases render delays. These results support reducing synchronous work, plus a stable lower mobile raster cap, and keep physical frame pacing open.

The median cold worker reply/refill gaps were **143.5/146.7 ms** on rc.7 DOM and **118.0/119.7 ms** on rc.8 Canvas. Warm gaps were **28.3/31.5 ms** and **25.0/26.1 ms**. Both reused one worker after the first completed deal. These are wall-clock measurements. Worker generation code and work limits stayed byte-for-byte unchanged. Five fresh unthrottled Chromium game-page navigations placed the rc.7 grid and opening tray at medians of 239 and 388 ms. On rc.8 the grid, decoded atlas and tray appeared at 236, 271 and 384 ms respectively, measured at the first animation callback that observed each milestone. These samples show no clear startup regression on this host.

### Endurance and compatibility

An unthrottled same-seed test ran **120 accepted placements** per renderer. Both scored **3,223** and ended with the same encoded-state SHA-256, `85b3d4a9ae069144e875c050d56539c6dcdc6b5830c85e2bd4bce5748bb5bc86`. Both reported about **60 FPS**, with p99 at **16.8 ms**. The test sampled up to 49 feedback DOM nodes on the compatibility path and zero on Canvas. Chromium JS heap after an explicit collection was about 1.20 MB above start in DOM and 1.10 MB above start in Canvas. Those measurements include the browser harness and worker warmup and exclude decoded imagery and GPU allocations. Both feedback layers were empty after settling. The Canvas drawing surfaces held about 1.37 MB after this run.

The release suite preserves the existing deterministic vectors and all modes. It checks all 38 orientations against geometric placement, radius, tie breaking and cache invalidation. Chromium exercised invalid touch release, outline disappearance, disabling assistance, context loss and resource disposal. The installed-shell test upgraded **22 → 23** and restored Classic, Random, Adventure, Daily and settings. The updated Canvas lab ran offline with cached atlases. A WebKitGTK 2.52.6 MiniBrowser check on Linux confirmed atlas pixels, the same nearest anchor and invalid versus legal scores, context-loss fallback, and a full-board clear from Glitter to Yarn. Safari and Home Screen performance on iPhone remain physically unverified.

## Reproduce

With a local Chromium and an optional Playwright development installation, point the scripts at project roots:

```sh
ALANBLOX_RUNS=4 node scripts/benchmark-renderers.mjs <current-url> <rc7-url>
node scripts/benchmark-renderer-endurance.mjs <current-url>
node scripts/bake-material-atlases.mjs <current-url>
node scripts/bake-canvas-colors.mjs
```

Use `ALANBLOX_PLAYWRIGHT` when Playwright lives outside the checkout. None of these tools are needed to run the game or its release suite. [Raw matched runs](benchmark.json)

## Update and rollback

Update through **Settings → Build and updates → Check for updates → Install update**. Confirm **0.8.0-rc.8** and play normally. The prior renderer remains accessible through **Settings → Graphics quality → Compatibility (DOM)**. For a release rollback, revert the integration merge with `git revert -m 1 <phase-9-3-1-merge>`. Test the tree against rc.7 at `101738d7163b993e566381d45771eb24883fc88a` and publish it through the existing Pages workflow. If later releases intervened, use a fresh app-shell revision. Browser progress uses the same formats on both builds. [GitHub Pages and update guide](../PAGES_PLAYTEST.md)
