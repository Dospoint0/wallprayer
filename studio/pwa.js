// Progressive web app: registers the versioned service worker (http/https only — file://
// can't host one) and offers an Install button when the browser fires beforeinstallprompt.
(() => {
  const studio = window.MiqatStudio;
  const install = document.getElementById("install");
  let deferred = null;

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").then((registration) => {
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          worker?.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller)
              studio?.toast("A new version of the studio is ready.", { action: "Reload", onAction: () => location.reload() });
          });
        });
      }).catch(() => {});
    });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event;
    if (install) install.hidden = false;
  });
  install?.addEventListener("click", async () => {
    if (!deferred) return;
    deferred.prompt();
    const { outcome } = await deferred.userChoice.catch(() => ({}));
    deferred = null;
    install.hidden = true;
    if (outcome === "accepted") studio?.toast("Studio installed — it works offline too.");
  });
  window.addEventListener("appinstalled", () => {
    if (install) install.hidden = true;
  });
})();
