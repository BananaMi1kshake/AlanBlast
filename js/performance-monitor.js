const limit = 720;
const displayPeriod = 500;
const metrics = ["frame", "pointer", "release", "drag", "preview", "placement", "render", "save", "storage", "worker", "refill", "canvasPaint", "canvasPreview"];
const thresholds = [16.7, 20, 33.3, 50];

function ring(capacity) {
  const values = [];
  let next = 0;
  return {
    push(value) {
      values[next] = value;
      next = (next + 1) % capacity;
    },
    read: () => values.length < capacity ? values.slice() : values.slice(next).concat(values.slice(0, next)),
  };
}

export function timingStats(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = p => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(2));
  return { n: values.length, p50: at(.5), p95: at(.95), p99: at(.99), max: at(1) };
}

export function createPerformanceMonitor(page = window) {
  const { performance: clock, document: doc } = page;
  const start = clock.now();
  const samples = Object.fromEntries(metrics.map(name => [name, ring(limit)]));
  const frameCounts = thresholds.map(() => 0);
  const events = ring(64);
  let previous, latestPointer, latestRelease, animation;
  let lastDisplay = start;
  let currentFps = null;
  let recentFrames = 0;
  let recentMs = 0;
  let frameTotal = 0;
  let pointerEvents = 0;
  let longest = 0;
  let particlePeak = 0;
  let active = true;
  let watch;

  function put(name, elapsed) {
    if (active && Number.isFinite(elapsed) && elapsed >= 0) samples[name].push(elapsed);
  }

  function event(type, details) {
    if (active) events.push({ type, atMs: Math.round(clock.now() - start), ...(details && { details }) });
  }

  function snapshot() {
    const frames = samples.frame.read();
    const total = frames.reduce((sum, ms) => sum + ms, 0);
    const timings = Object.fromEntries(metrics.map(name => [name, timingStats(name === "frame" ? frames : samples[name].read())]));
    return {
      measuredMs: Math.round(clock.now() - start), sampleLimit: limit,
      fps: { current: currentFps, rolling: total ? Math.round(1000 * frames.length / total) : null },
      timings, frameTotal, pointerEvents, worstFrameMs: frameTotal ? Number(longest.toFixed(2)) : null,
      framesOverMs: Object.fromEntries(thresholds.map((ms, i) => [ms, frameCounts[i]])),
      recentFrameMs: frames.slice(-72).map(ms => Number(ms.toFixed(2))),
      peakParticles: particlePeak, events: events.read(),
    };
  }

  function frame(time) {
    if (previous !== undefined && time > previous) {
      const duration = time - previous;
      put("frame", duration);
      thresholds.forEach((threshold, i) => { if (duration > threshold) frameCounts[i]++; });
      frameTotal++;
      recentFrames++;
      recentMs += duration;
      longest = Math.max(longest, duration);
    }
    if (latestPointer !== undefined) {
      put("pointer", Math.max(0, clock.now() - latestPointer));
      latestPointer = undefined;
    }
    if (latestRelease !== undefined) {
      put("release", Math.max(0, clock.now() - latestRelease));
      latestRelease = undefined;
    }
    previous = time;
    if (time - lastDisplay >= displayPeriod) {
      currentFps = recentMs ? Math.round(1000 * recentFrames / recentMs) : null;
      recentFrames = recentMs = 0;
      lastDisplay = time;
      if (watch) watch(snapshot());
    }
    animation = page.requestAnimationFrame(frame);
  }

  function visibility() {
    page.cancelAnimationFrame(animation);
    previous = latestPointer = latestRelease = undefined;
    recentFrames = recentMs = 0;
    currentFps = null;
    lastDisplay = clock.now();
    event(doc.hidden ? "hidden" : "visible");
    if (!doc.hidden) animation = page.requestAnimationFrame(frame);
  }

  doc.addEventListener("visibilitychange", visibility);
  if (!doc.hidden) animation = page.requestAnimationFrame(frame);
  function normalizePointerTime(stamp) {
    const time = stamp > clock.timeOrigin ? stamp - clock.timeOrigin : stamp;
    return !doc.hidden && Number.isFinite(time) && time > 0 && time <= clock.now() ? time : undefined;
  }

  return {
    start: () => clock.now(),
    finish(name, began) {
      if (!active || began === undefined) return;
      const elapsed = clock.now() - began;
      put(name, elapsed);
      return Number(elapsed.toFixed(2));
    },
    pointer(eventTime) {
      if (!active || doc.hidden) return;
      pointerEvents++;
      latestPointer ??= normalizePointerTime(eventTime);
    },
    release(stamp) { if (active) latestRelease ??= normalizePointerTime(stamp); },
    particles(count) { particlePeak = Math.max(particlePeak, count); },
    event, snapshot,
    watch(callback) { watch = callback; },
    stop() {
      active = false;
      page.cancelAnimationFrame(animation);
      doc.removeEventListener("visibilitychange", visibility);
      watch = undefined;
      return snapshot();
    },
  };
}
