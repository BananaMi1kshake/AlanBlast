export function registerOffline() {
  const status = document.querySelector("#update-status");
  const check = document.querySelector("#check-update");
  const apply = document.querySelector("#apply-update");
  const notice = document.querySelector("#app-update");
  const workers = navigator.serviceWorker;
  if (!workers) {
    if (check) check.disabled = true;
    if (status) status.textContent = "Update checks are unavailable in this browser.";
    return;
  }

  let applying = false;
  let activationTimer;
  workers.addEventListener("controllerchange", () => {
    if (!applying) return;
    clearTimeout(activationTimer);
    location.reload();
  });

  let registration;
  const registered = workers.register(new URL("../sw.js", import.meta.url), { updateViaCache: "none" }).then(value => {
    registration = value;
    registration.addEventListener("updatefound", () => {
      watchInstallation(registration.installing);
      reflect();
    });
    watchInstallation(registration.installing);
    reflect();
    return true;
  }).catch(() => false);

  function watchInstallation(worker) {
    worker?.addEventListener("statechange", () => {
      reflect();
      if (worker.state === "redundant" && !ready() && !applying && status) {
        status.textContent = "The download did not finish. Check for updates to try again.";
      }
    });
  }

  function ready() {
    return Boolean(registration?.waiting && workers.controller);
  }

  function reflect() {
    const update = ready();
    if (notice) notice.hidden = !update;
    if (apply) apply.hidden = !update && !applying;
    if (!status) return;
    if (applying) status.textContent = "Installing update…";
    else if (update) status.textContent = "An update is ready.";
    else if (registration?.installing && workers.controller) status.textContent = "Downloading update…";
  }

  check?.addEventListener("click", async () => {
    check.disabled = true;
    status.textContent = "Checking for updates…";
    try {
      if (!await registered) throw new Error("Offline setup unavailable");
      if (!ready()) await registration.update();
      status.textContent = "You have the latest build.";
      reflect();
    } catch {
      status.textContent = "Could not check for updates. Try again while online.";
    } finally {
      check.disabled = false;
    }
  });

  apply?.addEventListener("click", () => {
    if (applying || !ready()) return;
    applying = true;
    apply.disabled = true;
    check.disabled = true;
    reflect();
    registration.waiting.postMessage({ type: "activate-update" });
    activationTimer = setTimeout(() => {
      applying = false;
      apply.disabled = false;
      check.disabled = false;
      reflect();
      status.textContent = "Close any other AlanBlox windows, then reopen the app to finish updating.";
    }, 8000);
  });
}
