const button = document.querySelector("#pulse");
const status = document.querySelector("#vibration-report");
const observations = document.querySelector("#observations");
const report = document.querySelector("#report");
const supported = typeof navigator.vibrate === "function";
const supportedSwitch = "switch" in HTMLInputElement.prototype;
let request = "untested";
let switchChanges = 0;

button.disabled = !supported;
status.textContent = supported ? "Available in this browser. Tap to request a pulse." : "Unavailable in this browser.";
button.addEventListener("click", event => {
  if (!event.isTrusted || !supported) return;
  try {
    request = navigator.vibrate(45) ? "accepted" : "declined";
  } catch {
    request = "error";
  }
  status.textContent = `Browser result: ${request}. Record physical feedback separately.`;
});

document.querySelector("#native-switch").addEventListener("change", event => {
  if (event.isTrusted) switchChanges++;
});

observations.addEventListener("submit", event => {
  event.preventDefault();
  report.value = JSON.stringify({
    vibrationAPI: supported,
    browserRequest: supported ? request : "unsupported",
    nativeSwitchAttribute: supportedSwitch,
    trustedSwitchChanges: switchChanges,
    standalone: matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
    observations: Object.fromEntries(new FormData(observations)),
  }, null, 2);
});
