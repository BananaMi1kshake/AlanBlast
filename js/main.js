import { bindGraphics, loadGraphics } from "./graphics.js";
import { ENDLESS_MODES } from "./rules/endless.js";
import { browserStorage, createSaveBuffer } from "./save-buffer.js";
import { takePlayAccess } from "./play-access.js";
import { bindSaveControls } from "./save-controls.js";
import { bindInstall } from "./install.js";
import { createAdventureSession } from "./adventure-storage.js";
import { createAdventureView } from "./adventure-view.js";
import { createAudio } from "./audio.js";
import { loadCampaign } from "./campaign.js";
import { createDailySession, createTutorialSession, currentDay, loadChallenges } from "./challenges.js";
import { createClassicSession } from "./classic.js";
import { bindFeedbackLifecycle, createFeedback } from "./feedback.js";
import { closeHandWorker, requestHand } from "./hand-request.js";
import { createHaptics } from "./haptics.js";
import { bindInput } from "./input.js";
import { adventureProgress, completedDailyDates, loadProfile, recordGameplay, restoreDiscoveries } from "./profile.js";
import { bindMaterialPicker } from "./material-picker.js";
import { SHAPES } from "./pieces.js";
import { registerOffline } from "./pwa.js";
import { isGenerationFrame, isLoopback, isPerformanceFrame, memoryStorage } from "./sandbox.js";
import { bindSettings, createMotionPreference, loadSettings } from "./settings.js";
import { createView } from "./view.js";

const DEAL_TIMEOUT = 10000;
const RETRY_TIMEOUT = 30000;
const params = new URLSearchParams(location.search);
const requestedMode = params.get("mode");
const sandbox = params.has("lab") || params.has("editor");
function hostedLabAccess(check) {
  if (window.parent === window || !sandbox) return false;
  try { return check(location.href, window.parent.location.href); }
  catch { return false; }
}
const performanceLab = hostedLabAccess(isPerformanceFrame);
const generationLab = !requestedMode && hostedLabAccess(isGenerationFrame);
const toolAccess = sandbox && !generationLab && window.parent !== window && (isLoopback(location.hostname) || performanceLab);
const buffer = sandbox ? null : createSaveBuffer(browserStorage());
const storage = sandbox ? memoryStorage() : buffer;
const $ = id => document.getElementById(id);

addEventListener("pagehide", closeHandWorker);

