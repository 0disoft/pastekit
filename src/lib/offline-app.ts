export function observeOfflineApp(
  script: URL,
  onState: (ready: boolean, waiting: ServiceWorker | null, active?: ServiceWorker | null) => void,
): () => void {
  if (!("serviceWorker" in navigator)) {
    onState(false, null);
    return () => {};
  }
  const stop = new AbortController();
  const options = { signal: stop.signal };
  const container = navigator.serviceWorker;

  void container
    .register(script, { type: "module" })
    .then((registration) => {
      if (stop.signal.aborted) return;
      const sync = () =>
        onState(
          registration.active?.state === "activated",
          registration.waiting,
          registration.active,
        );
      const track = (worker: ServiceWorker | null) =>
        worker?.addEventListener("statechange", sync, options);
      track(registration.installing);
      track(registration.active);
      registration.addEventListener("updatefound", () => track(registration.installing), options);
      container.addEventListener("controllerchange", sync, options);
      window.addEventListener("online", () => void registration.update().catch(sync), options);
      sync();
    })
    .catch(() => {
      if (!stop.signal.aborted) onState(false, null);
    });

  return () => stop.abort();
}

export { activateOfflineUpdate } from "./offline-update";

export function askWorker<T>(worker: ServiceWorker, message: unknown, timeout = 10000) {
  return new Promise<T | null>((resolve) => {
    const channel = new MessageChannel();
    function finish(value: T | null) {
      clearTimeout(timer);
      channel.port1.close();
      resolve(value);
    }
    const timer = setTimeout(() => finish(null), timeout);
    channel.port1.onmessage = (event) => finish(event.data);
    channel.port1.onmessageerror = () => finish(null);
    try {
      worker.postMessage(message, [channel.port2]);
    } catch {
      finish(null);
    }
  });
}

export async function checkShell(worker: ServiceWorker, online: boolean) {
  return (await askWorker<boolean>(worker, { type: "check-pastekit", online })) === true;
}

export type OfflineState = {
  offline: boolean;
  worker?: ServiceWorker;
  ready?: boolean;
  unavailable?: boolean;
  updateReady?: boolean;
};

export function watchOffline(script: URL, notify: (state: OfflineState) => void) {
  const events = new AbortController();
  let state: OfflineState = { offline: !navigator.onLine };
  let generation = 0;
  function refresh(next: OfflineState) {
    const id = ++generation;
    state = next;
    notify(state);
    if (next.worker)
      void checkShell(next.worker, !next.offline).then((ready) => {
        if (id === generation) notify((state = { ...next, ready }));
      });
  }
  for (const type of ["online", "offline"])
    window.addEventListener(type, () => refresh({ ...state, offline: !navigator.onLine }), {
      signal: events.signal,
    });
  notify(state);
  const stop = observeOfflineApp(script, (active, waiting, worker) => {
    const current = active && worker ? worker : undefined;
    refresh({
      offline: !navigator.onLine,
      worker: current,
      ready: state.worker === current ? state.ready : undefined,
      unavailable: worker === undefined,
      updateReady: !!waiting,
    });
  });
  return () => {
    generation++;
    stop();
    events.abort();
  };
}
