import { MATERIALS, visualProfile } from "./themes.js";
import { placementIndices, readBoardGeometry } from "./geometry.js";
import { SHAPES, SIZE } from "./pieces.js";
import { MOTION } from "./motion.js";

function node(className, text) {
  const element = document.createElement("span");
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

const pop = [
  { transform: "scale(.72)", opacity: 0 },
  { transform: "scale(1.08)", opacity: 1, offset: .24 },
  { transform: "scale(1)", opacity: 1, offset: .65 },
  { transform: "scale(.97)", opacity: 0 },
];

export function createEffects(layer, cells, motion, flags = {}) {
  const live = new Map();
  const ghosts = new Map();
  const particles = new Set();
  const particlePool = [];
  const particleAnimations = new WeakMap();
  let particleLimit = MOTION.particleLimit;
  let intensity = 1;

  function remove(element) {
    live.get(element)?.cancel();
    live.delete(element);
    if (particles.delete(element)) particlePool.push(element);
    element.remove();
  }

  function play(element, frames, options) {
    layer.append(element);
    const timing = { easing: "ease-out", fill: "both", ...options };
    const particle = particles.has(element);
    let animation = particle && particleAnimations.get(element);
    if (animation) {
      animation.effect.setKeyframes(frames);
      animation.effect.updateTiming(timing);
      animation.play();
    } else {
      animation = element.animate(frames, timing);
      if (particle) particleAnimations.set(element, animation);
    }
    live.set(element, animation);
    animation.onfinish = () => { if (animation.playState === "finished") remove(element); };
  }

  function position(element, indices) {
    const x = indices.reduce((sum, i) => sum + i % SIZE, 0) / indices.length;
    const y = indices.reduce((sum, i) => sum + Math.floor(i / SIZE), 0) / indices.length;
    element.style.left = `${(x + .5) / SIZE * 100}%`;
    element.style.top = `${(y + .5) / SIZE * 100}%`;
  }

  function burst(indices, count, colors, duration, material, confetti = false) {
    if (flags.particles) return;
    const budget = Math.min(particleLimit, Math.round(count * intensity));
    for (let i = 0; i < budget; i++) {
      if (particles.size >= particleLimit) remove(particles.values().next().value);
      const particle = particlePool.pop() ?? node("fx-particle");
      particle.classList.toggle("confetti", confetti);
      particle.dataset.material = material;
      position(particle, [indices[i % indices.length]]);
      particle.style.backgroundColor = colors[i % colors.length];
      const angle = i * 2.4;
      const distance = ((confetti ? 45 : 14) + (i % 6) * (confetti ? 10 : 4)) * MATERIALS[material].spread;
      const x = Math.round(Math.cos(angle) * distance);
      const y = Math.round(Math.sin(angle) * distance + (confetti ? 20 : 0));
      particles.add(particle);
      play(particle, [
        { transform: "translate(-50%, -50%) scale(.65)", opacity: 1 },
        { transform: `translate(${x}px, ${y}px) rotate(${i * 29}deg) scale(.55)`, opacity: 0 },
      ], { duration, delay: confetti ? i % 6 * 14 : 0 });
    }
  }

  const snaps = new Map();

  function placement(previous, result, slot, x, y, paint) {
    if (motion.matches) return;
    const id = previous.hand[slot];
    const { material } = visualProfile(previous);
    const profile = MATERIALS[material];
    const parts = placementIndices(SHAPES[id], x, y);
    const colorAt = index => paint[`--${SHAPES[previous.board[index] ?? id].color}`];

    for (const i of parts) {
      if (ghosts.has(i)) remove(ghosts.get(i));
      ghosts.delete(i);
      snaps.get(i)?.cancel();
      if (result.game.board[i] === null || flags.interface) continue;
      const snap = cells[i].animate([
        { transform: `scale(${profile.impact.join(",")})` },
        { transform: `scale(${profile.rebound.join(",")})`, offset: .56 },
        { transform: "scale(1)" },
      ], { duration: MOTION.placement, easing: "ease-out" });
      snaps.set(i, snap);
      snap.onfinish = () => snaps.delete(i);
    }

    const lines = result.rows.length + result.columns.length;
    const duration = lines > 1 ? MOTION.multiClear : MOTION.singleClear;
    if (lines) {
      if (!flags.clears) {
        const wave = node(result.fullBoardClear ? "fx-wave all" : "fx-wave");
        wave.dataset.material = material;
        play(wave, [
          { opacity: result.fullBoardClear ? .9 : Math.min(.7, .38 + lines * .1), transform: "scale(.8)" },
          { opacity: 0, transform: "scale(1.06)" },
        ], { duration: result.fullBoardClear ? MOTION.theme : duration });
        for (const i of result.cleared) {
          if (ghosts.has(i)) remove(ghosts.get(i));
          snaps.get(i)?.cancel();
          snaps.delete(i);
          const ghost = node("fx-cleared");
          ghost.dataset.material = material;
          ghost.style.gridArea = `${Math.floor(i / SIZE) + 1} / ${i % SIZE + 1}`;
          ghost.style.setProperty("--block", colorAt(i));
          ghosts.set(i, ghost);
          const delay = (i % SIZE + Math.floor(i / SIZE)) * duration * .022;
          play(ghost, [
            { transform: "scale(1)", opacity: 1 },
            { transform: "scale(1.04)", opacity: 1, offset: .24 },
            { transform: profile.dissolve, opacity: 0 },
          ], { duration: duration * .68, delay });
          live.get(ghost).onfinish = () => { ghosts.delete(i); remove(ghost); };
        }
      }
      const sources = result.fullBoardClear
        ? Array.from({ length: SIZE ** 2 }, (_, index) => index)
        : result.cleared;
      const burstColors = result.fullBoardClear
        ? ["mint", "sky", "sun", "coral", "lilac", "particle"].map(key => paint[`--${key}`])
        : result.cleared.map(colorAt);
      const count = result.fullBoardClear ? 24 : Math.min(16, 5 + lines * 3 + Math.min(4, result.game.combo));
      burst(sources, count, burstColors, result.fullBoardClear ? MOTION.allClear * .82 : duration + 140,
        material, result.fullBoardClear);
    } else {
      burst(parts, Math.min(4, parts.length + 1), [colorAt(parts[0]), paint["--particle"]], MOTION.placement + 110, material);
    }

    if (!flags.score) {
      // Keep an all-clear total visible if the next piece lands during the celebration.
      for (const label of layer.querySelectorAll(result.fullBoardClear ? ".fx-score" : ".fx-score:not(.full-total)")) remove(label);
      const score = node(result.fullBoardClear ? "fx-score full-total" : "fx-score", `+${result.points}`);
      if (!result.fullBoardClear) position(score, lines ? result.cleared : parts);
      play(score, [
        { transform: "translate(-50%, 0) scale(.92)", opacity: 0 },
        { transform: "translate(-50%, -20px) scale(1)", opacity: 1, offset: .24 },
        { transform: "translate(-50%, -44px)", opacity: 0 },
      ], { duration: MOTION.floatingScore });
    }

    const combo = result.game.combo;
    if (!flags.clears && (result.fullBoardClear || (combo > previous.combo && !layer.querySelector(".fx-banner.all-clear")))) {
      for (const label of layer.querySelectorAll(".fx-banner")) remove(label);
      const message = result.fullBoardClear ? "ALL CLEAR"
        : combo >= 10 ? "Incredible" : combo >= 7 ? "Amazing" : combo >= 4 ? "Great" : "Nice";
      const banner = node("fx-banner");
      banner.dataset.intensity = result.fullBoardClear || combo >= 7 ? "high" : "normal";
      banner.classList.toggle("all-clear", result.fullBoardClear);
      banner.append(node("fx-title", message), node("fx-detail", result.fullBoardClear
        ? `+${result.bonus} bonus` : `Combo ×${combo}`));
      if (result.fullBoardClear && result.game.material !== material) {
        banner.append(node("fx-material", MATERIALS[result.game.material].name));
      }
      play(banner, pop, { duration: result.fullBoardClear ? MOTION.allClear : MOTION.combo });
      if (result.fullBoardClear) {
        banner.lastElementChild.animate([
          { transform: "translateY(6px)", opacity: 0 },
          { transform: "translateY(0)", opacity: 1 },
        ], { duration: MOTION.placement * 2, delay: MOTION.placement, fill: "both" });
      }
    }
  }

  function collectGems(indices, target) {
    if (motion.matches || flags.interface || !indices?.length || !target) return;
    const destination = target.getBoundingClientRect();
    const bounds = layer.getBoundingClientRect();
    const grid = readBoardGeometry(cells[0].closest(".board"));
    for (const index of indices) {
      const gem = node("flying-gem");
      const x = grid.left + (index % SIZE) * grid.stepX + grid.unitX / 2;
      const y = grid.top + Math.floor(index / SIZE) * grid.stepY + grid.unitY / 2;
      gem.style.left = `${x - bounds.left}px`;
      gem.style.top = `${y - bounds.top}px`;
      const dx = destination.left + destination.width / 2 - x;
      const dy = destination.top + destination.height / 2 - y;
      play(gem, [
        { transform: "translate(-50%, -50%) scale(.75)", opacity: 1 },
        { transform: "translate(-50%, -85%) scale(1.2)", opacity: 1, offset: .2 },
        { transform: `translate(${dx}px, ${dy}px) scale(.4)`, opacity: 0 },
      ], { duration: MOTION.floatingScore });
    }
  }

  function celebrate(game, paint) {
    if (motion.matches) return;
    const { material } = visualProfile(game);
    const colors = ["mint", "sun", "clear-glow"].map(key => paint[`--${key}`]);
    burst([10, 13, 25, 30, 49, 54], 18, colors, MOTION.combo, material, true);
  }

  function reset() {
    for (const element of live.keys()) remove(element);
    for (const animation of snaps.values()) animation.cancel();
    snaps.clear();
    ghosts.clear();
  }

  motion.addEventListener("change", () => { if (motion.matches) reset(); });
  function configure(options = {}) {
    const limit = options.particleLimit;
    const strength = options.intensity;
    if (Number.isFinite(limit)) particleLimit = Math.min(48, Math.max(0, Math.round(limit)));
    if (Number.isFinite(strength)) intensity = Math.min(2, Math.max(0, strength));
    while (particles.size > particleLimit) remove(particles.values().next().value);
    return { particleLimit, intensity };
  }

  return { placement, collectGems, celebrate, reset, configure, particleCount: () => particles.size };
}