function mount(session, levels, mode = levels ? "adventure" : "classic", newAttempt = session.newlyStarted) {
  const settings = loadSettings(sandbox ? storage : browserStorage());
  const flags = {};
  const graphics = loadGraphics(sandbox ? storage : browserStorage());
  if (sandbox) graphics.graphics = "dom";
  const audio = createAudio();
  const haptics = createHaptics();
  const feedback = createFeedback(audio, haptics, settings, () => session.game.material, flags);
  bindFeedbackLifecycle(audio, haptics);
  const preference = createMotionPreference(settings);
  document.documentElement.dataset.mode = mode;
  if (!sandbox && Object.hasOwn(ENDLESS_MODES, mode)) {
    $("game-mode").textContent = ENDLESS_MODES[mode].title;
    $("game-mode").hidden = false;
  }
  const view = createView(preference.motion, flags, graphics);
  const pending = $("hand-pending");
  const retryHand = $("retry-hand");
  const playAgain = $("play-again");
  const adventure = levels ? createAdventureView(session, levels, restart, sandbox, mode) : null;
  document.body.classList.toggle("adventure-play", !!adventure);
  if (sandbox) {
    $("mode-back").hidden = true;
    document.querySelectorAll("[data-normal-only]").forEach(element => { element.hidden = true; });
  }
  let lastMove;
  let cancelDeal;
  let notificationTimer;
  let inputTrace;
  let diagnostics;
  let monitor;
  let refillStarted;
  let workerWarm = false;
  let manualLabDeals = false;
  let playtestObserver;

  function sample(samples, start) {
    samples.push(performance.now() - start);
    if (samples.length > 120) samples.shift();
  }

  function reportSave(state) {
    const notice = $("save-notice");
    notice.hidden = state === "saved";
    $("save-conflict-refresh").hidden = state !== "conflict";
    $("save-notice-message").textContent = state === "conflict"
      ? "This saved game changed in another tab. Reload to continue."
      : state === "memory" ? "Changes are in memory. Export a save from Settings before closing this tab." : "";
    if (state === "conflict") input.reset();
  }

  function setMonitor(next) {
    monitor = next;
    refillStarted = undefined;
    buffer?.instrument(next);
    view.monitor(next);
    next?.particles(view.particleCount());
  }

  function effects(disabled) {
    Object.assign(flags, disabled);
    document.documentElement.dataset.perf = Object.keys(flags).filter(key => flags[key]).join(" ");
    view.performanceChanged();
    feedback.configure();
    monitor?.event("effects", { ...flags });
  }

  function context() {
    return { mode, rules: session.game.deal?.rules ?? ENDLESS_MODES[mode].rules, renderer: view.renderer(), renderScale: Number(document.documentElement.dataset.renderScale) || null,
      material: session.game.material, theme: session.game.theme, particles: view.particleCount(),
      preferences: { sound: settings.sound, reducedMotion: preference.motion.matches } };
  }

  function flushSave() {
    if (!buffer) return;
    const start = monitor?.start();
    const result = buffer.flush();
    monitor?.finish("storage", start);
    reportSave(result);
  }

  function mayWrite() {
    if (!buffer) return true;
    const start = monitor?.start();
    const writable = buffer.check();
    monitor?.finish("storage", start);
    if (writable) return true;
    reportSave("conflict");
    return false;
  }

  function record(event) {
    if (sandbox || mode === "tutorial") return;
    const context = mode === "adventure" && event.result?.won ? adventureProgress(levels, session.completed)
      : mode === "daily" && event.result?.won ? { dailyDates: completedDailyDates(storage) } : {};
    const earned = recordGameplay(mode, event, context, storage);
    if (!earned.length) return;
    clearTimeout(notificationTimer);
    const toast = $("achievement-toast");
    toast.textContent = "Achievement unlocked · " + earned.join(" · ");
    toast.hidden = false;
    notificationTimer = setTimeout(() => { toast.hidden = true; }, 3800);
  }

  function commitMove(slot, x, y) {
    if (!mayWrite()) return false;
    const material = session.game.material;
    const theme = session.game.theme;
    const shape = SHAPES[session.game.hand[slot]];
    const result = session.play(slot, x, y);
    if (!result) return false;
    if (result.refill) refillStarted = monitor?.start();
    input.reset();
    lastMove = { result, slot, x, y };
    const over = update(result.refill, { type: "move", result, shape, over: session.over });
    const { game, fullBoardClear } = result;
    const lines = result.rows.length + result.columns.length;
    const gems = result.gemsCollected?.length ?? 0;
    if (lines) monitor?.event(fullBoardClear ? "all-clear" : "line-clear", { lines, material: game.material, theme: game.theme });
    feedback.move({ lines, combo: game.combo, fullBoardClear, record: result.firstRecord,
      over, material, gems, won: result.won });
    const summary = lines ? `Cleared ${lines} ${lines === 1 ? "line" : "lines"}. ` : "";
    const combo = lines ? ` Combo ${game.combo}, ${game.combo} times line points.` : "";
    const bonus = fullBoardClear ? ` Full-board clear! ${result.bonus} bonus points${theme === game.theme && material === game.material ? "." : " and a new world."}` : "";
    const gemText = gems ? ` Collected ${gems} ${gems === 1 ? "gem" : "gems"}.` : "";
    const end = adventure ? (result.won ? " Level complete." : over ? " Level failed." : "")
      : over ? " Game over. No remaining piece fits." : "";
    view.announce(`${summary}Scored ${result.points} points.${result.record ? " New high score." : ""}${combo}${bonus}${gemText}${end}`);
    if (over) {
      if (adventure) adventure.focusResult();
      else playAgain.focus({ preventScroll: true });
    }
    playtestObserver?.({ type: "move", slot, x, y, lines, fullBoardClear, over });
    if (session.waiting) deal();
    return true;
  }

  const input = bindInput(view, () => session.game, (slot, x, y) => {
    const start = monitor?.start();
    const accepted = commitMove(slot, x, y);
    monitor?.finish("placement", start);
    if (!accepted) monitor?.event("invalid-placement");
    return accepted;
  }, feedback.cue, { inspect: toolAccess && !adventure ? frame => inputTrace?.(frame) : undefined,
    monitor: () => monitor, flags });

  view.onRendererChange(input.reset);

  function update(refill = false, event) {
    const over = session.over;
    session.persist();
    if (event) record(event);
    flushSave();
    adventure?.render();
    const renderStarted = diagnostics && performance.now();
    const viewStarted = monitor?.start();
    view.render(session.game, session.best, over, lastMove, refill, adventure && {
      gems: session.run.gems, gemTarget: adventure.gemTarget(),
    });
    if (diagnostics) sample(diagnostics.render, renderStarted);
    if (monitor) {
      monitor.finish("render", viewStarted);
      monitor.particles(view.particleCount());
    }
    return over;
  }

  function deal(timeout = DEAL_TIMEOUT, focusTray = false) {
    if (!mayWrite()) return;
    if (generationLab) {
      pending.textContent = "Finding a playable hand…";
      pending.hidden = !playtestObserver;
      retryHand.hidden = true;
      playtestObserver?.({ type: "deal" });
      return;
    }
    if (manualLabDeals) {
      pending.textContent = "Tray spent. Deal again from the gameplay lab.";
      pending.hidden = false;
      return;
    }
    const job = session.prepareDeal();
    if (!job) return;
    refillStarted ??= monitor?.start();
    session.persist();
    flushSave();
    pending.textContent = "Finding a playable hand…";
    pending.hidden = false;
    retryHand.hidden = true;
    view.tray.setAttribute("aria-busy", "true");
    const measuredRun = diagnostics;
    const dealStarted = measuredRun && performance.now();
    const workerMonitor = monitor;
    const workerStarted = workerMonitor?.start();
    const knownWarm = workerWarm;
    cancelDeal = requestHand(job, result => {
      const roundTripMs = workerMonitor?.finish("worker", workerStarted);
      workerWarm = Boolean(result.identity);
      workerMonitor?.event("worker-reply", { afterCompletedReply: knownWarm, index: job.index,
        status: result.kind ?? result.status, roundTripMs });

      if (measuredRun && measuredRun === diagnostics) sample(measuredRun.deal, dealStarted);
      cancelDeal = undefined;
      view.tray.removeAttribute("aria-busy");
      if (!mayWrite()) return;
      if (result.kind === "unresolved" || result.status === "timeout" || result.status === "error") {
        pending.textContent = result.kind === "unresolved" ? "The hand search reached its limit."
          : result.status === "timeout" ? "The hand search timed out." : "The hand search could not run.";
        view.announce(pending.textContent);
        retryHand.hidden = false;
        refillStarted = undefined;
        return;
      }
      if (!session.applyDeal(result)) return;
      pending.hidden = true;
      if (result.kind === "provenTerminal") {
        update(false, { type: "end" });
        view.announce("Game over. No solvable hand exists.");
        feedback.cue("gameOver");
        playAgain.focus({ preventScroll: true });
        return;
      }
      update(true);
      monitor?.finish("refill", refillStarted);
      refillStarted = undefined;
      if (focusTray || view.board.contains(document.activeElement)) view.slots[0].focus({ preventScroll: true });
    }, timeout);
  }

  function resetFeedback() {
    if (cancelDeal) {
      cancelDeal();
      cancelDeal = undefined;
      workerWarm = false;
    }
    refillStarted = undefined;
    input.reset();
    view.resetFeedback();
    lastMove = undefined;
  }

  function restart() {
    if (generationLab) { playtestObserver?.({ type: "restart" }); return; }
    if (!mayWrite()) return;
    resetFeedback();
    manualLabDeals = false;
    session.restart();
    update(false, { type: "start" });
    view.announce(adventure ? "Level restarted." : "New game.");
    feedback.restart();
    if (session.waiting) deal(DEAL_TIMEOUT, true);
    else view.slots.find(button => !button.disabled)?.focus({ preventScroll: true });
  }

  retryHand.addEventListener("click", () => {
    feedback.cue("ui");
    deal(RETRY_TIMEOUT, true);
  });
  bindSettings(settings, preference, {
    onOpen: input.reset, onRestart: restart, storage: sandbox ? storage : undefined,
    onChange: event => {
      feedback.configure();
      if (event.isTrusted) audio.activate();
    },
    onInteraction: () => feedback.cue("ui"), vibrationSupported: haptics.supported, flags,
  });
  if (!sandbox) bindGraphics(graphics, () => {
    input.reset();
    view.configureRenderer(graphics.graphics);
  });
  if (Object.hasOwn(ENDLESS_MODES, mode)) bindMaterialPicker({
    getGame: () => session.game,
    available: () => loadProfile(storage).materials,
    onOpen: input.reset,
    cue: feedback.cue,
    motion: preference.motion, flags,
    apply(material) {
      if (!mayWrite() || !session.equipMaterial(material)) return;
      lastMove = undefined;
      update();
    },
  });
  playAgain.addEventListener("click", restart);
  $("save-conflict-refresh").addEventListener("click", () => location.reload());
  addEventListener("alanblox-save-replaced", () => {
    buffer.invalidate();
    reportSave("conflict");
  });
  update(false, newAttempt ? { type: "start" } : null);
  if (session.waiting) deal();

  if (!sandbox && Object.hasOwn(ENDLESS_MODES, mode)) {
    const trigger = $("open-performance");
    trigger.hidden = false;
    trigger.addEventListener("click", async () => {
      const panel = $("performance-panel");
      trigger.disabled = true;
      try {
        const { bindPerformancePanel } = await import("./performance-ui.js");
        bindPerformancePanel(panel, { monitor: setMonitor, effects, context });
        panel.hidden = false;
        trigger.hidden = true;
        panel.querySelector("input").focus({ preventScroll: true });
      } catch {
        trigger.disabled = false;
        trigger.textContent = "Reload performance diagnostics";
      }
    });
  }

  if (generationLab) {
    window.alanbloxPlaytest = {
      subscribe(observer) { playtestObserver = observer; },
      snapshot: () => structuredClone(session.game),
      load(game) {
        resetFeedback();
        session.load(game);
        pending.hidden = true;
        retryHand.hidden = true;
        update();
        if (session.waiting) deal();
      },
      resolve(result) {
        if (!session.waiting) return false;
        if (!result.hand && result.status !== "impossible") {
          pending.hidden = false;
          pending.textContent = "The search paused. Try this deal again.";
          retryHand.hidden = false;
          return true;
        }
        const next = result.hand ? { ...session.game, hand: result.hand, bag: result.bag }
          : { ...session.game, exhausted: true };
        session.load(next);
        pending.hidden = true;
        retryHand.hidden = true;
        update(Boolean(result.hand));
        return true;
      },
    };
  }
  if (toolAccess && !adventure) {
    window.alanbloxLab = {
      snapshot: () => structuredClone({ game: session.game, highScore: session.best, manualDeals: manualLabDeals }),
      tuneInput(values, onFrame) {
        inputTrace = onFrame;
        return input.configure(values);
      },
      tuneEffects: view.effects,
      ...(performanceLab && {
        useBoardLayer: view.useBoardLayer, setRenderer: view.configureRenderer, surfaceBytes: view.surfaceBytes, setMonitor, effects, context,
        closeWorker() {
          resetFeedback();
          closeHandWorker();
          workerWarm = false;
        },
      }),
      monitor(enabled) {
        diagnostics = enabled ? { render: [], deal: [] } : undefined;
      },
      measurements: () => diagnostics && {
        renderMs: [...diagnostics.render],
        handMs: [...diagnostics.deal],
        activeParticles: view.particleCount(),
      },
      load(next, { holdDeal = false, manualDeals = false } = {}) {
        manualLabDeals = manualDeals;
        resetFeedback();
        audio.stop();
        haptics.stop();
        session.load(next);
        pending.hidden = true;
        retryHand.hidden = true;
        view.tray.removeAttribute("aria-busy");
        update();
        if (!holdDeal && session.waiting) deal();
      },
    };
  }
  if (toolAccess && adventure) {
    window.alanbloxAdventureEditor = {
      load(level, history = []) {
        resetFeedback();
        audio.stop();
        haptics.stop();
        session.load(level, history);
        update();
      },
      snapshot: () => structuredClone(session.run),
    };
  }
}

