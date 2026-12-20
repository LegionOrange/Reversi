export const PWA_UPDATE_INTERVAL_MS = 30000;

export function registerReversiServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
    .then((registration) => {
      const checkForUpdate = () => {
        if (document.visibilityState !== "visible") return;
        void registration.update().catch(() => undefined);
      };
      document.addEventListener("visibilitychange", checkForUpdate);
      window.setInterval(checkForUpdate, PWA_UPDATE_INTERVAL_MS);
      checkForUpdate();
    })
    .catch(() => undefined);
}
