import { classicDeal } from "./engine/deal.js";

self.addEventListener("message", ({ data }) => self.postMessage(classicDeal(data)));
