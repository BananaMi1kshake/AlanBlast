import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "./browser-playwright.mjs";
import { searchHand } from "../js/solver.js";
import { encodeState } from "../js/engine/replay.js";

const root = process.argv[2];
if (!root) throw Error("Supply the URL of a local static server for this checkout.");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  const results = {};
  async function heap() {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Performance.getMetrics")).metrics.find(metric => metric.name === "JSHeapUsedSize").value;
  }
  for (const renderer of ["dom", "canvas"]) {
    await page.goto(new URL("tools/performance-lab.html", root).href);
    await page.waitForFunction(() => document.querySelector("#renderer-status").textContent === "DOM board active");
    await page.evaluate(renderer => {
      const $ = id => document.getElementById(id);
      $("renderer").value = renderer;
      $("resolution").value = "light";
      $("fixture").value = "valid";
      $("material").value = "glitter";
      $("load").click();
    }, renderer);
    if (renderer === "canvas") {
      await page.waitForFunction(() => document.querySelector("#preview").contentDocument.querySelector(".canvas-board[data-atlas=glitter]"));
    }
    const start = await heap();
    const frame = page.locator("#preview");
    let peakNodes = 0;
    let finish;
    await page.locator("#capture").evaluate(button => button.click());
    for (let iteration = 0; iteration < 40; iteration++) {
      await page.waitForFunction(() => document.querySelector("#preview").contentWindow.alanbloxLab.snapshot().game.hand.every(Number.isInteger));
      const state = await frame.evaluate(iframe => iframe.contentWindow.alanbloxLab.snapshot().game);
      const witness = searchHand(state.board, state.hand).sequence;
      assert.equal(witness.length, 3);
      const outcome = await frame.evaluate(async (iframe, sequence) => {
        const doc = iframe.contentDocument;
        const realm = iframe.contentWindow;
        const hand = [...realm.alanbloxLab.snapshot().game.hand];
        for (const { id, x, y } of sequence) {
          const slot = hand.indexOf(id);
          doc.querySelector(`#tray [data-slot="${slot}"]`).click();
          doc.querySelector(`#board [data-index="${y * 8 + x}"]`).click();
          hand[slot] = null;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        return { snapshot: realm.alanbloxLab.snapshot().game, nodes: doc.querySelectorAll("#effects > *").length };
      }, witness);
      finish = outcome.snapshot;
      peakNodes = Math.max(peakNodes, outcome.nodes);
    }
    await page.locator("#capture").evaluate(button => button.click());
    const sample = JSON.parse(await page.locator("#report").inputValue());
    await page.waitForTimeout(1300);
    const stop = await heap();
    const rendered = await frame.evaluate(iframe => ({
      nodes: iframe.contentDocument.querySelectorAll("#effects > *").length,
      backing: iframe.contentWindow.alanbloxLab.surfaceBytes(),
    }));
    assert.equal(rendered.nodes, 0);
    results[renderer] = { moves: 120, score: finish.score, settledHeapDelta: stop - start, peakNodes,
      retainedSurfaceBytes: rendered.backing, frames: sample.timings.frame, fps: sample.fps.rolling,
      hash: createHash("sha256").update(encodeState(finish)).digest("hex") };
  }
  assert.equal(results.dom.hash, results.canvas.hash);
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
