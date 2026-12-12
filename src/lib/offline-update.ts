export async function activateOfflineUpdate(worker: ServiceWorker) {
  if (worker.state === "activated") return;
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const sync = () => {
        if (worker.state === "activated") resolve();
        if (worker.state === "redundant") reject(new Error("Update was replaced"));
      };
      timer = setTimeout(() => reject(new Error("Update activation timed out")), 15_000);
      worker.addEventListener("statechange", sync, { signal: stop.signal });
      sync();
      if (worker.state === "installed") worker.postMessage("activate-saved-update");
    });
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}
