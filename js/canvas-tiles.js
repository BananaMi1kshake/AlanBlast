import { MATERIALS, PALETTES } from "./themes.js";

export const TILE_SIZE = 64;
export const TILE_GUTTER = 2;
export const TILE_STRIDE = TILE_SIZE + 2 * TILE_GUTTER;
export const TILE_COLORS = Object.freeze(["empty", "mint", "sky", "sun", "coral", "lilac"]);
export const TILE_PALETTES = Object.freeze([...Object.keys(PALETTES), "classic-warm"]);

export function atlasUrl(material) {
  return Object.hasOwn(MATERIALS, material) ? new URL(`../assets/game-tiles/${material}.webp`, import.meta.url) : null;
}

export function createTileCache(invalidate) {
  const entries = new Map();
  let disposed = false;

  function get(material) {
    const existing = entries.get(material);
    if (existing) {
      entries.delete(material);
      entries.set(material, existing);
      return existing.image;
    }
    const url = atlasUrl(material);
    if (!url || disposed) return null;
    const sprite = new Image();
    const entry = { image: null, sprite };
    entries.set(material, entry);
    if (entries.size > 2) {
      const oldest = entries.keys().next().value;
      entries.get(oldest).sprite.onload = null;
      entries.delete(oldest);
    }
    sprite.onload = () => {
      if (disposed || !entries.has(material)) return;
      entry.image = sprite;
      invalidate();
    };
    sprite.src = url.href;
    return null;
  }

  return {
    get,
    peek(material) { return entries.get(material)?.image; },
    dispose() {
      disposed = true;
      for (const { sprite } of entries.values()) sprite.onload = null;
      entries.clear();
    },
  };
}

export function paintTile(pen, atlas, palette, colors, color, x, y, width, height, styled = true) {
  if (atlas) {
    const column = TILE_COLORS.indexOf(color);
    const row = TILE_PALETTES.indexOf(palette);
    pen.drawImage(atlas, column * TILE_STRIDE + TILE_GUTTER, row * TILE_STRIDE + TILE_GUTTER, TILE_SIZE, TILE_SIZE, x, y, width, height);
    return;
  }
  pen.fillStyle = colors[color === "empty" ? "--cell" : `--${color}`] || "#7b9ccd";
  const inset = Math.max(.55, Math.min(width, height) * .12);
  pen.fillRect(x, y, width, height);
  if (color === "empty" || !styled) return;
  pen.fillStyle = "#ffffff54";
  pen.fillRect(x, y, width, inset);
  pen.fillStyle = "#0e173756";
  pen.fillRect(x, y + height - inset, width, inset);
}
