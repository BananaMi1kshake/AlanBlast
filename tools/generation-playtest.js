import { ENDLESS_MODES } from "../js/rules/endless.js";
import { APP_VERSION, BUILD_COMMIT } from "../js/build-info.js";
import { createGame } from "../js/game.js";
import { newSeed, validSeed } from "../js/engine/random.js";
import { GENEROUS_PROFILES, generosityId, validProfile } from "../js/dealers/generosity-profile.js";

const byId = id => document.getElementById("playtest-" + id);
const field = byId("dealer");
const frame = byId("board");
const status = byId("status");
const explain = byId("explain");
const details = byId("diagnostics");
const privateKey = "alanblox.lab.playtest.v1";
const labels = {
  clearPriority: "Clear Priority V1", v2: "V2", v3: "V3", v4a: "V4 A", v4b: "V4 B", v4c: "V4 C",
  balanced: "Balanced", generous: "Generous", veryGenerous: "Very Generous", custom: "Custom",
};
for (const [dealer, label] of Object.entries(labels)) field.add(new Option(label, dealer));
field.value = "balanced";
let api;
let worker;
let pending;
let serial = 0;
let run = restore();
let storageUnavailable = false;

function restore() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(privateKey));
    if (saved?.version !== 1 || !Object.hasOwn(labels, saved.dealer) || !validSeed(saved.seed) ||
        (saved.dealer === "custom" && !validProfile(saved.custom)) ||
        !Number.isSafeInteger(saved.index) || saved.index < 0 || !Array.isArray(saved.game?.board) ||
        !Array.isArray(saved.game?.bag) || !Array.isArray(saved.game?.hand) || !Array.isArray(saved.moves) ||
        !Array.isArray(saved.deals)) return null;
    return saved;
  } catch {
    return null;
  }
}

function persist() {
  try {
    sessionStorage.setItem(privateKey, JSON.stringify(run));
    storageUnavailable = false;
  } catch {
    storageUnavailable = true;
  }
}

function render(message) {
  const progress = run
    ? `${labels[run.dealer]} · seed ${run.seed} · ${run.moves.length} moves · ${run.allClears} all-clears`
    : "Start a run to play.";
  status.textContent = [progress, message, storageUnavailable ? "This tab could not save the run." : ""]
    .filter(Boolean).join(" · ");
  byId("export").disabled = !run;
  byId("report-controls").hidden = !run;
  details.hidden = !explain.checked;
  const latest = run?.deals.at(-1);
  details.textContent = latest ? JSON.stringify(latest, null, 2) : "Deal details appear after the first tray.";
}

function showBoard() {
  frame.hidden = false;
  document.body.dataset.playtestActive = "";
}

function start(dealer, seed, custom) {
  worker?.terminate();
  worker = undefined;
  clearTimeout(pending?.timer);
  pending = undefined;
  const config = custom ?? GENEROUS_PROFILES[dealer];
  const rules = config ? generosityId(config) : dealer === "clearPriority"
    ? ENDLESS_MODES.classic.rules : "phase-9.2/" + dealer;
  run = { version: 1, dealer, seed, custom, rules, index: 0, stopped: null, game: createGame(),
    moves: [], deals: [], allClears: 0, singleLines: 0, multiLines: 0 };
  persist();
  byId("settings").open = false;
  showBoard();
  api.load(run.game);
  render();
}

function accept(result) {
  if (!pending || result.id !== pending.id) return;
  clearTimeout(pending.timer);
  pending = undefined;
  if (result.hand || result.status === "impossible") {
    if (result.hand) {
      const diagnostic = result.stats ?? {};
      const { rawProposals, ...why } = diagnostic;
      run.deals.push({ index: run.index, hand: result.hand, ms: result.ms,
        rawProposals: rawProposals?.length ?? 0, ...why });
      run.game = { ...run.game, hand: result.hand, bag: result.bag };
      run.index++;
    } else {
      run.stopped = "impossible";
      run.game = { ...run.game, exhausted: true };
    }
    persist();
  }
  api.resolve(result);
  render(result.hand || result.status === "impossible" ? undefined : "Deal paused");
}

