// Keep Canvas palette reads synchronized with the canonical CSS without layout reads.
import { readFile, writeFile } from "node:fs/promises";
import { PALETTES } from "../js/themes.js";

const css = await readFile(new URL("../themes.css", import.meta.url), "utf8");
const keys = ["chrome", "board", "cell", "mint", "sky", "sun", "coral", "lilac", "particle", "clear-glow"];
function colors(block) {
  return Object.fromEntries(keys.map(key => {
    const color = block.match(new RegExp(`--${key}:\\s*(#[0-9a-f]+);`, "i"))?.[1];
    if (!color) throw Error("Missing Canvas palette token " + key);
    return ["--" + key, color];
  }));
}
const entries = Object.fromEntries(Object.keys(PALETTES).map(id => [
  id, colors(css.match(new RegExp(`\\[data-palette="${id}"\\]\\s*\\{([^}]+)\\}`))[1]),
]));
entries["classic-warm"] = colors(css.slice(css.lastIndexOf('[data-material="classic"] {')));
entries["classic-warm"]["--clear-glow"] = "#fff";
const header = "// Generated from themes.css by scripts/bake-canvas-colors.mjs.\n";
await writeFile(new URL("../js/canvas-colors.js", import.meta.url),
  header + "export const CANVAS_COLORS = " + JSON.stringify(entries, null, 2) + ";\n");
