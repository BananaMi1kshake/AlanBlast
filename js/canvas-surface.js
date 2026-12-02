import { createCanvasFeedback } from "./canvas-feedback.js";
import { createTileCache, paintTile } from "./canvas-tiles.js";
import { readBoardGeometry } from "./geometry.js";
import { graphicsScale } from "./graphics.js";
import { PREVIEW } from "./preview-state.js";
import { SHAPES, SIZE } from "./pieces.js";
import { visualProfile } from "./themes.js";

function surface(className) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  canvas.className = className;
  canvas.setAttribute("aria-hidden", "true");
  const pen = canvas.getContext("2d");
  return pen && { canvas, pen };
}

function resize(layer, width, height, scale) {
  const { canvas, pen } = layer;
  const w = Math.max(1, Math.ceil(width * scale));
  const h = Math.max(1, Math.ceil(height * scale));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
}

export function createCanvasSurface(board, tray, slots, quality, motion, flags, failed) {
  const base = surface("canvas-board");
  const overlay = surface("canvas-board canvas-overlay");
  const preview = surface("canvas-board canvas-preview");
  const trayPaint = surface("canvas-tray");
  const held = surface("canvas-held");
  if (!base || !overlay || !preview || !trayPaint || !held || !("ResizeObserver" in window)) return null;
  const layers = [base, overlay, preview, trayPaint, held];
  const feedback = createCanvasFeedback(flags, motion);
  const tiles = createTileCache(() => {
    boardDirty = trayDirty = true;
    queue();
  });
  const marks = new Uint8Array(SIZE ** 2);
  const slotPaint = Array(3);
  const scale = graphicsScale(quality, window.devicePixelRatio, matchMedia("(pointer: coarse)").matches);
  let grid, live, palette, colors, gems, frame;
  let trayWidth = 1, trayHeight = 1;
  let layoutDirty = true, boardDirty = true, trayDirty = true, overlayDirty = true, previewDirty = true, sceneActive = false;
  let disposed = false, activeSlot = -1, pressedSlot = -1, previewColor, opacity = .55;
  let monitor;
  let markLeft = 0, markTop = 0, markRight = 0, markBottom = 0;
  let clearAllMarks = true;

  board.append(base.canvas, overlay.canvas, preview.canvas);
  tray.append(trayPaint.canvas);
  document.documentElement.dataset.renderer = "canvas";
  document.documentElement.dataset.renderScale = scale;

  function queue() {
    if (frame === undefined && !disposed && !document.hidden) frame = requestAnimationFrame(draw);
  }

  function invalidate() {
    layoutDirty = boardDirty = trayDirty = overlayDirty = previewDirty = true;
    queue();
  }

  function measure() {
    const measured = readBoardGeometry(board);
    grid = { ...measured, width: SIZE * measured.stepX - measured.gapX, height: measured.bottom - measured.top };
    resize(base, grid.width, grid.height, scale);
    resize(overlay, grid.width, grid.height, scale);
    resize(preview, grid.width, grid.height, scale);
    const bounds = tray.getBoundingClientRect();
    trayWidth = bounds.width;
    trayHeight = bounds.height;
    resize(trayPaint, trayWidth, trayHeight, scale);
    slots.forEach((slot, i) => {
      const piece = slot.querySelector(".piece");
      if (!piece) { slotPaint[i] = undefined; return; }
      const rect = piece.getBoundingClientRect();
      const paint = getComputedStyle(piece);
      const gapX = parseFloat(paint.columnGap) || 0;
      const gapY = parseFloat(paint.rowGap) || 0;
      const shape = SHAPES[live.hand[i]];
      slotPaint[i] = [rect.left - bounds.left, rect.top - bounds.top,
        (rect.width - (shape.width - 1) * gapX) / shape.width,
        (rect.height - (shape.height - 1) * gapY) / shape.height, gapX, gapY];
    });
    clearAllMarks = true;
    layoutDirty = false;
  }

  const baked = () => !flags.materials && !flags.textures && !flags.gradients && !flags.shadows;

  function tile(pen, profile, ink, color, x, y, width, height) {
    const atlas = baked() && tiles.peek(profile.material);
    paintTile(pen, atlas, profile.palette, ink, color, x, y, width, height, !flags.materials && !flags.gradients);
  }

  function drawEffectTile(profile, ink, color, x, y, w, h) {
    tile(overlay.pen, profile, ink, color, x, y, w, h);
  }

  function drawPiece(pen, shape, x, y, w, h, gapX, gapY) {
    for (const [dx, dy] of shape.cells) {
      tile(pen, palette, colors, shape.color, x + dx * (w + gapX), y + dy * (h + gapY), w, h);
    }
  }

  function drawBoard() {
    const { pen } = base;
    pen.clearRect(0, 0, grid.width, grid.height);
    for (let i = 0; i < live.board.length; i++) {
      const x = i % SIZE * grid.stepX;
      const y = Math.floor(i / SIZE) * grid.stepY;
      tile(pen, palette, colors, SHAPES[live.board[i]]?.color ?? "empty", x, y, grid.unitX, grid.unitY);
      if (!gems?.has(i)) continue;
      const cx = x + grid.unitX / 2;
      const cy = y + grid.unitY / 2;
      const r = grid.unitX * .23;
      pen.beginPath();
      pen.moveTo(cx, cy - r);
      pen.lineTo(cx + r, cy);
      pen.lineTo(cx, cy + r);
      pen.lineTo(cx - r, cy);
      pen.closePath();
      pen.fillStyle = "#89f8ff";
      pen.fill();
      pen.strokeStyle = "#e9feff";
      pen.lineWidth = 1.5;
      pen.stroke();
    }
    const artwork = baked() && tiles.peek(palette.material) ? palette.material : "";
    if (base.canvas.dataset.atlas !== artwork) base.canvas.dataset.atlas = artwork;
    boardDirty = false;
  }

  function drawTray() {
    const { pen } = trayPaint;
    pen.clearRect(0, 0, trayWidth, trayHeight);
    for (let i = 0; i < live.hand.length; i++) {
      const shape = SHAPES[live.hand[i]];
      if (!shape || !slotPaint[i]) continue;
      pen.globalAlpha = i === activeSlot ? .2 : i === pressedSlot ? .72 : slots[i].disabled ? .55 : 1;
      drawPiece(pen, shape, ...slotPaint[i]);
    }
    pen.globalAlpha = 1;
    trayDirty = false;
  }

  function drawMarks() {
    const start = monitor?.start();
    const { pen } = preview;
    if (clearAllMarks) {
      pen.clearRect(0, 0, grid.width, grid.height);
      clearAllMarks = false;
    } else if (markRight > markLeft) {
      pen.clearRect(markLeft - 1, markTop - 1, markRight - markLeft + 2, markBottom - markTop + 2);
    }
    markLeft = grid.width;
    markTop = grid.height;
    markRight = markBottom = 0;
    previewDirty = false;
    for (let i = 0; i < marks.length; i++) {
      const bits = marks[i];
      if (!bits) continue;
      const x = i % SIZE * grid.stepX;
      const y = Math.floor(i / SIZE) * grid.stepY;
      const w = grid.unitX;
      const h = grid.unitY;
      markLeft = Math.min(markLeft, x);
      markTop = Math.min(markTop, y);
      markRight = Math.max(markRight, x + w);
      markBottom = Math.max(markBottom, y + h);
      if (bits & PREVIEW.valid) {
        pen.globalAlpha = opacity;
        tile(pen, palette, colors, previewColor, x, y, w, h);
        pen.globalAlpha = 1;
      } else if (bits & PREVIEW.invalid) {
        pen.fillStyle = "#ad384b91";
        pen.fillRect(x, y, w, h);
      }
      pen.lineWidth = 1.5;
      if (bits & (PREVIEW.valid | PREVIEW.invalid | PREVIEW.line)) {
        pen.strokeStyle = bits & PREVIEW.line ? "#fff0a4" : bits & PREVIEW.invalid ? "#ffc2c2" : "#ffffffc0";
        pen.strokeRect(x + 1, y + 1, w - 2, h - 2);
      }
      if (bits & PREVIEW.assist) {
        pen.strokeStyle = "#17273c";
        pen.lineWidth = 3.5;
        pen.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
        pen.strokeStyle = "#fff1b8";
        pen.lineWidth = 1.5;
        pen.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
      }
    }
    monitor?.finish("canvasPreview", start);
  }

  function draw(now) {
    frame = undefined;
    if (!live || disposed) return;
    const start = monitor?.start();
    try {
      if (layoutDirty) measure();
      if (boardDirty) drawBoard();
      if (trayDirty) drawTray();
      if (previewDirty) drawMarks();
      if (overlayDirty || sceneActive) {
        const { pen } = overlay;
        pen.clearRect(0, 0, grid.width, grid.height);
        sceneActive = feedback.draw(pen, grid, colors, now, drawEffectTile);
        overlayDirty = false;
      }
      if (sceneActive) queue();
    } catch {
      failed();
    } finally {
      monitor?.finish("canvasPaint", start);
    }
  }

  function visibility() {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = undefined;
      feedback.reset();
    } else {
      invalidate();
    }
  }
  const observer = new ResizeObserver(invalidate);
  observer.observe(board);
  observer.observe(tray);
  window.addEventListener("resize", invalidate);
  document.addEventListener("visibilitychange", visibility);
  for (const { canvas } of layers) canvas.addEventListener("contextlost", failed);

  return {
    monitor(next) { monitor = next; },
    update(game, nextColors, nextGems) {
      if (game.hand.some((id, i) => id !== null && id !== live?.hand[i])) layoutDirty = true;
      if (game.board !== live?.board || nextColors !== colors || nextGems.size || gems?.size) boardDirty = true;
      trayDirty = boardDirty || game.hand !== live?.hand || trayDirty;
      live = game;
      palette = profileFor(game);
      colors = nextColors;
      gems = nextGems;
      if (baked()) tiles.get(palette.material);
      queue();
    },
    preview(next, color, alpha) {
      marks.set(next);
      previewColor = color;
      opacity = alpha;
      if (grid && !layoutDirty && !document.hidden) {
        try { drawMarks(); } catch { failed(); }
      } else {
        previewDirty = true;
        queue();
      }
    },
    placement(previous, result, slot, x, y, paint) {
      feedback.placement(previous, result, slot, x, y, profileFor(previous), paint, performance.now(), grid?.width ?? 340);
      overlayDirty = true;
      queue();
    },
    ghost(shape, geometry, slot) {
      const { unitX, unitY, gapX, gapY } = geometry;
      const width = shape.width * (unitX + gapX) - gapX;
      const height = shape.height * (unitY + gapY) - gapY;
      resize(held, width, height, scale);
      held.canvas.style.width = `${width}px`;
      held.canvas.style.height = `${height}px`;
      held.pen.clearRect(0, 0, width, height);
      drawPiece(held.pen, shape, 0, 0, unitX, unitY, gapX, gapY);
      activeSlot = slot;
      trayDirty = true;
      queue();
      return held.canvas;
    },
    press(slot) { pressedSlot = slot; trayDirty = true; queue(); },
    drop() { activeSlot = pressedSlot = -1; trayDirty = true; queue(); },
    reset() { feedback.reset(); overlayDirty = true; queue(); },
    refresh() {
      feedback.reset();
      if (palette && baked()) tiles.get(palette.material);
      invalidate();
    },
    particleCount() { return feedback.particleCount(performance.now()); },
    bytes() { return layers.reduce((sum, { canvas }) => sum + 4 * canvas.width * canvas.height, 0); },
    destroy() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", invalidate);
      feedback.dispose();
      tiles.dispose();
      for (const { canvas } of layers) {
        canvas.removeEventListener("contextlost", failed);
        canvas.remove();
        canvas.width = canvas.height = 1;
      }
      delete document.documentElement.dataset.renderer;
      delete document.documentElement.dataset.renderScale;
    },
  };
}

export function profileFor(game) {
  const profile = visualProfile(game);
  if (document.documentElement.dataset.mode === "classic" && profile.material === "classic" && profile.palette === "mint") {
    profile.palette = "classic-warm";
  }
  return profile;
}
