import { isLoopback } from "../js/sandbox.js";

const local = isLoopback(location.hostname);
if (local || location.protocol === "https:") {
  document.querySelector("#lab-modes").hidden = !local;
  document.querySelector("#debug-link").hidden = !local;
  if (!local || new URLSearchParams(location.search).has("playtest") ||
      (navigator.onLine === false && "serviceWorker" in navigator && navigator.serviceWorker.controller)) {
    import("./generation-playtest.js");
  } else {
    import("./gameplay-lab.js");
  }
}
