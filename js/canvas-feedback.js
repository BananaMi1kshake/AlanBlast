import { placementIndices } from "./geometry.js";
import { SHAPES, SIZE } from "./pieces.js";
import { MATERIALS } from "./themes.js";
import { MOTION } from "./motion.js";

const maxMoves = 3;
const particles = MOTION.particleLimit;
const xAt = (index, step) => index % SIZE * step;
const yAt = (index, step) => Math.floor(index / SIZE) * step;
const clamp = (t, duration) => Math.max(0, Math.min(1, t / duration));

export function createCanvasFeedback(flags, motion) {
  const moves = [];
  const pool = Array.from({ length: particles }, () => ({ until: 0 }));
  const labelSlots = Array.from({ length: maxMoves }, () => [null, null, null]);
  let labelCursor = 0;
  let cursor = 0;
  let themed;

  function reset() {
    moves.length = 0;
    for (const entry of pool) entry.until = 0;
    themed = undefined;
  }

  function placement(previous, next, slot, x, y, profile, colors, now, width) {
    if (motion.matches || !previous) return;
    const shape = SHAPES[previous.hand[slot]];
    const placed = placementIndices(shape, x, y);
    const lineCount = next.rows.length + next.columns.length;
    const sources = lineCount ? next.cleared : placed;
    const clearedColors = sources.map(index => SHAPES[previous.board[index] ?? previous.hand[slot]].color);
    const combo = next.game.combo > previous.combo;
    const { fullBoardClear: all } = next;
    const source = sources[Math.floor(sources.length / 2)];
    const counts = all ? 18 : lineCount ? Math.min(12, 5 + lineCount * 3) : 3;
    const clearMs = lineCount > 1 ? MOTION.multiClear : MOTION.singleClear;
    const banner = all ? "ALL CLEAR" : combo ? next.game.combo >= 7 ? "Amazing!" : "Nice!" : "";
    const detail = all ? `+${next.bonus} bonus · ${MATERIALS[next.game.material].name}` : `Combo ×${next.game.combo}`;
    const labels = labelSlots[labelCursor++ % maxMoves];
    if (!flags.score) labels[0] = label(labels[0], `+${next.points}`, "#fff", 16);
    if (!flags.clears && banner) {
      labels[1] = label(labels[1], banner, "#fff6bc", Math.max(20, width * .085));
      labels[2] = label(labels[2], detail, "#fff", Math.max(12, width * .043));
    }
    moves.push({ now, placed, cleared: lineCount ? sources : [], clearedColors, profile, colors, clearMs, source,
      banner, labels, all, gem: next.gemsCollected ?? [],
      duration: all ? MOTION.allClear : banner ? MOTION.combo : MOTION.floatingScore });
    if (moves.length > maxMoves) moves.shift();
    if (all && !flags.transitions) themed = { color: colors["--board"], now };
    burst(sources, clearedColors, counts, now, all);
  }

  function burst(sources, colors, count, now, confetti) {
    if (flags.particles || motion.matches) return;
    const liveLimit = Math.min(pool.length, Math.round((flags.particleLimit ?? pool.length)));
    const intensity = flags.particleIntensity ?? 1;
    const budget = Math.min(liveLimit, Math.round(count * intensity));
    const lifespan = confetti ? 580 : 290;
    for (let i = 0; i < budget; i++) {
      const particle = pool[cursor % liveLimit];
      cursor = (cursor + 1) % liveLimit;
      const angle = i * 2.4;
      const distance = (confetti ? 43 : 13) + i % 6 * (confetti ? 7 : 5);
      particle.index = sources[i % sources.length];
      particle.color = "--" + colors[i % colors.length];
      particle.started = now;
      particle.until = now + lifespan;
      particle.dx = Math.cos(angle) * distance;
      particle.dy = Math.sin(angle) * distance;
      particle.size = confetti ? 6 : 4;
    }
  }

  function draw(pen, grid, colors, now, tile) {
    const { stepX, stepY, unitX, unitY, width, height } = grid;
    if (themed) {
      const p = clamp(now - themed.now, 350);
      pen.globalAlpha = (1 - p) * .28;
      pen.fillStyle = themed.color;
      pen.fillRect(0, 0, width, height);
      if (p === 1) themed = undefined;
    }
    for (const move of moves) {
      const elapsed = now - move.now;
      if (!flags.interface && elapsed < MOTION.placement) {
        const p = clamp(elapsed, MOTION.placement);
        pen.globalAlpha = (1 - p) * .32;
        pen.fillStyle = "#fff8cf";
        for (const i of move.placed) pen.fillRect(xAt(i, stepX) + 2, yAt(i, stepY) + 2, unitX - 4, unitY - 4);
      }
      if (!flags.clears && elapsed < move.clearMs) {
        const p = clamp(elapsed, move.clearMs);
        if (!flags.overlays && move.all) {
          pen.globalAlpha = (1 - p) * .28;
          pen.fillStyle = colors["--clear-glow"];
          pen.fillRect(0, 0, width, height);
        }
        const size = 1 - .60 * p;
        pen.globalAlpha = 1 - p;
        for (let j = 0; j < move.cleared.length; j++) {
          const i = move.cleared[j];
          tile(move.profile, move.colors, move.clearedColors[j], xAt(i, stepX) + unitX * (1 - size) / 2,
            yAt(i, stepY) + unitY * (1 - size) / 2, unitX * size, unitY * size);
        }
      }
      if (!flags.interface && move.gem.length) {
        const p = clamp(elapsed, 350);
        pen.fillStyle = "#e2feff";
        pen.globalAlpha = 1 - p;
        for (const i of move.gem) pen.fillRect(xAt(i, stepX) + unitX / 2, yAt(i, stepY) + unitY / 2 - 25 * p, 6, 6);
      }
    }
    if (!flags.particles) {
      for (const p of pool) {
        if (p.until <= now) continue;
        const phase = clamp(now - p.started, p.until - p.started);
        pen.globalAlpha = 1 - phase;
        pen.fillStyle = colors[p.color] ?? colors["--particle"];
        pen.fillRect(xAt(p.index, stepX) + unitX / 2 + p.dx * phase, yAt(p.index, stepY) + unitY / 2 + p.dy * phase, p.size, p.size);
      }
    }
    const latest = moves.at(-1);
    if (latest) {
      const elapsed = now - latest.now;
      const allClear = moves.findLast(move => move.all && now - move.now < move.duration);
      const banner = allClear ?? latest;
      if (!flags.score && elapsed < MOTION.floatingScore) {
        const p = clamp(elapsed, MOTION.floatingScore);
        drawLabel(pen, latest.labels[0], latest.all ? width / 2 : xAt(latest.source, stepX) + unitX / 2,
          Math.max(21, yAt(latest.source, stepY) + unitY / 2 - 30 * p), 1 - p);
      }
      if (!flags.clears && banner.banner && now - banner.now < banner.duration) {
        const opacity = Math.min(1, (1 - clamp(now - banner.now, banner.duration)) * 2.8);
        drawLabel(pen, banner.labels[1], width / 2, height * .21, opacity);
        drawLabel(pen, banner.labels[2], width / 2, height * .29, opacity);
      }
    }
    pen.globalAlpha = 1;
    while (moves.length && now - moves[0].now >= moves[0].duration) moves.shift();
    return moves.length > 0 || Boolean(themed) || particleCount(now) > 0;
  }

  function particleCount(now) {
    let count = 0;
    for (const particle of pool) if (particle.until > now) count++;
    return count;
  }

  function dispose() {
    reset();
    for (const labels of labelSlots) {
      for (const layer of labels) if (layer) layer.canvas.width = layer.canvas.height = 1;
    }
  }

  return { reset, dispose, placement, draw, particleCount };
}

function label(layer, message, color, size) {
  if (!layer) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    layer = { canvas, pen: canvas.getContext("2d") };
  }
  const { canvas, pen } = layer;
  if (!pen) return null;
  const font = `900 ${Math.round(size)}px system-ui, sans-serif`;
  pen.font = font;
  const width = Math.ceil(pen.measureText(message).width) + 8;
  const height = Math.ceil(size * 1.5);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  pen.clearRect(0, 0, width, height);
  pen.font = font;
  pen.textAlign = "center";
  pen.lineWidth = 3;
  pen.strokeStyle = "#1c2345";
  pen.strokeText(message, width / 2, height * .72);
  pen.fillStyle = color;
  pen.fillText(message, width / 2, height * .72);
  return layer;
}

function drawLabel(pen, layer, x, y, opacity) {
  if (!layer) return;
  pen.globalAlpha = opacity;
  const { canvas } = layer;
  pen.drawImage(canvas, Math.round(x - canvas.width / 2), Math.round(y - canvas.height * .72));
}
