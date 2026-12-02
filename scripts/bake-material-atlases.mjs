// Use the game's CSS with a transparent 64 px tile grid. The only output is
// checked-in WebP image data. Nothing in this script is required by the app.
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "./browser-playwright.mjs";
import { MATERIALS } from "../js/themes.js";
import { TILE_COLORS, TILE_SIZE, TILE_PALETTES, TILE_STRIDE, TILE_GUTTER } from "../js/canvas-tiles.js";

const root = process.argv[2];
if (!root) throw Error("Supply the URL of a local static server for this checkout.");
const output = new URL("../assets/game-tiles/", import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const width = TILE_COLORS.length * TILE_STRIDE;
  const height = TILE_PALETTES.length * TILE_STRIDE;
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(new URL("styles.css", root).href);
  for (const material of Object.keys(MATERIALS)) {
    const rows = TILE_PALETTES.map(id => {
      const warm = id === "classic-warm" && material === "classic";
      return `<div class="atlas-row${warm ? " atlas-warm" : ""}" data-material="${material}" data-palette="${id === "classic-warm" ? "mint" : id}">
      ${TILE_COLORS.map(color => `<div class="cell"${color !== "empty" ? ` data-color="${color}"` : ""}></div>`).join("")}
    </div>`;
    }).join("");
    await page.setContent(`<!DOCTYPE html>
      <link rel="stylesheet" href="themes.css"><link rel="stylesheet" href="materials.css"><link rel="stylesheet" href="styles.css">
      <style>body{margin:0;background:transparent}.atlas-row{display:flex}
      .atlas-row .cell{width:${TILE_SIZE}px;height:${TILE_SIZE}px;margin:${TILE_GUTTER}px}
      .atlas-warm { --cell:#563629; --mint:#58c674; --sky:#30afe3; --sun:#ffbf42; --coral:#f36754; --lilac:#bc81ec; }</style>${rows}`, { waitUntil: "networkidle" });
    const png = await page.screenshot({ omitBackground: true });
    const webp = await page.evaluate(async ({ png, width, height }) => {
      const image = new Image();
      image.src = "data:image/png;base64," + png;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", .93).split(",")[1];
    }, { png: png.toString("base64"), width, height });
    await writeFile(new URL(`${material}.webp`, output), Buffer.from(webp, "base64"));
  }
} finally {
  await browser.close();
}
