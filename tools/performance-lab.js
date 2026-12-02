import { INPUT } from "../js/drag-geometry.js";
import { ENDLESS_MODES } from "../js/rules/endless.js";
import { validSeed } from "../js/engine/random.js";
import { MATERIALS } from "../js/themes.js";
import { effectControls } from "../js/performance-effects.js";
import { createPerformanceMonitor } from "../js/performance-monitor.js";
import { downloadPerformanceReport, performanceReport, selectPerformanceReport } from "../js/performance-report.js";
import { loadPerformanceStyles } from "../js/performance-ui.js";
import { makeBoardBitmap } from "./board-bitmap.js";
import { performanceFixture, PERFORMANCE_FIXTURES } from "./performance-fixtures.js";

const $ = id => document.getElementById(id);
const frame = $("preview");
const status = $("renderer-status");
const report = $("report");
const trigger = $("capture");
const load = $("load");
const form = $("controls");
for (const [id, { name }] of Object.entries(MATERIALS)) $("material").add(new Option(name, id));
for (const [id, { label }] of Object.entries(PERFORMANCE_FIXTURES)) $("fixture").add(new Option(label, id));
$("fixture").value = "cross";

let api, realm, canvas, recording, options;
let warmRules;
let heapAtStart;
const readEffects = effectControls($("lab-effects"), () => {});
const frameStyle = `
#board { position: relative; }
.lab-board-bitmap { display:none; position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
.lab-sprite-probe { position:absolute!important; left:-9999px; pointer-events:none; }
.lab-bitmap-ready .lab-board-bitmap { display:block; }
.lab-bitmap-ready .board-row .cell, .lab-bitmap-ready .board-row .cell[data-color] { background:none!important; box-shadow:none!important; border-color:transparent!important; }
.lab-bitmap-ready .board-row .cell::before, .lab-bitmap-ready .board-row .cell::after { visibility:hidden; }
.lab-bitmap-ready .board-row .cell:not(:focus-visible) { outline:none; }
[data-lab-light] .fx-wave { visibility:hidden; }
`;

function ready() {
  trigger.disabled = false;
  $("script").disabled = !PERFORMANCE_FIXTURES[options.fixture].moves;
}

function apply() {
  if (!api) return false;
  const seed = $("seed").value.trim().toLowerCase();
  if (!validSeed(seed)) {
    $("seed").reportValidity();
    return false;
  }
  const reduced = $("reduced").checked;
  realm.document.documentElement.toggleAttribute("data-lab-light", reduced);
  const input = api.tuneInput({ ...INPUT, pickupMs: $("pickup").valueAsNumber, touchLift: $("lift").valueAsNumber,
    grabAnchor: $("anchor").value, previewOpacity: $("opacity").valueAsNumber });
  const effects = api.tuneEffects({ particleLimit: reduced ? 0 : 24, intensity: $("intensity").valueAsNumber });
  const effectsDisabled = readEffects();
  api.effects(effectsDisabled);
  options = { renderer: $("renderer").value, resolution: $("resolution").value, fixture: $("fixture").value, material: $("material").value,
    mode: $("rules").value, rules: ENDLESS_MODES[$("rules").value].rules, seed, input, effects, reduced, effectsDisabled };
  api.useBoardLayer(null);
  api.setRenderer(options.renderer === "canvas" ? options.resolution : "dom");
  canvas = null;
  const scenario = PERFORMANCE_FIXTURES[options.fixture];
  $("fixture-instructions").textContent = scenario.instructions;
  status.textContent = api.context().renderer === "Canvas 2D" ? "Dedicated Canvas active" : "DOM board active";
  if (options.fixture === "cold") {
    api.closeWorker();
    warmRules = undefined;
  }
  reset();
  ready();
  if (options.renderer === "bitmap") {
    status.textContent = "Preparing material sprites…";
    trigger.disabled = $("script").disabled = true;
    canvas = makeBoardBitmap(realm, text => {
      status.textContent = text;
      ready();
    });
    api.useBoardLayer(canvas);
  }
  return true;
}

function reset() {
  const { fixture, material, rules, seed } = options;
  api.load(performanceFixture(fixture, material, { rules, seed, index: 0 }), { holdDeal: true });
}

function start(workload) {
  recording = createPerformanceMonitor(realm);
  heapAtStart = realm.performance.memory?.usedJSHeapSize ?? null;
  recording.event("fixture", { name: options.fixture, workload });
  api.setMonitor(recording);
  for (const element of form.elements) element.disabled = element !== trigger;
  trigger.textContent = "Stop and report";
  report.value = "";
}

