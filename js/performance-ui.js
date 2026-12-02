import { APP_VERSION, BUILD_COMMIT } from "./build-info.js";
import { effectControls } from "./performance-effects.js";
import { createPerformanceMonitor } from "./performance-monitor.js";
import { downloadPerformanceReport, performanceReport, selectPerformanceReport } from "./performance-report.js";

const labels = {
  pointer: "Pointer → frame*", drag: "Drag JS", preview: "Preview JS", placement: "Placement",
  render: "View JS", canvasPaint: "Canvas JS", save: "JSON save", storage: "Storage", worker: "Worker", refill: "Refill",
};
const ms = value => value == null ? "—" : value.toFixed(1);
const fps = value => value ?? "—";

export function loadPerformanceStyles(doc = document) {
  if (doc.querySelector('link[data-performance]')) return;
  const style = doc.createElement("link");
  style.rel = "stylesheet";
  style.href = new URL("../performance.css", import.meta.url);
  style.dataset.performance = "";
  doc.head.append(style);
}

export function bindPerformancePanel(panel, hooks) {
  loadPerformanceStyles();
  panel.innerHTML = `
    <label>Scenario <input id="performance-scenario" value="Ordinary play" maxlength="80"></label>
    <label>Device model <input id="performance-device" maxlength="60" placeholder="iPhone model"></label>
    <label>iOS version <input id="performance-ios" maxlength="30"></label>
    <label>Responsiveness <select id="performance-rating"><option value="">No rating</option>
      <option value="1">1 · Very sluggish</option><option value="2">2</option><option value="3">3</option>
      <option value="4">4</option><option value="5">5 · Smooth</option></select></label>
    <label><input id="performance-overlay-toggle" type="checkbox" checked> Show live overlay</label>
    <details><summary>Isolate effects</summary><div class="performance-flags"></div></details>
    <button type="button" id="performance-record">Start recording</button>
    <p id="performance-status" role="status"></p>
    <div id="performance-exports" hidden>
      <label>Local JSON report <textarea id="performance-output" rows="4" readonly spellcheck="false"></textarea></label>
      <button type="button" id="performance-download">Download report</button>
      <button type="button" id="performance-copy">Copy or select report</button>
    </div>`;
  const $ = id => panel.querySelector("#performance-" + id);
  const overlay = document.createElement("aside");
  overlay.className = "performance-overlay";
  overlay.hidden = true;
  overlay.setAttribute("aria-label", "Performance diagnostics");
  overlay.innerHTML = '<p></p><svg viewBox="0 0 144 30" preserveAspectRatio="none" aria-label="Recent frame times"><path d="M0 22H144 M0 13H144" stroke="#76919f" stroke-width=".65"/><polyline fill="none" stroke="#7efac0" stroke-width="1"/></svg><p></p><p></p><small></small>';
  const quickStop = document.createElement("button");
  quickStop.className = "performance-stop";
  quickStop.type = "button";
  quickStop.textContent = "Stop recording";
  quickStop.hidden = true;
  document.body.append(overlay, quickStop);
  const [headline, counts, list] = overlay.querySelectorAll("p");
  const chart = overlay.querySelector("polyline");
  const caption = overlay.querySelector("small");
  let recorder;
  let startContext;
  const effects = effectControls(panel.querySelector(".performance-flags"), disabled => hooks.effects(disabled));
  const context = () => ({ effectsDisabled: effects(), ...hooks.context() });

  function show(sample) {
    if (overlay.hidden) return;
    const frame = sample.timings.frame;
    const details = hooks.context();
    const viewport = window.visualViewport;
    headline.textContent = `${fps(sample.fps.current)} FPS · rolling ${fps(sample.fps.rolling)} · ${details.material} · ${details.renderer}`;
    chart.setAttribute("points", sample.recentFrameMs.map((value, i) => `${i * 2},${Math.max(0, 30 - value * .5)}`).join(" "));
    counts.textContent = `Frame p50/p95/p99 ${ms(frame?.p50)}/${ms(frame?.p95)}/${ms(frame?.p99)} ms · worst ${ms(sample.worstFrameMs)} · >16.7/33.3/50 ms ${[16.7, 33.3, 50].map(ms => sample.framesOverMs[ms]).join("/")}`;
    list.textContent = "p95 ms · " + Object.entries(labels).map(([id, name]) => `${name} ${ms(sample.timings[id]?.p95)}`).join(" · ");
    caption.textContent = `*${details.particles} particles · ${Math.round(viewport?.width ?? innerWidth)}×${Math.round(viewport?.height ?? innerHeight)} @${devicePixelRatio}× · ${APP_VERSION}/${BUILD_COMMIT.slice(0, 7)} · ${details.rules}. JS estimate. — no sample.`;
  }

  const settings = panel.closest("dialog");
  function syncOverlay() {
    overlay.hidden = !recorder || !$("overlay-toggle").checked || settings.open;
    quickStop.hidden = !recorder || settings.open;
    recorder?.watch(overlay.hidden ? undefined : show);
    if (!overlay.hidden) show(recorder.snapshot());
  }
  $("overlay-toggle").addEventListener("change", syncOverlay);
  settings.addEventListener("close", () => { recorder?.event("settings-closed"); syncOverlay(); });
  document.querySelector("#open-settings").addEventListener("click", () => { recorder?.event("settings-opened"); syncOverlay(); });
  $("record").addEventListener("click", () => {
    if (!recorder) {
      startContext = context();
      recorder = createPerformanceMonitor();
      hooks.monitor(recorder);
      $("exports").hidden = true;
      $("status").textContent = "Recording. Resume the game and repeat the scenario.";
      $("record").textContent = "Stop and prepare report";
      syncOverlay();
      return;
    }
    const result = recorder.stop();
    recorder = undefined;
    hooks.monitor(undefined);
    overlay.hidden = quickStop.hidden = true;
    const device = { model: $("device").value.trim(), iosVersion: $("ios").value.trim(),
      responsiveness: Number($("rating").value) || null };
    $("output").value = JSON.stringify(performanceReport(window, result, {
      workload: "human or manual interaction in live gameplay", scenario: $("scenario").value.trim(),
      device, start: startContext, overlayShown: $("overlay-toggle").checked, ...context(),
    }), null, 2);
    $("exports").hidden = false;
    $("record").textContent = "Start recording";
    $("status").textContent = "Report ready on this device.";
  });
  quickStop.addEventListener("click", () => {
    $("record").click();
    document.querySelector("#open-settings").click();
    $("exports").scrollIntoView({ block: "nearest" });
  });
  $("download").addEventListener("click", () => downloadPerformanceReport($("output").value));
  $("copy").addEventListener("click", async () => {
    selectPerformanceReport($("output"));
    try {
      await navigator.clipboard.writeText($("output").value);
      $("status").textContent = "Report copied.";
    } catch {
      $("status").textContent = "Report selected. Use Copy in the browser’s selection menu.";
    }
  });
}
