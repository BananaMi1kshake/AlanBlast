import { classicDeal } from "./engine/deal.js";
import { ENDLESS_MODES } from "./rules/endless.js";

self.addEventListener("message", async ({ data }) => {
  if (data.rules === ENDLESS_MODES.classic.rules) {
    const { clearPriorityDeal } = await import("./dealers/clear-priority.js");
    const { sequence, ...response } = clearPriorityDeal(data);
    self.postMessage(response);
  } else {
    self.postMessage(classicDeal(data));
  }
});