function finish(workload, script) {
  const sample = recording.stop();
  api.setMonitor(undefined);
  recording = undefined;
  const state = api.context();
  const frameMs = sample.timings.frame;
  report.value = JSON.stringify(performanceReport(realm, sample, {
    workload, scenario: options.fixture, settings: options, status: status.textContent,
    renderer: options.renderer === "bitmap" ? "Canvas board + DOM" : state.renderer, renderScale: state.renderScale, mode: options.mode, rules: options.rules,
    material: state.material, theme: state.theme, startMaterial: options.material, particles: state.particles,
    effectsDisabled: options.effectsDisabled,
    frameMs, bitmapSurfaceBytes: canvas?.bytes() ?? api.surfaceBytes(), script,
    framesOver20ms: sample.framesOverMs[20], framesOver50ms: sample.framesOverMs[50],
    estimatedPointerToFrameMs: sample.timings.pointer, estimatedReleaseToFrameMs: sample.timings.release,
    viewRenderMs: sample.timings.render, handRoundTripMs: sample.timings.worker, particlesAtEnd: state.particles,
    jsHeapBytesStart: heapAtStart, jsHeapBytesEnd: realm.performance.memory?.usedJSHeapSize ?? null,
    device: { model: $("device").value.trim(), iosVersion: $("ios").value.trim(),
      responsiveness: Number($("rating").value) || null },
  }), null, 2);
  trigger.textContent = "Start recording";
  for (const element of form.elements) element.disabled = false;
  ready();
}

async function playScript(scenario) {
  const doc = realm.document;
  let accepted = 0;
  for (const [slot, x, y] of scenario.moves) {
    const score = doc.getElementById("score").getAttribute("aria-label");
    const piece = doc.querySelector(`#tray [data-slot="${slot}"]`);
    if (piece.getAttribute("aria-pressed") !== "true") piece.click();
    doc.querySelector(`#board [data-index="${y * 8 + x}"]`).click();
    accepted += Number(doc.getElementById("score").getAttribute("aria-label") !== score);
    await new Promise(resolve => setTimeout(resolve, scenario.spacing ?? 160));
  }
  if (scenario.moves.length === 3) {
    const deadline = performance.now() + 10500;
    while (doc.getElementById("tray").getAttribute("aria-busy") === "true" && performance.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  }
  return accepted;
}

$("script").addEventListener("click", async () => {
  const scenario = PERFORMANCE_FIXTURES[options.fixture];
  const work = "scripted DOM clicks (no physical touch or audio activation)";
  if (!scenario.moves || recording) return;
  for (const element of form.elements) element.disabled = true;
  try {
    if (options.fixture === "warm" && warmRules !== options.rules) {
      reset();
      await playScript(scenario);
      warmRules = options.rules;
    }
    if (options.fixture === "cold") {
      api.closeWorker();
      warmRules = undefined;
    }
    reset();
    start(work);
    trigger.disabled = true;
    const accepted = await playScript(scenario);
    finish(work, { accepted, attempted: scenario.moves.length, expectedAccepted: scenario.accepts ?? scenario.moves.length });
    if (options.fixture === "cold" || options.fixture === "warm") warmRules = options.rules;
  } catch (error) {
    if (recording) finish(work, { error: error.message });
    else { for (const element of form.elements) element.disabled = false; ready(); }
  }
});

trigger.addEventListener("click", () => {
  const work = "manual lab workload; physical touch if performed on a phone";
  if (recording) { finish(work); return; }
  start(work);
});
form.addEventListener("submit", event => { event.preventDefault(); apply(); });
$("export").addEventListener("click", () => { if (report.value) downloadPerformanceReport(report.value); });
$("select").addEventListener("click", () => { if (report.value) selectPerformanceReport(report); });
frame.addEventListener("load", () => {
  realm = frame.contentWindow;
  api = realm.alanbloxLab;
  if (!api?.useBoardLayer) {
    status.textContent = "Open this laboratory on HTTPS or localhost.";
    return;
  }
  const doc = realm.document;
  loadPerformanceStyles(doc);
  const style = doc.createElement("style");
  style.textContent = frameStyle;
  doc.head.append(style);
  trigger.disabled = load.disabled = false;
  apply();
});
