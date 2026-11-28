import { INPUT } from "../js/drag-geometry.js";
import { MATERIALS } from "../js/themes.js";
import { makeBoardBitmap } from "./board-bitmap.js";
import { performanceFixture } from "./performance-fixtures.js";

const $ = id => document.getElementById(id);
const frame = $("preview");
const status = $("renderer-status");
const report = $("report");
const trigger = $("capture");
const load = $("load");
const form = $("controls");
for (const [id, { name }] of Object.entries(MATERIALS)) $("material").add(new Option(name, id));

const bounded = 800;
const append = (array, value) => { if (array.length >= bounded) array.shift(); array.push(value); };
function summarize(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const at = p => Number(sorted[Math.ceil(values.length * p) - 1].toFixed(2));
  return { n: values.length, p50: at(.5), p95: at(.95), max: at(1) };
}

let api, realm, canvas, recording, options, lastPointer, pointerFrame = false;
let animation;
const frameStyle = `
#board { position: relative; }
.lab-board-bitmap { display:none; position:absolute; inset:0; width:100%; height:100%; pointer-events:none; }
.lab-sprite-probe { position:absolute!important; left:-9999px; pointer-events:none; }
.lab-bitmap-ready .lab-board-bitmap { display:block; }
.lab-bitmap-ready .board-row .cell { background:none!important; box-shadow:none!important; border-color:transparent!important; }
.lab-bitmap-ready .board-row .cell::before, .lab-bitmap-ready .board-row .cell::after { visibility:hidden; }
.lab-bitmap-ready .board-row .cell:not(:focus-visible) { outline:none; }
[data-lab-light] .fx-wave { visibility:hidden; }
`;

function now() { return realm.performance.now(); }
function eventTime(event) {
  return event.timeStamp > realm.performance.timeOrigin ? event.timeStamp - realm.performance.timeOrigin : event.timeStamp;
}

function collectInput(sample) {
  if (!recording) return;
  if (sample?.phase === "dragging" && lastPointer !== undefined && !pointerFrame) {
    const active = recording;
    pointerFrame = true;
    realm.requestAnimationFrame(() => {
      if (recording === active && lastPointer !== undefined) {
        append(active.input, Math.max(0, now() - lastPointer));
        lastPointer = undefined;
      }
      pointerFrame = false;
    });
  }
  if (sample === null) lastPointer = undefined;
}

function tune() {
  const intensity = $("intensity").valueAsNumber;
  const reduced = $("reduced").checked;
  realm.document.documentElement.toggleAttribute("data-lab-light", reduced);
  const input = api.tuneInput({ ...INPUT, pickupMs: $("pickup").valueAsNumber, touchLift: $("lift").valueAsNumber,
    grabAnchor: $("anchor").value, previewOpacity: $("opacity").valueAsNumber }, collectInput);
  const effects = api.tuneEffects({ particleLimit: reduced ? 0 : 24, intensity });
  return { renderer: $("renderer").value, fixture: $("fixture").value, material: $("material").value, input, effects, reduced };
}

function apply() {
  if (!api) return;
  options = tune();
  api.useBoardLayer(null);
  canvas = null;
  status.textContent = "DOM board active";
  trigger.disabled = false;
  api.load(performanceFixture(options.fixture, options.material), { holdDeal: true });
  if (options.renderer === "bitmap") {
    status.textContent = "Preparing material sprites…";
    trigger.disabled = true;
    canvas = makeBoardBitmap(realm, text => {
      status.textContent = text;
      trigger.disabled = false;
    });
    api.useBoardLayer(canvas);
  }
}

function sampleFrames(time) {
  if (!recording) return;
  if (recording.previous !== undefined) {
    const elapsed = time - recording.previous;
    append(recording.frames, elapsed);
    if (elapsed > 20) recording.long++;
    if (elapsed > 50) recording.over50++;
  }
  recording.previous = time;
  animation = realm.requestAnimationFrame(sampleFrames);
}

function finish() {
  realm.cancelAnimationFrame(animation);
  const sample = recording;
  recording = undefined;
  const platform = realm.visualViewport;
  const diagnostics = api.measurements();
  api.monitor(false);
  report.value = JSON.stringify({
    settings: options, status: status.textContent,
    viewportCss: { width: platform.width, height: platform.height, scale: platform.scale },
    devicePixelRatio: realm.devicePixelRatio,
    measuredMs: Number((now() - sample.start).toFixed(2)),
    frameMs: summarize(sample.frames), framesOver20ms: sample.long, framesOver50ms: sample.over50,
    estimatedPointerToFrameMs: summarize(sample.input),
    estimatedReleaseToFrameMs: summarize(sample.commit),
    viewRenderMs: summarize(diagnostics.renderMs),
    handRoundTripMs: summarize(diagnostics.handMs),
    particlesAtEnd: diagnostics.activeParticles,
    bitmapSurfaceBytes: canvas?.bytes() ?? 0,
    jsHeapBytesStart: sample.heap, jsHeapBytesEnd: realm.performance.memory?.usedJSHeapSize ?? null,
  }, null, 2);
  trigger.textContent = "Start recording";
  for (const element of form.elements) element.disabled = false;
}

trigger.addEventListener("click", () => {
  if (recording) { finish(); return; }
  recording = { start: now(), heap: realm.performance.memory?.usedJSHeapSize ?? null,
    frames: [], input: [], commit: [], long: 0, over50: 0 };
  lastPointer = undefined;
  api.monitor(true);
  for (const element of form.elements) element.disabled = element !== trigger;
  trigger.textContent = "Stop and report";
  animation = realm.requestAnimationFrame(sampleFrames);
});

load.form.addEventListener("submit", event => { event.preventDefault(); apply(); });
$("export").addEventListener("click", () => {
  if (!report.value) return;
  const anchor = document.createElement("a");
  const url = URL.createObjectURL(new Blob([report.value], { type: "application/json" }));
  anchor.href = url;
  anchor.download = "alanblox-performance.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

frame.addEventListener("load", () => {
  realm = frame.contentWindow;
  api = realm.alanbloxLab;
  if (!api?.useBoardLayer) {
    status.textContent = "Open this laboratory on HTTPS or localhost.";
    return;
  }
  const doc = realm.document;
  const style = doc.createElement("style");
  style.textContent = frameStyle;
  doc.head.append(style);
  doc.addEventListener("pointermove", event => { lastPointer = eventTime(event); }, { capture: true, passive: true });
  doc.addEventListener("pointerup", event => {
    if (!recording) return;
    const before = doc.getElementById("score").getAttribute("aria-label");
    const active = recording;
    const released = eventTime(event);
    realm.requestAnimationFrame(() => {
      const after = doc.getElementById("score").getAttribute("aria-label");
      if (after !== before && recording === active) append(active.commit, Math.max(0, now() - released));
    });
  }, { capture: true, passive: true });
  trigger.disabled = load.disabled = false;
  apply();
});
