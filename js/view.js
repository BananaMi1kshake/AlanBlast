import { CANVAS_COLORS } from "./canvas-colors.js";
import { createCanvasSurface, profileFor } from "./canvas-surface.js";
import { createPlacementAssistance, nearBoard } from "./placement-assistance.js";
import { MATERIALS, visualProfile } from "./themes.js";
import { SHAPES, SIZE } from "./game.js";
import { createPreviewState, PREVIEW } from "./preview-state.js";
import { createEffects } from "./effects.js";
import { createCounter, MOTION } from "./motion.js";

export function makePiece(shape) {
  const piece = document.createElement("span");
  piece.className = "piece";
  piece.dataset.color = shape.color;
  piece.style.setProperty("--rows", shape.height);
  piece.style.setProperty("--columns", shape.width);
  for (const [x, y] of shape.cells) {
    const block = document.createElement("span");
    block.className = "block";
    block.style.gridArea = `${y + 1} / ${x + 1}`;
    piece.append(block);
  }
  return piece;
}

export function createView(motion, flags = {}, graphics = { graphics: "dom", assistance: true }) {
  const board = document.querySelector("#board");
  const tray = document.querySelector("#tray");
  const slots = [...tray.querySelectorAll("button")];
  const score = document.querySelector("#score");
  const best = document.querySelector("#high-score");
  const combo = document.querySelector("#combo");
  const comboWindow = [...document.querySelector("#combo-window").children];
  const clearNotice = document.querySelector("#clear-notice");
  const overlay = document.querySelector("#game-over");
  const overMessage = document.querySelector("#game-over-message");
  const finalScore = document.querySelector("#final-score");
  const finalBest = document.querySelector("#final-best");
  const recordBadge = document.querySelector("#record-badge");
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const sceneFade = document.querySelector("#scene-fade");
  const status = document.querySelector("#status");
  const cells = [];
  for (let y = 0; y < SIZE; y++) {
    const row = document.createElement("div");
    row.className = "board-row";
    row.setAttribute("role", "row");
    for (let x = 0; x < SIZE; x++) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.setAttribute("role", "gridcell");
      cell.dataset.index = cells.length;
      cell.tabIndex = cells.length === 0 ? 0 : -1;
      row.append(cell);
      cells.push(cell);
    }
    board.append(row);
  }

  const effects = createEffects(document.querySelector("#effects"), cells, motion, flags);
  document.documentElement.style.setProperty("--theme-duration", `${MOTION.theme}ms`);
  const scheduler = { request: callback => requestAnimationFrame(callback), cancel: id => cancelAnimationFrame(id) };
  const animateScore = createCounter(value => { score.textContent = value; }, scheduler);
  const animateBest = createCounter(value => { best.textContent = value; }, scheduler);
  let previous;
  let previousGems = new Set();
  let previousBest = 0;
  let previewKey;
  const markPreview = createPreviewState();
  const previews = new Uint8Array(SIZE * SIZE);
  const nextPreview = new Uint8Array(SIZE * SIZE);
  let previewColor;
  let previewOpacity = .55;
  let focused = 0;
  let paint;
  let boardLayer;
  let canvas;
  let rendererMode;
  let rendererChanged;
  const assistance = createPlacementAssistance();
  let monitor;
  const sceneProperties = ["--scene-glow", "--scene-top", "--scene-bottom", "--world-detail", "--world-size"];

  function stopThemeFade() {
    sceneFade.getAnimations().forEach(animation => animation.cancel());
    sceneFade.hidden = true;
  }

  function setTheme(game, animate) {
    const profile = visualProfile(game);
    stopThemeFade();
    const root = document.documentElement;
    if (animate && !canvas) {
      for (const key of sceneProperties) sceneFade.style.setProperty(key, paint[key]);
      sceneFade.hidden = false;
      const fade = sceneFade.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: MOTION.theme, easing: "ease-in-out", fill: "both",
      });
      fade.onfinish = stopThemeFade;
    }
    root.dataset.theme = game.theme;
    root.dataset.palette = profile.palette;
    root.dataset.material = profile.material;
    if (canvas) {
      paint = CANVAS_COLORS[profileFor(game).palette];
    } else {
      const colors = getComputedStyle(root);
      paint = Object.fromEntries([...sceneProperties, "--chrome", "--mint", "--sky", "--sun",
        "--coral", "--lilac", "--particle", "--clear-glow", "--cell", "--board"].map(key => [key, colors.getPropertyValue(key).trim()]));
    }
    themeColor.content = paint["--chrome"];
  }

  function applyPreview(game, shape, x, y, allowAssistance) {
    const eligible = graphics.assistance && allowAssistance && nearBoard(shape, x, y);
    if (previewKey?.board === game.board && previewKey.shape === shape && previewKey.x === x && previewKey.y === y &&
        previewKey.eligible === eligible) {
      return previewKey.valid;
    }
    const valid = markPreview(game.board, shape, x, y, nextPreview);
    previewKey = { board: game.board, shape, x, y, valid, eligible };
    if (eligible && !valid) {
      assistance.prepare(game.board, shape);
      const hint = assistance.nearest(x, y, true);
      if (hint >= 0) {
        const col = hint % SIZE;
        const row = Math.floor(hint / SIZE);
        for (const [dx, dy] of shape.cells) nextPreview[(row + dy) * SIZE + col + dx] |= PREVIEW.assist;
      }
    } else {
      assistance.nearest(0, 0, false);
    }
    if (!canvas && valid && previewColor !== shape.color) {
      previewColor = shape.color;
      board.style.setProperty("--preview-color", `var(--${shape.color})`);
    }
    for (let i = 0; i < previews.length; i++) {
      const flags = nextPreview[i];
      const changed = previews[i] ^ flags;
      if (!changed) continue;
      if (changed & PREVIEW.valid) cells[i].classList.toggle("preview-valid", !!(flags & PREVIEW.valid));
      if (changed & PREVIEW.invalid) cells[i].classList.toggle("preview-invalid", !!(flags & PREVIEW.invalid));
      if (changed & PREVIEW.line) cells[i].classList.toggle("preview-line", !!(flags & PREVIEW.line));
      if (changed & PREVIEW.assist) cells[i].classList.toggle("preview-assist", !!(flags & PREVIEW.assist));
      previews[i] = flags;
    }
    boardLayer?.preview(previews, valid ? shape?.color : undefined);
    canvas?.preview(previews, valid ? shape?.color : undefined, previewOpacity);
    return valid;
  }

  function preview(game, shape, x, y, allowAssistance = true) {
    const start = monitor?.start();
    const valid = applyPreview(game, shape, x, y, allowAssistance);
    monitor?.finish("preview", start);
    return valid;
  }

  function performanceChanged() {
    canvas?.refresh();
    if (!previous) return;
    if (flags.transitions || motion.matches) stopThemeFade();
    if (flags.score || motion.matches) {
      animateScore(previous.score, false);
      animateBest(previousBest, false);
      best.parentElement.getAnimations().forEach(animation => animation.cancel());
    }
    if (flags.interface || motion.matches) {
      for (const slot of slots) slot.firstElementChild?.getAnimations().forEach(animation => animation.cancel());
    }
    if (flags.particles || flags.clears || flags.score || flags.interface) effects.reset();
  }
  motion.addEventListener("change", () => { if (motion.matches) performanceChanged(); });

  function render(game, highScore, gameOver, move, refill, adventure) {
    const { fullBoardClear = false, bonus = 0 } = move?.result ?? {};
    if (move && move.result.game === game) {
      if (canvas) {
        canvas.placement(previous, move.result, move.slot, move.x, move.y, paint);
      } else {
        if (adventure) effects.collectGems(move.result.gemsCollected, adventure.gemTarget);
        effects.placement(previous, move.result, move.slot, move.x, move.y, paint);
        if (adventure && move.result.won && !fullBoardClear) effects.celebrate(game, paint);
      }
    }
    const gems = new Set(adventure?.gems);
    preview(game);
    cells.forEach((cell, index) => {
      const id = game.board[index];
      const gem = gems.has(index);
      if (previous?.board[index] === id && previousGems.has(index) === gem) return;
      cell.toggleAttribute("data-gem", gem);
      if (id === null) delete cell.dataset.color;
      else cell.dataset.color = SHAPES[id].color;
      cell.setAttribute("aria-label", `Row ${Math.floor(index / SIZE) + 1}, column ${index % SIZE + 1}, ${id === null ? "empty" : "filled"}${gem ? ", gem" : ""}`);
    });
    slots.forEach((button, index) => {
      const shape = SHAPES[game.hand[index]];
      const disabled = !shape || gameOver;
      if (button.disabled !== disabled) button.disabled = disabled;
      if (previous?.hand[index] === game.hand[index]) return;
      button.setAttribute("aria-label", shape ? shape.name : "Used piece");
      button.setAttribute("aria-pressed", "false");
      const piece = shape ? makePiece(shape) : null;
      button.replaceChildren(...(piece ? [piece] : []));
      if (piece && refill && !motion.matches && !flags.interface && !canvas) piece.animate([
        { opacity: .45, transform: "translateY(8px) scale(.88)" },
        { opacity: 1, transform: "translateY(0) scale(1)" },
      ], { duration: MOTION.refill, delay: index * MOTION.refillStagger, fill: "backwards", easing: "ease-out" });
    });
    animateScore(game.score, !!previous && !motion.matches && !flags.score);
    animateBest(highScore, !!previous && !motion.matches && !flags.score);
    const digits = String(game.score).length;
    if (digits !== String(previous?.score).length || !previous) score.style.setProperty("--score-digits", digits);
    if (game.score !== previous?.score) score.setAttribute("aria-label", String(game.score));
    if (!previous || highScore !== previousBest) best.setAttribute("aria-label", String(highScore));
    if (previous && highScore > previousBest && !motion.matches && !flags.score) {
      const card = best.parentElement;
      card.getAnimations().filter(animation => animation.id === "record").forEach(animation => animation.cancel());
      const pulse = card.animate([{ transform: "scale(1)" }, { transform: "scale(1.045)" }, { transform: "scale(1)" }],
        { duration: MOTION.counter });
      pulse.id = "record";
    }
    if (game.combo !== previous?.combo) combo.textContent = game.combo;
    if (game.combo !== previous?.combo || game.comboWindow !== previous?.comboWindow) {
      combo.setAttribute("aria-label", `${game.combo}, ${game.comboWindow} placements left in combo window`);
    }
    if (game.comboWindow !== previous?.comboWindow) {
      comboWindow.forEach((pip, index) => pip.classList.toggle("active", index < game.comboWindow));
    }
    if (game.theme !== previous?.theme || game.material !== previous?.material || game.palette !== previous?.palette) {
      setTheme(game, !!previous && !motion.matches && !flags.transitions);
    }
    boardLayer?.update(game);
    canvas?.update(game, paint, gems);
    if (clearNotice.hidden === fullBoardClear) clearNotice.hidden = !fullBoardClear;
    const changed = fullBoardClear && game.material !== previous?.material;
    const name = changed ? ` · ${MATERIALS[game.material].name}` : "";
    const notice = fullBoardClear ? `Full-board clear! +${bonus} bonus${name}` : "";
    if (clearNotice.textContent !== notice) clearNotice.textContent = notice;
    const hideResult = !gameOver || !!adventure;
    if (overlay.hidden !== hideResult) overlay.hidden = hideResult;
    if (gameOver && !adventure) {
      finalScore.textContent = game.score;
      finalBest.textContent = highScore;
      recordBadge.hidden = game.record !== true;
    }
    if (game.exhausted !== previous?.exhausted || !previous) {
      overMessage.textContent = game.exhausted ? "No solvable hand exists." : "No remaining piece fits.";
    }
    if (board.inert !== gameOver) board.inert = gameOver;
    previous = game;
    previousGems = gems;
    previousBest = highScore;
  }

  function fallback() {
    if (canvas) {
      canvas.destroy();
      canvas = undefined;
      if (previous) setTheme(previous, false);
    }
    previewKey = undefined;
    previewColor = undefined;
    rendererChanged?.();
  }

  function configureRenderer(mode) {
    if (rendererMode === mode) return;
    rendererMode = mode;
    fallback();
    if (mode === "dom") return;
    try {
      canvas = createCanvasSurface(board, tray, slots, mode, motion, flags, fallback);
      canvas?.monitor(monitor);
      if (canvas && previous) {
        setTheme(previous, false);
        canvas.update(previous, paint, previousGems);
      }
    } catch {
      fallback();
    }
  }

  configureRenderer(graphics.graphics);
  window.addEventListener("pagehide", () => canvas?.destroy(), { once: true });

  return {
    board, tray, cells, slots, render, preview, motion, performanceChanged, configureRenderer,
    onRendererChange(callback) { rendererChanged = callback; },
    renderer: () => canvas ? "Canvas 2D" : "DOM",
    surfaceBytes: () => canvas?.bytes() ?? 0,
    pressPiece: slot => canvas?.press(slot),
    dragPiece: (shape, grid, slot) => canvas?.ghost(shape, grid, slot),
    dropPiece() { canvas?.drop(); },
    prepareAssistance(game, slot) { if (graphics.assistance) assistance.prepare(game.board, SHAPES[game.hand[slot]]); },
    opacity(value) {
      previewOpacity = value;
      board.style.setProperty("--preview-opacity", value);
    },
    monitor(next) { monitor = next; canvas?.monitor(next); },
    resetFeedback() {
      effects.reset();
      canvas?.reset();
      animateScore(0, false);
      animateBest(previousBest, false);
      best.parentElement.getAnimations().filter(animation => animation.id === "record").forEach(animation => animation.cancel());
    },
    effects(options) {
      const configuration = effects.configure(options);
      flags.particleLimit = configuration.particleLimit;
      flags.particleIntensity = configuration.intensity;
      return configuration;
    },
    particleCount: () => canvas?.particleCount() ?? effects.particleCount(),
    useBoardLayer(next) {
      boardLayer?.destroy();
      boardLayer = next;
      if (previous) next?.update(previous);
    },
    announce(message) { status.textContent = message; },
    select(slot) {
      slots.forEach((button, index) => button.setAttribute("aria-pressed", String(index === slot)));
    },
    focusCell(index) {
      cells[focused].tabIndex = -1;
      focused = index;
      cells[focused].tabIndex = 0;
      cells[focused].focus({ preventScroll: true });
    },
  };
}
