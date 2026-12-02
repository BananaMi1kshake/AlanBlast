export const GRAPHICS_KEY = "alanblox.graphics.v1";
export const GRAPHICS_MODES = Object.freeze({ auto: "Automatic", high: "High",
  standard: "Standard", light: "Lightweight", dom: "Compatibility (DOM)" });

const scaleCaps = { light: 1, standard: 1.5, high: 2, native: 4 };

export function graphicsScale(mode, native = 1, coarse = false) {
  const cap = scaleCaps[mode] ?? (coarse && mode === "auto" ? 1 : 1.5);
  return Math.min(cap, Math.max(1, Number.isFinite(native) ? native : 1));
}

export function loadGraphics(storage) {
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(GRAPHICS_KEY));
    return {
      graphics: Object.hasOwn(GRAPHICS_MODES, saved?.graphics) ? saved.graphics : "auto",
      assistance: saved?.assistance !== false,
    };
  } catch {
    return { graphics: "auto", assistance: true };
  }
}

export function bindGraphics(settings, changed, storage) {
  const quality = document.querySelector("#graphics-quality");
  const assistance = document.querySelector("#placement-assistance");
  if (!quality || !assistance) return;
  quality.value = settings.graphics;
  assistance.checked = settings.assistance;
  function update() {
    settings.graphics = quality.value;
    settings.assistance = assistance.checked;
    try { (storage ?? localStorage).setItem(GRAPHICS_KEY, JSON.stringify(settings)); } catch { /* Session choice still applies. */ }
    changed();
  }
  quality.addEventListener("change", update);
  assistance.addEventListener("change", update);
}