if (!sandbox) {
  registerOffline();
  bindInstall();
  bindSaveControls({ gameStorage: buffer });
  addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
}

const hasAccess = sandbox || requestedMode === "tutorial" || await takePlayAccess();
if (!hasAccess) {
  $("play-error").hidden = false;
  $("play-error").textContent = "AlanBlox is playing in another tab. Close that game or return to it.";
} else if (requestedMode === "daily" || requestedMode === "tutorial") {
  try {
    const levels = await loadChallenges(requestedMode);
    if (requestedMode === "daily") {
      const today = currentDay();
      const day = params.get("date") ?? today;
      const session = day <= today ? createDailySession(levels, day, storage) : null;
      if (session) mount(session, [session.level], "daily");
      else location.replace("./daily.html");
    } else {
      mount(createTutorialSession(levels, params.get("level"), storage), levels, "tutorial", false);
    }
  } catch (error) {
    $("play-error").hidden = false;
    $("play-error").textContent = error.message;
  }
} else if (requestedMode === "adventure") {
  try {
    const levels = await loadCampaign();
    const session = createAdventureSession(levels, params.get("level"), storage);
    if (!session) location.replace("./adventure.html");
    else {
      const replay = params.has("replay");
      if (!sandbox) restoreDiscoveries(levels, session.completed, storage);
      if (replay) {
        session.restart();
        params.delete("replay");
        history.replaceState(null, "", `?${params}`);
      }
      mount(session, levels, "adventure", replay || session.newlyStarted);
    }
  } catch (error) {
    $("play-error").hidden = false;
    $("play-error").textContent = error.message;
  }
} else {
  const settings = loadSettings(sandbox ? storage : browserStorage());
  const profile = loadProfile(storage);
  const material = profile.materials.includes(settings.favoriteMaterial) ? settings.favoriteMaterial : "classic";
  const mode = requestedMode === "random" ? "random" : "classic";
  const session = createClassicSession(storage, { mode: settings.materialMode, material, materials: profile.materials },
    sandbox ? "random" : mode);
  let newAttempt = session.newlyStarted;
  if (params.has("new") && !sandbox) {
    if (session.over) {
      session.restart();
      newAttempt = true;
    }
    params.delete("new");
    history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : ""));
  }
  mount(session, undefined, mode, newAttempt);
}