function request() {
  if (!run || pending) return;
  run.game = api.snapshot();
  persist();
  const id = ++serial;
  try {
    if (!worker) {
      worker = new Worker("./lab-worker.js", { type: "module" });
      const current = worker;
      worker.onmessage = event => { if (worker === current) accept(event.data); };
      worker.onerror = () => {
        if (worker !== current) return;
        worker.terminate();
        worker = undefined;
        accept({ id: pending?.id, status: "error" });
      };
    }
    const timer = setTimeout(() => {
      if (pending?.id !== id) return;
      worker?.terminate();
      worker = undefined;
      accept({ id, status: "timeout" });
    }, 15000);
    pending = { id, timer };
    worker.postMessage({ action: "playtest", options: {
      id, dealer: run.dealer, board: run.game.board, bag: run.game.bag,
      seed: run.seed, index: run.index, custom: run.custom,
    } });
  } catch {
    worker?.terminate();
    worker = undefined;
    clearTimeout(pending?.timer);
    pending = { id };
    accept({ id, status: "error" });
  }
}

function event(update) {
  if (!run) return;
  if (update.type === "deal") { request(); return; }
  if (update.type === "restart") { start(run.dealer, run.seed, run.custom); return; }
  const { slot, x, y, lines, fullBoardClear, over } = update;
  run.moves.push({ slot, x, y });
  run.singleLines += Number(lines === 1);
  run.multiLines += Number(lines >= 2);
  run.allClears += Number(fullBoardClear);
  run.game = api.snapshot();
  run.stopped = over ? "blocked" : null;
  persist();
  render();
}

function mode() {
  byId("custom").hidden = field.value !== "custom";
  byId("fixed").hidden = byId("seed-mode").value !== "fixed";
}
if (run) {
  field.value = run.dealer;
  byId("seed-mode").value = "fixed";
  byId("seed").value = run.seed;
  if (run.custom) for (const [key, value] of Object.entries(run.custom)) {
    byId("weights").querySelector(`[name="${key}"]`).value = value;
  }
}
field.addEventListener("change", mode);
byId("seed-mode").addEventListener("change", mode);
explain.addEventListener("change", () => render());
byId("config").addEventListener("submit", e => {
  e.preventDefault();
  if (!api) return;
  const seed = byId("seed-mode").value === "random" ? newSeed() : byId("seed").value.trim().toLowerCase();
  if (!validSeed(seed)) { render("Use a 16-digit hexadecimal seed"); return; }
  const custom = field.value === "custom" ? Object.fromEntries(
    [...byId("weights").querySelectorAll("input")].map(input => [input.name, input.valueAsNumber])) : undefined;
  if (custom && !validProfile(custom)) { render("Use whole percentages that add to 100 for the three objectives"); return; }
  start(field.value, seed, custom);
});
byId("export").addEventListener("click", () => {
  if (!run) return;
  const { game, ...report } = run;
  const payload = {
    format: "alanblox-generation-playtest", ...report,
    build: { version: APP_VERSION, commit: BUILD_COMMIT },
    config: run.custom ?? GENEROUS_PROFILES[run.dealer] ?? null,
    final: { score: game.score, combo: game.combo, board: game.board, hand: game.hand, bag: game.bag },
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `alanblox-${run.dealer}-${run.seed}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});
frame.addEventListener("load", () => {
  api = frame.contentWindow.alanbloxPlaytest;
  if (!api) { render("The playtest board could not open"); return; }
  api.subscribe(event);
  byId("start").disabled = false;
  if (run) {
    byId("settings").open = false;
    showBoard();
    api.load(run.game);
  }
  render();
});
mode();
document.querySelector("#local-only").hidden = true;
document.querySelector("#playtest").hidden = false;
frame.src = "../play.html?lab=generation";
