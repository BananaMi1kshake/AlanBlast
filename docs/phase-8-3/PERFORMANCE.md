# Phase 8.3 mobile performance experiment

## Device access

On an HTTPS GitHub Pages deployment of this branch, append `tools/performance-lab.html` to the project URL. The expected project path is `https://bananami1kshake.github.io/AlanBlast/tools/performance-lab.html` once the branch is published to that site. A separate Pages preview can serve the same files under its own project path. For local work, serve the checkout and visit the same relative path over localhost. There are no player-menu links. The frame grants diagnostics only in the project's same-origin lab, and uses a fresh in-memory game. Reports download as JSON on the device. Normal saves, high scores, settings and progression are separate.

On a phone, choose renderer, fixture and material, load it, and start recording. Drag across the board and drop. The intersecting-lines fixture clears both the top row and right column when the single lands at their intersection. The full-clear fixture places that single at the upper-right corner. Try zero and 44 ms pickup, default and low touch lift, and both effects settings. For an interpretable comparison, repeat the same gesture several times for each configuration with the same device, materials, orientation and OS power setting. Record fullscreen versus Safari and whether the toolbar is moving.

## Architecture and fidelity

The comparison replaces the board cell and placement-preview paint with Canvas 2D. It captures materials from the running CSS into sprites, embeds same-origin grain textures, and caches board and backing surfaces at a maximum DPR of 2. It uses the same measured square, grid gaps, occupancy, palette, shapes and preview flags. DOM keeps accessible grid cells, tray, floating piece, display and controls, and the original line clears, particles, timing and score rendering in both variants. Reduced effects uses zero particles and suppresses wave paint. This is a controlled comparison of the board paint path. It retains some DOM preview work and uses approximations for preview borders and invalid shading. The Canvas board paints newly landed cells without the DOM cell's local snap transform. It is evidence about this hybrid implementation, with no inference about the speed of a full native or full Canvas rewrite.

[Original DOM capture](screens/dom.webp) · [Canvas board capture](screens/bitmap.webp)

## Measurements

Chromium Linux, 390×844 mobile emulation, DPR 2, 91 synthetic touch moves and one accepted intersecting Glitter clear per pass. Frame time includes browser scheduling and the short settling interval. Pointer timing estimates the next animation frame after a sampled event. Release timing is the sampled event to the next animation frame with the committed score. These estimates do not measure touch hardware latency or when pixels reached the screen.

| CPU / board paint | Effects | Frame p50 / p95 | Pointer estimate p50 / p95 | Frames >20 ms | Release estimate | JS view render |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1× DOM | Full | 16.7 / 16.7 | 32.4 / 48.8 | 3 | 30.2 | 10.0 |
| 1× DOM | Reduced | 16.7 / 16.8 | 32.5 / 49.0 | 0 | 32.9 | 8.3 |
| 1× Canvas | Full | 16.7 / 16.7 | 32.3 / 48.9 | 1 | 32.8 | 10.1 |
| 1× Canvas | Reduced | 16.7 / 16.8 | 32.6 / 49.1 | 0 | 30.7 | 9.9 |
| 4× DOM | Full | 16.7 / 16.8 | 32.6 / 48.3 | 9 | 76.9 | 34.5 |
| 4× DOM | Reduced | 16.7 / 16.8 | 32.5 / 47.6 | 11 | 105.4 | 37.4 |
| 4× Canvas | Full | 16.7 / 16.8 | 32.5 / 46.3 | 9 | 138.8 | 67.2 |
| 4× Canvas | Reduced | 16.7 / 16.8 | 33.2 / 51.7 | 8 | 136.8 | 67.7 |

All times in milliseconds. The Canvas backing and display buffers total 3,380,000 raw RGBA bytes here, before sprites and GPU memory. Reported JS heap is browser-specific and includes the diagnostic itself. The four throttled release samples are individual commits, so treat their values as leads for investigation. Dragging had similar frame pacing, while the Canvas board replacement cost more in the sampled throttled commits. Keep the production DOM renderer.

## Physical verification

The earlier production trace found two board-rectangle reads over a drag, leaving continuous ghost transforms and changed preview classes within the input loop. Full view render and synchronous save staging run on accepted moves. Gesture activation can start Web Audio, and worker work occurs on hand refill. Render samples in this isolated lab omit persistent storage writes. A clear exercises overlapping material shadows, gradients, textures, board and tray updates, animation and redraw. Reduced mode gives the developer a way to compare the added particle and wave paint cost separately. The report also captures worker round trip when a new hand is requested. Garbage collection and compositor cost can vary across runs. Browser JS heap estimates omit GPU texture allocations.

Use Safari Web Inspector with an attached iPhone to inspect long frames, layouts and paint during a continuous tray-to-board drag, one simultaneous clear and a refill. Record regular Safari and Home Screen mode. Compare cold audio activation with the next placement, and inspect a normal game placement for storage separately from the lab. Use high-speed video if a physical touch-to-photon measurement is needed. No physical trace was available for this implementation, and Canvas sprite support on Safari remains device-test work.
