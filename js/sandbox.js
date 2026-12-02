export function memoryStorage() {
  const data = new Map();
  return {
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); },
  };
}

export function isLoopback(host) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(host);
}

// Only the loopback developer iframe can request preview data.
export function previewStorage() {
  if (typeof window === "undefined" || window.parent === window || !isLoopback(location.hostname)
    || !new URLSearchParams(location.search).has("preview")) return undefined;
  return memoryStorage();
}

export function isPerformanceFrame(child, parent) {
  const play = new URL(child);
  const lab = new URL(parent);
  return play.searchParams.get("lab") === "performance"
    && play.pathname === new URL("./play.html", play).pathname
    && (play.protocol === "https:" || isLoopback(play.hostname))
    && lab.origin === play.origin
    && lab.pathname === new URL("./tools/performance-lab.html", play).pathname;
}

export function isGenerationFrame(child, parent) {
  const play = new URL(child);
  const lab = new URL(parent);
  return play.searchParams.get("lab") === "generation"
    && play.pathname === new URL("./play.html", play).pathname
    && (play.protocol === "https:" || isLoopback(play.hostname))
    && lab.origin === play.origin
    && lab.pathname === new URL("./tools/gameplay-lab.html", play).pathname;
}
