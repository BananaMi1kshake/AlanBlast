import assert from "node:assert/strict";
import { chromium } from "./browser-playwright.mjs";

const root = process.argv[2];
const before = process.argv[3];
if (!root) throw Error("Supply the URLs of the local current checkout, optionally followed by the rc.7 checkout.");
const repeat = Number(process.env.ALANBLOX_RUNS ?? 4);
const rate = Number(process.env.ALANBLOX_CPU_RATE ?? 4);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  await cdp.send("Performance.enable");
  const lab = page.frameLocator("#preview");
  const results = {};
  async function choose(fixture, renderer, resolution = "standard") {
    await page.evaluate(({ fixture, renderer, resolution }) => {
      document.querySelector("#fixture").value = fixture;
      document.querySelector("#renderer").value = renderer;
      const scale = document.querySelector("#resolution");
      if (scale) scale.value = resolution;
      document.querySelector("#material").value = "glitter";
      document.querySelector("#load").click();
      document.querySelector("#report").value = "";
    }, { fixture, renderer, resolution });
    if (renderer === "canvas") {
      await lab.locator('.canvas-board[data-atlas="glitter"]').waitFor({ state: "attached" });
    }
    await page.waitForTimeout(150);
  }
  async function heap() {
    return (await cdp.send("Performance.getMetrics")).metrics.find(result => result.name === "JSHeapUsedSize")?.value ?? null;
  }
  async function report() {
    await page.waitForFunction(() => document.querySelector("#report").value.length > 0);
    return JSON.parse(await page.locator("#report").inputValue());
  }
  async function drag() {
    await page.locator("#capture").evaluate(button => button.click());
    await page.locator("#preview").evaluate(async iframe => {
      const frame = iframe.contentWindow;
      const doc = iframe.contentDocument;
      const piece = doc.querySelector("#tray .piece");
      const start = piece.getBoundingClientRect();
      const board = doc.querySelector("#board").getBoundingClientRect();
      const y = start.top + start.height / 2;
      const emit = (target, type, clientX, clientY) => target.dispatchEvent(new frame.PointerEvent(type, {
        bubbles: true, pointerType: "touch", pointerId: 1, isPrimary: true, button: 0,
        buttons: type === "pointerup" ? 0 : 1, clientX, clientY,
      }));
      const frameEnd = () => new Promise(resolve => frame.requestAnimationFrame(resolve));
      emit(piece.closest("button"), "pointerdown", start.left + start.width / 2, y);
      for (let i = 0; i < 65; i++) {
        emit(doc, "pointermove", board.left + board.width * (.15 + i / 64 * .68), y - Math.min(200, i * 18));
        await frameEnd();
      }
      emit(doc, "pointermove", -120, y - 210);
      await frameEnd();
      emit(doc, "pointerup", -120, y - 210);
    });
    await page.waitForTimeout(260);
    await page.locator("#capture").evaluate(button => button.click());
    return report();
  }
  async function run(label, fixture, resolution, doDrag) {
    const initialHeap = await heap();
    const data = doDrag ? await drag() : await (async () => {
      await page.locator("#script").evaluate(button => button.click());
      return report();
    })();
    if (data.script) assert.equal(data.script.accepted, data.script.expectedAccepted);
    if (doDrag) assert.ok((data.timings.pointer?.n ?? 0) >= 15, `${label} ${resolution} missing drag samples`);
    const samples = results[label] ??= {};
    (samples[`${fixture}/${resolution}`] ??= []).push({
      timing: data.timings, thresholds: data.framesOverMs, worst: data.worstFrameMs, fps: data.fps,
      particles: data.peakParticles, surfaceBytes: data.bitmapSurfaceBytes,
      heapDelta: (await heap()) - initialHeap, worker: data.events.filter(event => event.type === "worker-reply"),
      accepted: data.script?.accepted,
    });
  }
  for (const [url, candidates] of [[before, ["dom"]], [root, ["canvas", "dom"]]]) {
    if (!url) continue;
    await page.goto(new URL("tools/performance-lab.html", url).href);
    await page.waitForFunction(() => document.querySelector("#renderer-status").textContent === "DOM board active");
    for (let iteration = 0; iteration < repeat; iteration++) {
      for (const renderer of iteration % 2 ? [...candidates].reverse() : candidates) {
        const label = url === before ? "rc7-dom" : `rc8-${renderer}`;
        for (const fixture of ["textured", "rapid", "invalid", "single", "cross", "all", "cold", "warm"]) {
          // Earlier rc.7 exposes these fixture IDs in its existing lab.
          const production = renderer === "canvas" ? "light" : "standard";
          await choose(fixture, renderer, production);
          await run(label, fixture, production, fixture === "textured");
        }
        if (renderer !== "canvas") continue;
        for (const dpr of ["standard", "high", "native"]) {
          await choose("textured", renderer, dpr);
          await run(label, "textured", dpr, true);
        }
      }
    }
  }
  console.log(JSON.stringify({ repeat, rate, viewport: "390×844 @ native DPR 3", results }, null, 2));
} finally {
  await browser.close();
}
