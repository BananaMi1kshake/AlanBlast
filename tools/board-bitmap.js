import { SHAPES, SIZE } from "../js/pieces.js";
import { readBoardGeometry } from "../js/geometry.js";
import { PREVIEW } from "../js/preview-state.js";

const COLORS = ["mint", "sky", "sun", "coral", "lilac"];
const STYLE_KEYS = ["background-image", "background-color", "background-size", "background-position",
  "background-repeat", "background-blend-mode", "border-radius", "box-shadow", "border"];
const textureData = new Map();

async function relativeTexture(uri, base) {
  const url = new URL(uri, base);
  if (url.origin !== new URL(base).origin) throw Error("Bitmap textures must be same-origin.");
  if (!textureData.has(url.href)) {
    textureData.set(url.href, fetch(url).then(async response => {
      if (!response.ok) throw Error("Texture is unavailable.");
      const blob = await response.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }).catch(error => { textureData.delete(url.href); throw error; }));
  }
  return textureData.get(url.href);
}

async function sprite(properties, width, height, dpr, base) {
  const imageValue = properties["background-image"];
  for (const match of imageValue.matchAll(/url\(["']?([^"')]+)["']?\)/g)) {
    const uri = await relativeTexture(match[1], base);
    properties["background-image"] = properties["background-image"].replace(match[0], `url("${uri}")`);
  }
  const node = document.createElement("div");
  Object.assign(node.style, { width: `${width}px`, height: `${height}px`, boxSizing: "border-box" });
  for (const [key, value] of Object.entries(properties)) node.style.setProperty(key, value);
  node.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  const xml = new XMLSerializer().serializeToString(node);
  const image = new Image();
  image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(width * dpr)}" height="${Math.ceil(height * dpr)}" viewBox="0 0 ${width} ${height}"><foreignObject width="${width}" height="${height}">${xml}</foreignObject></svg>`,
  );
  await image.decode();
  return image;
}

export function makeBoardBitmap(realm, status) {
  const doc = realm.document;
  const board = doc.querySelector("#board");
  const canvas = doc.createElement("canvas");
  const backdrop = doc.createElement("canvas");
  const probe = doc.createElement("div");
  probe.className = "cell lab-sprite-probe";
  probe.setAttribute("aria-hidden", "true");
  canvas.className = "lab-board-bitmap";
  canvas.setAttribute("aria-hidden", "true");
  board.append(canvas, probe);
  const display = canvas.getContext("2d");
  const background = backdrop.getContext("2d");
  const flags = new Uint8Array(SIZE ** 2);
  let paint, grid, current, palette, previewColor;
  let generation = 0;

  function drawPreviews() {
    if (!paint) return;
    display.clearRect(0, 0, grid.width, grid.height);
    display.drawImage(backdrop, 0, 0, grid.width, grid.height);
    for (let i = 0; i < flags.length; i++) {
      if (!flags[i]) continue;
      const x = i % SIZE * grid.stepX;
      const y = Math.floor(i / SIZE) * grid.stepY;
      const mask = flags[i];
      if (mask & PREVIEW.valid && previewColor) {
        const opacity = Number(board.style.getPropertyValue("--preview-opacity")) || .55;
        display.globalAlpha = mask & PREVIEW.line ? Math.min(.95, opacity + .21) : opacity;
        display.drawImage(paint[previewColor], x, y, grid.unitX, grid.unitY);
        display.globalAlpha = 1;
      }
      if (mask & PREVIEW.invalid) {
        display.fillStyle = "#a431437d";
        display.fillRect(x, y, grid.unitX, grid.unitY);
      }
      display.lineWidth = 2;
      display.strokeStyle = mask & PREVIEW.line ? "#fff8b9" : mask & PREVIEW.invalid ? "#ffc2c2" : "#fff";
      display.strokeRect(x + 1, y + 1, grid.unitX - 2, grid.unitY - 2);
      if (mask & PREVIEW.assist) {
        display.strokeStyle = "#fff1b8";
        display.strokeRect(x + 3, y + 3, grid.unitX - 6, grid.unitY - 6);
      }
    }
  }

  function drawBoard() {
    if (!paint || !current) return;
    background.clearRect(0, 0, grid.width, grid.height);
    current.board.forEach((id, i) => {
      const color = SHAPES[id]?.color ?? "empty";
      background.drawImage(paint[color], i % SIZE * grid.stepX, Math.floor(i / SIZE) * grid.stepY, grid.unitX, grid.unitY);
    });
    drawPreviews();
  }

  async function prepare() {
    const token = ++generation;
    paint = undefined;
    board.classList.remove("lab-bitmap-ready");
    const geometry = readBoardGeometry(board);
    grid = { ...geometry, width: SIZE * geometry.stepX - geometry.gapX, height: geometry.bottom - geometry.top };
    const dpr = Math.min(2, Math.max(1, realm.devicePixelRatio));
    if (!grid.width || !grid.height) return;
    for (const [surface, pen] of [[canvas, display], [backdrop, background]]) {
      surface.width = Math.ceil(grid.width * dpr);
      surface.height = Math.ceil(grid.height * dpr);
      pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    try {
      const sheets = ["empty", ...COLORS].map(color => {
        if (color === "empty") delete probe.dataset.color;
        else probe.dataset.color = color;
        const computed = realm.getComputedStyle(probe);
        const properties = Object.fromEntries(STYLE_KEYS.map(name => [name, computed.getPropertyValue(name)]));
        return sprite(properties, grid.unitX, grid.unitY, dpr, realm.location.href).then(image => [color, image]);
      });
      const ready = Object.fromEntries(await Promise.all(sheets));
      if (token !== generation) return;
      paint = ready;
      drawBoard();
      board.classList.add("lab-bitmap-ready");
      status("Canvas board active");
    } catch (error) {
      if (token === generation) status(`Canvas unavailable · ${error.message}`);
    }
  }

  const observer = new realm.ResizeObserver(prepare);
  observer.observe(board);
  return {
    update(game) {
      current = game;
      const root = doc.documentElement.dataset;
      const key = `${root.palette}/${root.material}`;
      if (key !== palette) { palette = key; prepare(); }
      else drawBoard();
    },
    preview(next, color) {
      flags.set(next);
      previewColor = color;
      drawPreviews();
    },
    bytes: () => 4 * (canvas.width * canvas.height + backdrop.width * backdrop.height),
    destroy() {
      observer.disconnect();
      generation++;
      paint = undefined;
      canvas.remove();
      probe.remove();
      board.classList.remove("lab-bitmap-ready");
    },
  };
}
