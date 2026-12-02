import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const baseline = process.argv.includes("--baseline");
const project = resolve(process.env.ALANBLOX_ROOT ?? fileURLToPath(new URL("../", import.meta.url)));
const captures = process.env.ALANBLOX_CAPTURES;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
const prefix = "/AlanBlast/";
const updateRevision = "fedcba9876543210";
let offerUpdate = false;
const server = createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  const file = resolve(project, path.slice(prefix.length) || "index.html");
  if (!path.startsWith(prefix) || !file.startsWith(project + sep)) {
    response.writeHead(404).end();
    return;
  }
  try {
    let data = await readFile(file);
    if (offerUpdate && path === prefix + "sw.js") {
      data = data.toString().replace('${prefix}23', '${prefix}24');
    }
    if (offerUpdate && path === prefix + "js/build-info.js") {
      data = data.toString().replace(/BUILD_COMMIT = "[^"]+"/, `BUILD_COMMIT = "${updateRevision}"`);
    }
    response.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" }).end(data);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const home = `http://127.0.0.1:${server.address().port}${prefix}`;
const profile = await mkdtemp(join(tmpdir(), "alanblox-input-"));
const browser = spawn(
  process.env.CHROMIUM ?? "chromium",
  [
    "--headless",
    "--disable-dev-shm-usage",
    "--no-proxy-server",
    "--remote-debugging-port=0",
    ...(process.env.CHROMIUM_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);
let launchError;
browser.on("error", (error) => {
  launchError = error;
});
let socket;
try {
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    if (launchError) throw launchError;
    if (browser.exitCode !== null) throw Error("Chromium quit before opening its debugger.");
    port = (await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "")).split("\n")[0];
    if (!port) await pause(50);
  }
  if (!port) throw Error("Could not start the Chromium debugger.");
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  if (captures) await mkdir(captures, { recursive: true });
  await verify(socket);
} finally {
  socket?.close();
  if (browser.pid) {
    browser.kill();
    if (browser.exitCode === null && browser.signalCode === null) {
      await new Promise((resolve) => browser.once("exit", resolve));
    }
  }
  server.closeAllConnections();
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}

async function verify(socket) {
  const pending = new Map();
  const errors = [];
  let serial = 0;
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(Error(message.error.message));
    else request.resolve(message.result);
  });
  function send(method, params = {}) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const reply = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (reply.exceptionDetails)
      throw Error(reply.exceptionDetails.exception?.description ?? reply.exceptionDetails.text);
    return reply.result.value;
  }
  async function until(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression).catch(() => false)) return;
      await pause(50);
    }
    throw Error("Timed out: " + expression);
  }
  const save = "alanblox.save.v1";
  const fixture = {
    game: { board: Array(64).fill(null), hand: [0, 1, 2], bag: [3, 4, 5], score: 0 },
    highScore: 0,
  };
  async function loadFixture(value) {
    await evaluate(`localStorage.setItem(${JSON.stringify(save)}, ${JSON.stringify(JSON.stringify(value))});
      document.querySelector("#board").dataset.loading = "true"`);
    await send("Page.reload");
    await until(
      'document.querySelectorAll(".cell").length === 64 && !document.querySelector("#board").dataset.loading',
    );
  }
  const mouse = (type, point, buttons) =>
    send("Input.dispatchMouseEvent", { type, ...point, button: "left", buttons, clickCount: 1 });
  const touch = (type, point) =>
    send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
  async function key(name) {
    const keyCodes = { Enter: 13, ArrowRight: 39 };
    const event = { key: name, code: name, windowsVirtualKeyCode: keyCodes[name] };
    await send("Input.dispatchKeyEvent", {
      type: name === "Enter" ? "keyDown" : "rawKeyDown",
      text: name === "Enter" ? "\r" : "",
      ...event,
    });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  }
  const click = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const scene = (path) => send("Page.navigate", { url: home + path });
  const score = (number) => `document.querySelector("#score")?.getAttribute("aria-label")==="${number}"`;
  const enabled = 'document.querySelectorAll("#tray button:enabled .piece").length === 3';
  async function device(width, height, mobile) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile, maxTouchPoints: mobile ? 2 : 1 });
  }
  async function picture(name) {
    if (!captures) return;
    const result = await send("Page.captureScreenshot", { format: "png" });
    await writeFile(
      join(captures, `${baseline ? "before" : "after"}-${name}.png`),
      Buffer.from(result.data, "base64"),
    );
  }
  const gameData = (key) => evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(key)}))`);
  const geometryDetail = (slot = 0) =>
    evaluate(`(()=>{const r=document.querySelector("#board").getBoundingClientRect(), c=document.querySelector('[data-index="0"]').getBoundingClientRect(), n=document.querySelector('[data-index="8"]').getBoundingClientRect(), piece=document.querySelector('[data-slot="${slot}"] .piece').getBoundingClientRect();return {
    left:r.left,top:r.top,bottom:r.bottom,width:r.width,height:r.height,unit:c.width,pitch:n.top-c.top,px:piece.x+piece.width/2,py:piece.y+piece.height/2,
    safe:parseFloat(getComputedStyle(document.querySelector(".game-shell")).paddingBottom),vv:visualViewport.height
  };})()`);
  const visibleGhost = 'document.querySelector(".floating")';
  const midTouch = async (point, id = 1) =>
    send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, id }] });
  const touchAt = async (point, id = 1) =>
    send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...point, id }] });
  const endTouch = async () => touch("touchEnd");
  const targets = (g, x, y, height = 1, width = 1) => ({
    x: g.left + x * g.pitch + (g.unit + (width - 1) * g.pitch) / 2,
    y:
      g.top +
      y * g.pitch +
      g.unit +
      (height - 1) * g.pitch +
      Math.max(0, Math.min(g.pitch * 1.15, g.vv - g.safe - g.bottom - 4)),
  });
  async function swipe(x, y, to) {
    await touchAt({ x, y });
    for (let i = 1; i <= 8; i++) await midTouch({ x, y: y + ((to - y) * i) / 8 });
    await endTouch();
    await new Promise((r) => setTimeout(r, 150));
  }
  async function scrollSnapshot() {
    return evaluate(
      `(()=>{ const root=document.scrollingElement, b=document.querySelector(".board-frame").getBoundingClientRect(),t=document.querySelector("#tray").getBoundingClientRect(), s=document.querySelector(".game-shell").getBoundingClientRect(); return {x:scrollX,y:scrollY,maxX:root.scrollWidth-root.clientWidth,maxY:root.scrollHeight-root.clientHeight,trayTop:t.top,trayBottom:t.bottom,boardBottom:b.bottom,boardWidth:b.width,boardHeight:b.height,visible:visualViewport.height, playfield:s.height};})()`,
    );
  }
  const reset = () => loadFixture(fixture);
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  const width = 390,
    height = 844;
  await device(width, height, true);
  await scene("play.html?mode=random");
  await until(enabled);
  await reset();
  const g = await geometryDetail();
  let picked = targets(g, 3, 3);
  if (baseline) picked = { x: g.left + 3 * g.pitch + g.unit / 2, y: g.top + 3 * g.pitch + g.unit / 2 + 56 };
  await touchAt({ x: g.px, y: g.py });
  await midTouch(picked);
  await until(visibleGhost);
  await new Promise((r) => setTimeout(r, 160));
  const sequence = [];
  for (let i = 0; i < 4; i++) {
    await midTouch({ ...picked, x: picked.x + i * g.pitch * 0.24 });
    await new Promise((r) => setTimeout(r, 35));
    const data = await evaluate(
      `({x:document.querySelector(".floating").getBoundingClientRect().left,cells:[...document.querySelectorAll(".preview-valid")].map(c=>+c.dataset.index)})`,
    );
    sequence.push(data);
    await picture("drag-" + i);
  }
  await endTouch();
  await until(score(1));
  assert.equal((await gameData(save)).game.board[sequence.at(-1).cells[0]], 0);
  console.log("drag comparison", JSON.stringify(sequence), "pitch", g.pitch);
  if (baseline) {
    assert.equal(sequence[0].x, sequence[1].x);
    assert.notEqual(sequence[1].x, sequence[3].x);
  } else {
    for (let i = 1; i < 4; i++) assert.ok(Math.abs(sequence[i].x - sequence[i - 1].x - g.pitch * 0.24) < 1.6);
    assert.deepEqual(sequence[0].cells, sequence[1].cells);
    assert.notDeepEqual(sequence[1].cells, sequence[3].cells);
  }

  const paths = [
    "play.html?mode=random",
    "play.html?mode=adventure&level=ocean-first-gap",
    "play.html?mode=daily&date=2026-11-01",
    "play.html?mode=tutorial",
  ];
  const sizes = [
    [320, 568],
    [375, 667],
    [390, 844],
    [430, 932],
    [667, 320],
    [844, 390],
  ];
  sizes.push([320, 448]);
  const overflow = [];
  for (const [w, h] of sizes) {
    await device(w, h, true);
    for (const path of paths) {
      await scene(path);
      await until(
        'document.querySelectorAll(".cell").length===64 && document.querySelectorAll("#tray button:enabled").length>=1',
      );
      const before = await scrollSnapshot();
      await swipe(
        before.boardWidth > w / 2 ? Math.floor(w / 2) : Math.floor(w / 4),
        Math.min(before.boardBottom - 12, h - 40),
        64,
      );
      const after = await scrollSnapshot();
      if (after.y || after.maxY || after.trayBottom > h + 1) overflow.push({ w, h, path, after });
      if (!baseline) {
        assert.equal(after.y, 0);
        assert.equal(after.x, 0);
        assert.equal(after.maxX, 0);
        assert.equal(after.maxY, 0);
        assert.ok(after.trayTop >= 0 && after.trayBottom <= h + 1, JSON.stringify({ w, h, path, after }));
        assert.ok(Math.abs(after.boardWidth - after.boardHeight) < 1.5, JSON.stringify(after));
      }
    }
  }
  console.log("viewport overflow", JSON.stringify(overflow));
  if (baseline) {
    assert.ok(overflow.length > 0);
    return;
  }
  await device(390, 844, true);
  await scene("play.html?mode=random");
  await until('document.querySelectorAll(".cell").length === 64');
  const occupied = { ...fixture, game: { ...fixture.game, board: fixture.game.board.map((id, i) => i === 27 ? 1 : id) } };
  await loadFixture(occupied);
  await until('document.querySelector("#board .canvas-board[data-atlas=classic]") && document.querySelector("#tray .canvas-tray")');
  const helpGrid = await geometryDetail();
  await touchAt({ x: helpGrid.px, y: helpGrid.py });
  await midTouch(targets(helpGrid, 3, 3));
  await until('document.querySelector(".floating canvas") && document.querySelectorAll(".cell")[27].classList.contains("preview-invalid") && document.querySelector(".preview-assist")');
  assert.equal(await evaluate('Number(document.querySelector(".preview-assist").dataset.index)'), 19);
  await endTouch();
  await until('!document.querySelector(".floating")');
  assert.equal((await gameData(save)).game.score, 0);
  assert.equal((await gameData(save)).game.hand[0], 0);
  assert.equal(await evaluate('document.querySelector(".preview-assist")'), null);
  await touchAt({ x: helpGrid.px, y: helpGrid.py });
  await midTouch(targets(helpGrid, 3, 3));
  await until('document.querySelector(".preview-assist")');
  await midTouch(targets(helpGrid, 3, 2));
  await until('document.querySelectorAll(".cell")[19].classList.contains("preview-valid") && !document.querySelector(".preview-assist")');
  await endTouch();
  await until(score(1));
  await click("#open-settings");
  await click("#placement-assistance");
  await click("#resume");
  await until('!document.querySelector("#settings").open');
  await click('#tray button[data-slot="1"]');
  await evaluate('document.querySelectorAll(".cell")[27].dispatchEvent(new PointerEvent("pointerover",{bubbles:true}))');
  assert.equal(await evaluate('document.querySelector(".preview-assist")'), null);
  assert.ok(await evaluate('Boolean(document.querySelector(".preview-invalid"))'));
  await evaluate(`window.oldSurfaces = [...document.querySelectorAll("#board canvas, #tray canvas")];
    document.querySelector("#board canvas").dispatchEvent(new Event("contextlost"));`);
  await until('!document.querySelector("#board canvas") && !document.querySelector("#tray canvas")');
  assert.ok(await evaluate('oldSurfaces.every(surface => surface.width === 1 && !surface.isConnected)'));
  assert.equal((await gameData(save)).game.score, 1);
  await evaluate('localStorage.removeItem("alanblox.graphics.v1")');

  await device(320, 568, true);
  await scene("play.html?mode=random");
  await reset();
  await click("#open-settings");
  await until('document.querySelector("#settings").open');
  await evaluate(`document.querySelectorAll("#settings details").forEach(el=>el.open=true)`);
  const panel = await evaluate(
    `(()=>{const d=document.querySelector("#settings"),r=d.getBoundingClientRect();return {x:r.left+18,y:r.top+r.height-25,to:r.top+65,max:d.scrollHeight-d.clientHeight};})()`,
  );
  assert.ok(panel.max > 1);
  await swipe(panel.x, panel.y, panel.to);
  assert.ok((await evaluate('document.querySelector("#settings").scrollTop')) > 10);
  assert.equal((await scrollSnapshot()).y, 0);
  await click("#resume");
  await until('!document.querySelector("#settings").open');

  // Press feedback precedes the threshold. A tap selects without consuming the piece.
  const small = await geometryDetail();
  await touchAt({ x: small.px, y: small.py });
  await until('document.querySelector(\'[data-slot="0"]\').classList.contains("pressed")');
  assert.equal(await evaluate('Boolean(document.querySelector(".floating"))'), false);
  await endTouch();
  await until('document.querySelector(\'[data-slot="0"]\').getAttribute("aria-pressed")==="true"');
  assert.equal((await gameData(save)).game.hand[0], 0);
  await touchAt({ x: small.px, y: small.py });
  await endTouch(); // Deselect.

  async function beginAndWait(slot, x, y, shapeHeight = 1, shapeWidth = 1) {
    const box = await geometryDetail(slot);
    const target = targets(box, x, y, shapeHeight, shapeWidth);
    await touchAt({ x: box.px, y: box.py });
    await midTouch(target);
    await until(visibleGhost);
    await new Promise((r) => setTimeout(r, 115));
    return target;
  }
  await beginAndWait(0, 7, 7);
  await evaluate('visualViewport.dispatchEvent(new Event("scroll"))');
  assert.ok(await evaluate('Boolean(document.querySelector(".floating"))'));
  await until('document.querySelector(\'[data-index="63"]\').classList.contains("preview-valid")');
  await endTouch();
  await until(score(1));
  assert.equal((await gameData(save)).game.board[63], 0);

  await reset();
  await beginAndWait(0, 2, 2);
  await touch("touchCancel");
  await until('!document.querySelector(".floating")');
  assert.equal((await gameData(save)).game.hand[0], 0);
  const first = await beginAndWait(0, 2, 2);
  await send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { ...first, id: 1 },
      { x: first.x + 30, y: first.y + 15, id: 2 },
    ],
  });
  await until('!document.querySelector(".floating")');
  await endTouch();
  assert.equal((await gameData(save)).game.hand[0], 0);
  await evaluate(
    'document.addEventListener("pointerdown", e => window.pressedId=e.pointerId, {once:true,capture:true})',
  );
  const lost = await beginAndWait(0, 2, 2);
  await evaluate('document.querySelector(\`[data-slot="0"]\`).releasePointerCapture(window.pressedId)');
  await midTouch({ ...lost, x: lost.x + 1 });
  await until('!document.querySelector(".floating")');
  await endTouch();
  assert.equal((await gameData(save)).game.hand[0], 0);
  await beginAndWait(0, 2, 2);
  await device(375, 667, true);
  await until('!document.querySelector(".floating")');
  await endTouch();
  assert.equal((await gameData(save)).game.hand[0], 0);

  // An occupied target returns. The next piece can be picked up right away.
  const tight = structuredClone(fixture);
  tight.game.board[18] = 0;
  tight.game.hand = [0, 25, 26];
  await loadFixture(tight);
  await beginAndWait(0, 2, 2);
  await until('document.querySelectorAll(".preview-invalid").length===1');
  await endTouch();
  assert.equal((await gameData(save)).game.hand[0], 0);
  await beginAndWait(1, 3, 7, 1, 5);
  await until('document.querySelectorAll(".preview-valid").length===5');
  await endTouch();
  await until(score(5));
  await beginAndWait(2, 7, 0, 5, 1);
  await endTouch();
  await until(score(10));
  assert.equal((await gameData(save)).game.board[7], 26);

  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await loadFixture(tight);
  await beginAndWait(0, 2, 2);
  await endTouch();
  assert.equal(await evaluate('Boolean(document.querySelector(".floating"))'), false);
  await send("Emulation.setEmulatedMedia", { features: [] });

  await device(1280, 900, false);
  await reset();
  const desk = await geometryDetail();
  const mouseTarget = {
    x: desk.left + 3 * desk.pitch + desk.unit / 2,
    y: desk.top + 2 * desk.pitch + desk.unit / 2,
  };
  await mouse("mousePressed", { x: desk.px, y: desk.py }, 1);
  await mouse("mouseMoved", mouseTarget, 1);
  await until('document.querySelectorAll(".preview-valid").length===1');
  await new Promise((r) => setTimeout(r, 110));
  await mouse("mouseReleased", mouseTarget, 0);
  await until(score(1));
  assert.equal((await gameData(save)).game.board[19], 0);
  await evaluate("document.querySelector('[data-slot=\"1\"]').focus()");
  await key("Enter");
  await key("ArrowRight");
  await key("Enter");
  await until(score(3));

  // Standalone display and inset geometry can be simulated in Chromium only.
  await device(430, 932, true);
  const standalone = await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
    const original=matchMedia.bind(window);
    window.matchMedia = query => query === "(display-mode: standalone)" ?
      {matches:true,media:query,addEventListener(){},removeEventListener(){}} : original(query);
  })()`,
  });
  let insets = false;
  try {
    await send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 32, bottom: 24, left: 0, right: 0 } });
    insets = true;
  } catch {}
  await scene("play.html?mode=tutorial");
  await until('document.querySelectorAll(".cell").length===64');
  await swipe(190, 640, 190);
  assert.equal((await scrollSnapshot()).y, 0);
  assert.ok((await scrollSnapshot()).trayBottom < 932);
  if (insets)
    assert.ok(
      (await evaluate('parseFloat(getComputedStyle(document.querySelector(".game-shell")).paddingBottom)')) >=
        24,
    );
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: standalone.identifier });
  await until(
    'navigator.serviceWorker.controller && caches.keys().then(keys=>keys.some(k=>k.endsWith("shell-23")))',
  );
  await send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await scene("play.html?mode=random");
  await until(
    '!navigator.onLine && document.documentElement.classList.contains("play-page") && document.querySelectorAll(".cell").length===64',
  );
  assert.ok(await evaluate('caches.match("./js/drag-geometry.js").then(Boolean)'));

  await send("Network.emulateNetworkConditions", {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await device(320, 568, true);
  await scene("progress.html?view=materials");
  await until('document.querySelectorAll(".collection-card").length === 8');
  const materials = new Set();
  for (let page = 0; page < 3; page++) {
    const list = await evaluate(`Array.from(document.querySelectorAll(".collection-card"), item => item.dataset.materialId)`);
    assert.equal(list.length, 8);
    for (const id of list) materials.add(id);
    assert.deepEqual(await evaluate(`[
      document.scrollingElement.scrollHeight - innerHeight, document.scrollingElement.scrollWidth - innerWidth,
      document.querySelector("#screen-pager").getBoundingClientRect().bottom <= innerHeight,
    ]`), [0, 0, true]);
    if (page < 2) await click("#screen-pager button:last-child");
  }
  assert.equal(materials.size, 24);

  await scene("adventure.html");
  await until('document.querySelectorAll(".world-tile").length === 8');
  const worlds = await evaluate(`Array.from(document.querySelectorAll(".world-tile"), item => item.getAttribute("href"))`);
  const levels = new Set();
  for (const world of worlds) {
    await scene(world);
    await until('document.querySelectorAll(".level-row").length === 4');
    for (let page = 0; page < 2; page++) {
      for (const id of await evaluate(`Array.from(document.querySelectorAll(".level-row"), item => item.dataset.levelId)`)) {
        levels.add(id);
      }
      if (page === 0) await click("#screen-pager button:last-child");
    }
  }
  assert.equal(levels.size, 48);

  await device(320, 448, true);
  await scene("progress.html?view=stats");
  await until('document.querySelectorAll(".stat-list dt").length === 3');
  assert.ok(await evaluate('document.querySelector("#screen-pager").getBoundingClientRect().bottom <= innerHeight'));
  await scene("progress.html?view=achievements");
  await until('document.querySelectorAll(".achievement-card").length === 3');
  const achievements = new Set();
  for (let page = 0; page < 5; page++) {
    for (const id of await evaluate(`Array.from(document.querySelectorAll(".achievement-card"), node => node.dataset.achievementId)`)) {
      achievements.add(id);
    }
    assert.ok(await evaluate('document.querySelector("#screen-pager").getBoundingClientRect().bottom <= innerHeight'));
    if (page < 4) await click("#screen-pager button:last-child");
  }
  assert.equal(achievements.size, 13);
  await device(320, 568, true);

  const unsupported = await send("Page.addScriptToEvaluateOnNewDocument", {
    source: 'Object.defineProperty(navigator, "vibrate", { value: undefined })',
  });
  await scene("index.html");
  await until('document.querySelector(\'[data-preference="vibration"]\')?.disabled && document.querySelector("#launch")?.hidden');
  await click("#open-settings");
  await until('document.querySelector("#settings")?.open');
  assert.match(await evaluate('document.querySelector("#haptics-status").textContent'), /Unavailable in this browser/);
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: unsupported.identifier });

  await evaluate(`(() => {
    const old = JSON.parse(localStorage.getItem("alanblox.profile.v2"));
    localStorage.setItem("alanblox.profile.v2", JSON.stringify({ ...old, version: 2, materials: ["classic", "wood"] }));
  })()`);
  await scene("play.html?mode=random");
  await until('document.querySelector("#open-material")?.hidden === false');
  const priorMaterial = await gameData(save);
  await click("#open-material");
  await until('document.querySelector("#material-picker")?.open');
  await click("#cycle-material");
  assert.equal(await evaluate('document.querySelector("#material-picker-name").textContent'), "Wood");
  assert.deepEqual(await gameData(save), priorMaterial);
  await click("#close-material");
  await until('document.activeElement.id === "open-material"');
  await click("#open-material");
  await click("#cycle-material");
  await click("#apply-material");
  assert.equal(await evaluate('document.documentElement.dataset.material'), "wood");
  assert.deepEqual(await gameData(save), {
    ...priorMaterial, game: { ...priorMaterial.game, material: "wood", palette: "orchard" },
  });
  await send("Page.reload");
  await until('document.documentElement.dataset.material === "wood"');

  await device(1280, 900, false);
  const playerSave = await gameData(save);
  await scene("tools/gameplay-lab.html");
  await until('document.querySelector("#sandbox")?.contentWindow?.alanbloxLab?.tuneInput');
  const lab = await evaluate(`(() => {
    const field = document.querySelector('[name="previewOpacity"]');
    field.value = '.63';
    field.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#input-shape').value = '26';
    document.querySelector('#input-fixture').value = 'exact';
    document.querySelector('#input-corner').value = 'br';
    document.querySelector('#load-input-shape').click();
    const frame = document.querySelector('#sandbox');
    const board = frame.contentDocument.querySelector('#board');
    return {
      opacity: board.style.getPropertyValue('--preview-opacity'),
      game: frame.contentWindow.alanbloxLab.snapshot().game,
      count: document.querySelector('#input-shape').options.length,
    };
  })()`);
  assert.equal(lab.opacity, "0.63");
  assert.equal(lab.game.hand[0], 26);
  assert.equal(lab.game.board[63], null);
  assert.ok(lab.game.board[62] !== null);
  assert.equal(lab.count, 38);
  const initialProfile = await gameData("alanblox.profile.v2");
  await click("#open-board");
  await until('document.querySelector("#result").textContent.includes("witness trays")');
  const opening = await evaluate('document.querySelector("#sandbox").contentWindow.alanbloxLab.snapshot().game');
  assert.deepEqual([opening.score, opening.combo, opening.comboWindow], [0, 0, 0]);
  assert.equal(opening.hand.length, 3);
  assert.deepEqual(await gameData("alanblox.profile.v2"), initialProfile);
  await click("#v3-compare");
  await until('document.querySelector("#result").textContent.includes("V3 solvable")');

  const v4Vector = JSON.parse(await readFile(join(project, "tests/fixtures/v4-replay-v1.json"), "utf8"));
  const { dealV4 } = await import("../js/dealers/v4.js");
  const v4Job = { seed: v4Vector.seed, profile: v4Vector.profile, index: 0, board: Array(64).fill(null), bag: [] };
  const v4First = dealV4(v4Job);
  await evaluate(`(() => {
    const preset = document.querySelector("#preset");
    preset.value = "empty";
    preset.dispatchEvent(new Event("change"));
    document.querySelector("#v4-profile").value = "B";
    document.querySelector("#seed").value = "42";
  })()`);
  await click("#v4-compare");
  await until('document.querySelector("#result").textContent.includes("V2 solvable") && document.querySelector("#result").textContent.includes("V4 B dealt")');
  await click("#v4-deal");
  const sandboxGame = 'document.querySelector("#sandbox").contentWindow.alanbloxLab.snapshot()';
  await until(sandboxGame + '.manualDeals');
  assert.deepEqual(await evaluate(sandboxGame + '.game.hand'), v4First.hand);
  assert.deepEqual(await evaluate(sandboxGame + '.game.bag'), v4First.bagAfter);
  await click("#v4-next");
  await until('document.querySelector("#result").textContent.includes("Play the three revealed pieces")');
  const nextBoard = await evaluate(`(() => {
    const doc = document.querySelector("#sandbox").contentDocument;
    const api = doc.defaultView.alanbloxLab;
    for (const { id, x, y } of ${JSON.stringify(v4First.sequence)}) {
      const slot = api.snapshot().game.hand.indexOf(id);
      doc.querySelector('#tray button[data-slot="' + slot + '"]').click();
      doc.querySelector('[data-index="' + (8 * y + x) + '"]').click();
    }
    return api.snapshot().game.board;
  })()`);
  assert.deepEqual(await evaluate(sandboxGame + '.game.hand'), [null, null, null]);
  const v4Second = dealV4({ ...v4Job, index: 1, board: nextBoard, bag: v4First.bagAfter });
  await click("#v4-next");
  await until('document.querySelector("#result").textContent.includes("deal 1")');
  assert.deepEqual(await evaluate(sandboxGame + '.game.hand'), v4Second.hand);
  assert.deepEqual(await gameData(save), playerSave);
  assert.deepEqual(await gameData("alanblox.profile.v2"), initialProfile);
  const v4Hash = await evaluate(`(async () => {
    const { replayV4 } = await import(new URL("../js/dealers/v4.js", location.href));
    const { encodeState } = await import(new URL("../js/engine/replay.js", location.href));
    const run = replayV4(${JSON.stringify(v4Vector)});
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(encodeState(run.game)));
    return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, "0")).join("");
  })()`);
  assert.equal(v4Hash, v4Vector.sha256);

  await click("#monitor-performance");
  await evaluate(`(() => {
    const limit = document.querySelector("#particle-limit");
    limit.value = "6";
    limit.dispatchEvent(new Event("change"));
    const api = document.querySelector("#sandbox").contentWindow.alanbloxLab;
    api.load({ ...api.snapshot().game, hand: [null, null, null] });
  })()`);
  await until(`try {
    const data = JSON.parse(document.querySelector("#performance-report").value);
    data.framesPerSecond > 0 && data.renderMs?.count >= 2 && data.handMs?.count > 0
      && data.effects.particleLimit === 6 && data.activeParticles === 0;
  } catch { false }`);
  assert.deepEqual(await gameData(save), playerSave);
  await device(390, 844, true);
  await scene("tools/performance-lab.html");
  await until('document.querySelector("#renderer-status")?.textContent === "DOM board active"');
  await evaluate(`document.querySelector("#renderer").value = "bitmap";
    document.querySelector("#material").value = "glitter";`);
  await click("#load");
  await until('document.querySelector("#renderer-status").textContent === "Canvas board active"');
  await click("#capture");
  await pause(220);
  await click("#capture");
  const performance = await evaluate(`JSON.parse(document.querySelector("#report").value)`);
  assert.ok(performance.frameMs.n > 0);
  assert.ok(performance.bitmapSurfaceBytes > 0);
  await evaluate(`document.querySelector("#renderer").value = "dom";
    document.querySelector("#fixture").value = "cold";`);
  await click("#load");
  await click("#script");
  await until('document.querySelector("#report").value.includes("expectedAccepted")');
  const cold = await evaluate('JSON.parse(document.querySelector("#report").value)');
  assert.equal(cold.script.accepted, 3);
  assert.equal(cold.rules, "clear-priority-v1");
  assert.equal(cold.timings.worker.n, 1);
  assert.equal(cold.timings.refill.n, 1);
  assert.equal(cold.events.find(event => event.type === "worker-reply").details.afterCompletedReply, false);
  assert.equal(cold.timings.storage, null);
  await evaluate('document.querySelector("#fixture").value = "warm"');
  await click("#load");
  await click("#script");
  await until('document.querySelector("#report").value.includes("expectedAccepted") && JSON.parse(document.querySelector("#report").value).scenario === "warm"');
  const warm = await evaluate('JSON.parse(document.querySelector("#report").value)');
  assert.equal(warm.events.find(event => event.type === "worker-reply").details.afterCompletedReply, true);
  assert.deepEqual(await gameData(save), playerSave);
  await device(1080, 840, false);
  await scene("tools/shape-catalog.html");
  await until('document.querySelectorAll(".shape-card").length === 38');
  assert.match(await evaluate('document.querySelector("#pack-info").textContent'), /classic-v1.*fnv1a32:88733476/);
  await evaluate(`document.querySelector("#samples").value = "32";`);
  await click("#run");
  await until('document.querySelector("#run-info").textContent.includes("accepted")');
  await picture("shape-catalogue-classic");
  await evaluate(`(() => {
    const select = document.querySelector("#pack");
    select.value = "lab";
    select.dispatchEvent(new Event("change"));
  })()`);
  await until('document.querySelectorAll(".shape-card").length === 54');
  assert.match(await evaluate('document.querySelector("#pack-info").textContent'), /lab-pentomino-v1/);
  const previewsMatch = await evaluate(`(async () => {
    const { EXPERIMENTAL_PACK } = await import(new URL("../js/shapes/experimental.js", location.href).href);
    const { canvasFootprint } = await import(new URL("./canvas-renderer.js", location.href).href);
    return EXPERIMENTAL_PACK.entries.slice(38).every(({ id, shape }) => {
      const piece = document.querySelector('[data-shape-id="' + id + '"] .piece');
      const actual = [...piece.children].map(block => [block.offsetLeft - piece.offsetLeft, block.offsetTop - piece.offsetTop]);
      const expected = canvasFootprint(shape, 0, 0, 19);
      return JSON.stringify(actual) === JSON.stringify(expected);
    });
  })()`);
  assert.equal(previewsMatch, true);
  await click("#families-panel summary");
  await evaluate(`(() => {
    const family = document.querySelector('[aria-label="Family pentomino-u weight"]');
    family.value = "2";
    family.dispatchEvent(new Event("input", { bubbles: true }));
    const weight = document.querySelector('[aria-label="Orientation 38 weight"]');
    weight.value = "0";
    weight.dispatchEvent(new Event("input", { bubbles: true }));
    const filter = document.querySelector("#filter");
    filter.value = "pentomino-u";
    filter.dispatchEvent(new Event("change"));
  })()`);
  assert.equal(await evaluate('document.querySelectorAll(".shape-card:not([hidden])").length'), 4);
  assert.equal(await evaluate(`document.querySelector('[aria-label="Family pentomino-u weight"]').closest('tr').cells[3].textContent`), "11.11%");
  await click("#families-panel summary");
  await click("#run");
  await until('document.querySelector("#run-info").textContent.includes("proposal timeouts")');
  const counts = `Array.from(document.querySelectorAll('[data-shape-id="38"] dd'), n => n.textContent)`;
  assert.deepEqual(await evaluate(counts), ["", "0%", "0 · 0%", "0 · 0%"]);
  const results = 'document.querySelector("#run-info").textContent';
  const firstShapeResults = await evaluate(results);
  await click("#run");
  await until(results + '.includes("proposal timeouts")');
  assert.equal(await evaluate(results), firstShapeResults);
  await device(390, 844, true);
  assert.equal(await evaluate('document.documentElement.scrollWidth'), 390);
  await picture("shape-catalogue-lab");
  assert.deepEqual(await gameData(save), playerSave);
  const vector = JSON.parse(await readFile(join(project, "tests/fixtures/replay-v1.json"), "utf8"));
  const parity = await evaluate(`(async () => {
    const at = path => new URL("../" + path, location.href);
    const { encodeState, replay } = await import(at("js/engine/replay.js"));
    const { pendingDeal } = await import(at("js/engine/deal.js"));
    const { createState } = await import(at("js/engine/state.js"));
    const vector = ${JSON.stringify(vector)};
    const run = replay(vector);
    const job = pendingDeal({ ...createState(), deal: { rules: vector.rules, seed: vector.seed, index: 0 } });
    const worker = new Worker(at("js/hand-worker.js"), { type: "module" });
    const result = await new Promise((resolve, reject) => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = reject;
      worker.postMessage(job);
    });
    worker.terminate();
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(encodeState(run.game)));
    return { hash: Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,"0")).join(""), result };
  })()`);
  const { classicDeal, pendingDeal } = await import("../js/engine/deal.js");
  const { createState } = await import("../js/engine/state.js");
  assert.equal(parity.hash, vector.sha256);
  assert.deepEqual(parity.result, classicDeal(pendingDeal({
    ...createState(), deal: { rules: vector.rules, seed: vector.seed, index: 0 },
  })));
  const generosityVector = JSON.parse(await readFile(join(project, "tests/fixtures/generosity-replay-v1.json"), "utf8"));
  await device(390, 844, true);
  await scene("index.html");
  await until('document.querySelector("#app-version")?.textContent === "0.8.0-rc.8"');
  await click("#open-settings");
  await click("#developer-mode summary");
  await send("Network.emulateNetworkConditions", {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  await click("#open-gameplay-lab");
  await until('!navigator.onLine && document.querySelector("#playtest-start")?.disabled === false');
  await evaluate(`(() => {
    const dealer = document.querySelector("#playtest-dealer");
    dealer.value = "generous";
    dealer.dispatchEvent(new Event("change"));
    const seedMode = document.querySelector("#playtest-seed-mode");
    seedMode.value = "fixed";
    seedMode.dispatchEvent(new Event("change"));
  })()`);
  assert.equal(await evaluate('document.querySelector("#playtest-dealer").options.length'), 10);
  assert.equal(await evaluate('document.querySelector("#playtest-dealer option[value=clearPriority]").textContent'), "Clear Priority V1");
  assert.ok(await evaluate('document.querySelector("#playtest-diagnostics").hidden'));
  await click("#playtest-start");
  const playtest = 'document.querySelector("#playtest-board").contentWindow.alanbloxPlaytest.snapshot()';
  await until(playtest + '.hand.every(id => id !== null)');
  async function playTestMoves(moves) {
    await evaluate(`(() => {
      const doc = document.querySelector("#playtest-board").contentDocument;
      for (const { slot, x, y } of ${JSON.stringify(moves)}) {
        doc.querySelector('#tray button[data-slot="' + slot + '"]').click();
        doc.querySelector('[data-index="' + (8 * y + x) + '"]').click();
      }
    })()`);
  }
  await playTestMoves(generosityVector.moves.slice(0, 2));
  const { replayGenerous } = await import("../js/dealers/generous.js");
  const generosityHash = await evaluate(`(async () => {
    const { replayGenerous } = await import(new URL("../js/dealers/generous.js", location.href));
    const { encodeState } = await import(new URL("../js/engine/replay.js", location.href));
    const state = encodeState(replayGenerous(${JSON.stringify(generosityVector)}).game);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
    return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, "0")).join("");
  })()`);
  assert.equal(generosityHash, generosityVector.sha256);
  const atTwo = replayGenerous({ ...generosityVector, moves: generosityVector.moves.slice(0, 2) }).game;
  assert.ok(atTwo.board.every(id => id === null));
  assert.deepEqual(await evaluate(playtest + ".hand"), atTwo.hand);
  assert.equal(await evaluate(playtest + ".score"), atTwo.score);
  await send("Page.reload");
  await until(playtest + '.score === ' + atTwo.score);
  assert.deepEqual(await evaluate(playtest + ".hand"), atTwo.hand);
  await playTestMoves(generosityVector.moves.slice(2, 3));
  await until(playtest + '.hand.every(id => id !== null)');
  assert.deepEqual(await evaluate(playtest + ".hand"),
    replayGenerous({ ...generosityVector, moves: generosityVector.moves.slice(0, 3) }).game.hand);
  assert.equal(await evaluate('document.scrollingElement.scrollHeight - innerHeight'), 0);
  assert.equal(await evaluate(`(() => {
    const board = document.querySelector("#playtest-board");
    const doc = board.contentDocument;
    return doc.querySelector("#tray").getBoundingClientRect().bottom <= board.clientHeight;
  })()`), true);
  await click("#playtest-settings summary");
  await click("#playtest-explain");
  assert.match(await evaluate('document.querySelector("#playtest-diagnostics").textContent'), /opportunistic/);
  assert.equal(await evaluate('document.documentElement.scrollWidth'), 390);
  await evaluate(`URL.createObjectURL = blob => {
    blob.text().then(text => { window.playtestExport = JSON.parse(text); });
    return "blob:playtest-test";
  }; HTMLAnchorElement.prototype.click = function () {};`);
  await click("#playtest-export");
  await until('window.playtestExport?.moves.length === 3');
  const labExport = await evaluate('window.playtestExport');
  assert.equal(labExport.seed, generosityVector.seed);
  assert.equal(labExport.build.version, "0.8.0-rc.8");
  assert.equal(labExport.deals.length, 2);
  assert.equal(labExport.allClears, 1);
  // The new profile deals and reports its priority through the same offline lab.
  await evaluate('document.querySelector("#playtest-dealer").value = "clearPriority"');
  await click("#playtest-start");
  await until('document.querySelector("#playtest-diagnostics").textContent.includes("unavailable-empty")');
  const priorityOffer = await evaluate('JSON.parse(document.querySelector("#playtest-diagnostics").textContent)');
  assert.equal(priorityOffer.priority, "sequential");
  assert.equal(priorityOffer.stages.allClear, "unavailable-empty");
  assert.ok(Array.isArray(priorityOffer.exhausted));
  assert.equal(typeof priorityOffer.ms, "number");
  assert.equal(await gameData("alanblox.classic.v2"), null);
  assert.deepEqual(await gameData(save), playerSave);
  assert.deepEqual(await gameData("alanblox.profile.v2"), initialProfile);
  await send("Network.emulateNetworkConditions", {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await scene("play.html?mode=random");
  await until('document.querySelector("#app-version")?.textContent === "0.8.0-rc.8"');
  await click("#open-settings");
  offerUpdate = true;
  await click("#check-update");
  await until('document.querySelector("#apply-update")?.hidden === false');
  await click("#apply-update");
  await until(`document.querySelector("#app-build")?.title === "${updateRevision}"`);
  assert.deepEqual(await gameData(save), playerSave);
  assert.deepEqual(await gameData("alanblox.profile.v2"), initialProfile);
  assert.ok(await evaluate('caches.keys().then(keys => keys.some(k => k.endsWith("shell-24")) && !keys.some(k => k.endsWith("shell-23")))'));
  await scene("index.html");
  await until('document.querySelector("#classic-action")?.textContent === "Play Classic" && document.querySelector("#random-action")?.textContent === "Continue Random"');
  await click("#classic-link");
  await until('document.querySelector("#game-mode")?.textContent === "Classic" && document.querySelectorAll("#tray button:not([disabled])").length === 3');
  let classic = await gameData("alanblox.classic.v2");
  assert.equal(classic.rules, "clear-priority-v1");
  assert.equal(classic.game.deal.index, 1);
  assert.equal(classic.highScore, 0);
  const { searchHand } = await import("../js/solver.js");
  const { id, x, y } = searchHand(classic.game.board, classic.game.hand).sequence[0];
  await click(`#tray button[data-slot="${classic.game.hand.indexOf(id)}"]`);
  await click(`[data-index="${y * 8 + x}"]`);
  classic = await gameData("alanblox.classic.v2");
  assert.ok(classic.highScore > 0);
  assert.equal(await evaluate('document.querySelector(".performance-overlay")'), null);
  await click("#open-settings");
  await click("#developer-mode summary");
  await click("#open-performance");
  await until('document.querySelector("#performance-panel")?.hidden === false');
  await click('[data-performance-effect="audio"]');
  await click('[data-performance-effect="particles"]');
  await click("#performance-record");
  await click("#resume");
  await until('document.querySelector(".performance-overlay")?.hidden === false');
  await until('document.querySelector(".performance-overlay polyline").getAttribute("points").length > 1');
  const target = searchHand(classic.game.board, classic.game.hand.filter(Number.isInteger)).sequence[0];
  await click(`#tray button[data-slot="${classic.game.hand.indexOf(target.id)}"]`);
  await click(`[data-index="${target.y * 8 + target.x}"]`);
  await click("#open-settings");
  await click("#performance-record");
  const live = await evaluate('JSON.parse(document.querySelector("#performance-output").value)');
  assert.equal(live.mode, "classic");
  assert.equal(live.rules, "clear-priority-v1");
  assert.equal(live.effectsDisabled.audio, true);
  assert.equal(live.effectsDisabled.particles, true);
  assert.ok(live.timings.frame.n > 0 && live.timings.placement.n > 0 && live.timings.save.n > 0 && live.timings.storage.n > 0);
  assert.equal(live.peakParticles, 0);
  assert.match(live.units.pointer, /Hardware/);
  await click("#resume");
  await until('!document.querySelector("#settings").open');
  classic = await gameData("alanblox.classic.v2");
  assert.deepEqual(await gameData(save), playerSave);
  await click("#mode-back");
  await until('document.querySelector("#classic-action")?.textContent === "Continue Classic"');
  await click("#random-link");
  await until('document.querySelector("#game-mode")?.textContent === "Random"');
  assert.equal(await evaluate('document.querySelector("#open-performance").hidden'), false);
  assert.equal(await evaluate('document.querySelector(".performance-overlay")'), null);
  assert.deepEqual(await gameData(save), playerSave);
  assert.deepEqual(await gameData("alanblox.classic.v2"), classic);
  const fixtureClassic = JSON.parse(await readFile(join(project, "tests/fixtures/clear-priority-replay.json"), "utf8"));
  const cpHash = await evaluate(`(async () => {
    const { replay, encodeState } = await import(new URL("./js/engine/replay.js", location.href));
    const bytes = new TextEncoder().encode(encodeState(replay(${JSON.stringify(fixtureClassic)}).game));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, "0")).join("");
  })()`);
  assert.equal(cpHash, fixtureClassic.sha256);
  assert.deepEqual(errors, []);
  console.log(
    "Chromium passed the seeded shape catalogue, deterministic Classic and V4 replay, worker parity, V4 continuation, generosity playtest reload/export, DOM/Canvas geometry, assistance, invalid drop, context-loss fallback, mobile fit, and lab isolation, offline Developer Mode, independent Classic and Random records, Clear Priority replay, live performance reports, cold/warm lab fixtures, and safe updates. " +
    "Chromium passed touch trajectories and release agreement, portrait/landscape fit in four modes, modal scroll, cancellation, long pieces, reduced motion, mouse, keyboard, simulated standalone, offline, pagination, unsupported vibration, material preview/apply and local lab diagnostics.",
  );
}
