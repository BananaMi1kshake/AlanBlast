import { APP_VERSION, BUILD_COMMIT } from "./build-info.js";

export function performanceReport(page, sample, details) {
  const viewport = page.visualViewport;
  return {
    format: "alanblox-performance", version: 1,
    build: { version: APP_VERSION, commit: BUILD_COMMIT },
    browser: { userAgent: page.navigator.userAgent, platform: page.navigator.platform,
      standalone: Boolean(page.navigator.standalone || page.matchMedia("(display-mode: standalone)").matches),
      maxTouchPoints: page.navigator.maxTouchPoints },
    viewportCss: { width: viewport?.width ?? page.innerWidth, height: viewport?.height ?? page.innerHeight, scale: viewport?.scale ?? 1 },
    devicePixelRatio: page.devicePixelRatio,
    ...details, ...sample,
    units: {
      pointer: "Approximation from the earliest handled drag event in a frame to the next JavaScript animation-frame callback. Hardware, compositor and scan-out latency are unavailable. pointerEvents counts handled drag events, including coalesced work between frames.",
      release: "Approximation from the accepted drag release event to the next JS animation-frame callback.",
      frame: "Visible requestAnimationFrame cadence. Actual presentation and GPU paint time are unavailable here.",
      drag: "JS for pointer-move handling, including preview work. Preview timings also include cached lookups.",
      placement: "Accepted and rejected placement attempts inside the gameplay callback, including synchronous rendering and save preparation.",
      render: "View update on the calling thread. Canvas batches its pixel work separately.",
      canvasPaint: "Canvas redraw callback, including cache updates, board, tray and feedback as needed.",
      canvasPreview: "Canvas preview paint. It can overlap the JS preview or redraw measurements.",
      save: "JSON serialization only. Storage separately samples the real save flush (conflict check and writes) and any per-action conflict checks.",
      worker: "Wall-clock request to reply. Refill starts before rendering the last placement and ends after updating the new tray in the view.",
    },
  };
}

export function downloadPerformanceReport(text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "alanblox-performance.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function selectPerformanceReport(textarea) {
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
}
