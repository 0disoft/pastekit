import { codePacks } from "./code";
import { version } from "$app/env";
import { assets, immutable } from "$app/manifest";

declare const self: ServiceWorkerGlobalScope;

const scope = new URL(self.registration.scope);
const cachePrefix = `dc-code-paste:${scope.pathname}:`;
const cacheName = cachePrefix + version;
const appUrl = (path: string) => new URL(path.replace(/^\//, ""), scope).href;
const immutableUrls = new Set(immutable.map(({ path }) => appUrl(path)));
const packs = codePacks(scope, immutableUrls);
const immutablePath = new URL("_app/immutable/", scope).pathname;
const favicon = assets.find(({ path }) => path === "favicon.svg");
const shellVersion = `<meta name="dc-app-version" content="${version}"`;
type Route = "" | "legacy/";
const repairs = new Map<Route, Promise<void>>();
async function manifest(name: string, signal: AbortSignal) {
  const response = await fetch(appUrl(name), { cache: "no-store", signal });
  if (!response.ok) throw new Error("Offline asset list unavailable");
  return new Set(((await response.json()) as string[]).map(appUrl));
}

// Release the shared repair before the page stops waiting for its reply (10 s).
async function populateCache(
  cache: Cache,
  route: Route,
  existing?: Response,
  signal = AbortSignal.timeout(8000),
) {
  const shell =
    existing ?? (await fetch(appUrl(route), { cache: "reload", redirect: "error", signal }));
  if (
    !shell.ok ||
    shell.redirected ||
    !shell.headers.get("content-type")?.includes("text/html") ||
    !(await shell.clone().text()).includes(shellVersion)
  )
    throw new Error("Offline shell version mismatch");
  const [optional, legacy] = await Promise.all([
    manifest("offline-optional.json", signal),
    manifest("offline-legacy.json", signal),
  ]);
  const cached = new Set((await cache.keys()).map((request) => request.url));
  const required = [...immutableUrls].filter(
    (url) => !optional.has(url) && (route || !legacy.has(url)),
  );
  const urls = required.filter((url) => !cached.has(url));
  if (favicon && !cached.has(appUrl(favicon.path))) urls.push(appUrl(favicon.path));
  await cache.addAll(
    urls.map((url) => new Request(url, { cache: "reload", redirect: "error", signal })),
  );
  if (!route) {
    await cache.put(appUrl("offline-required.json"), Response.json(required));
    // A missing optional catalog must not block the basic offline editor.
    await packs.install(cache, signal).catch(() => undefined);
  }
  await cache.put(appUrl(route), shell);
}

async function install() {
  const cache = await caches.open(cacheName);
  try {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const legacy =
      clients.some((client) => new URL(client.url).pathname === scope.pathname + "legacy/") ||
      !!(await caches.match(appUrl("legacy/")));
    const routes: Route[] = legacy ? ["", "legacy/"] : [""];
    for (const route of routes) {
      await populateCache(cache, route, undefined, AbortSignal.timeout(30000));
    }
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

async function activate() {
  const versions = (await caches.keys()).filter((name) => name.startsWith(cachePrefix));
  // The previous generation still serves hashed assets to tabs left open during an update.
  const previous = versions.slice(0, Math.max(0, versions.indexOf(cacheName) - 1));
  await Promise.all(previous.map((name) => caches.delete(name)));
  if (versions.length === 1) await self.clients.claim();
}

function openCache() {
  return caches.open(cacheName).catch(() => undefined);
}

async function navigation(request: Request, route: Route) {
  const cache = await openCache();
  const cached = await cache?.match(appUrl(route)).catch(() => undefined);
  if (cached) return { response: cached };

  const response = await fetch(request);
  if (cache && response.ok && !response.redirected) {
    const repair =
      repairs.get(route) ??
      populateCache(cache, route, response.clone()).finally(() => repairs.delete(route));
    repairs.set(route, repair);
    return { response, repair };
  }
  return { response };
}

async function cachedAsset(request: Request) {
  const cache = await openCache();
  return (await cache?.match(request).catch(() => undefined)) ?? fetch(request);
}

async function immutableAsset(request: Request) {
  const cache = await openCache();
  // Module requests can carry Origin even when cache.addAll did not. Only hashed, same-origin assets are invariant.
  const cached = await cache?.match(request, { ignoreVary: true }).catch(() => undefined);
  if (cached) return cached;

  const prepared = await packs.match(request).catch(() => undefined);
  if (prepared) return prepared;
  if (!immutableUrls.has(request.url)) {
    const versions = (await caches.keys().catch(() => [])).filter((name) =>
      name.startsWith(cachePrefix),
    );
    const previous = versions[versions.indexOf(cacheName) - 1];
    if (previous) {
      const response = await caches
        .open(previous)
        .then((cache) => cache.match(request, { ignoreVary: true }))
        .catch(() => undefined);
      if (response) return response;
    }
    return fetch(request);
  }

  const response = await fetch(request);
  if (
    cache &&
    response.ok &&
    !response.redirected &&
    !response.headers.get("content-type")?.includes("text/html")
  ) {
    await cache.put(request, response.clone()).catch(() => {
      // A quota failure still leaves the asset usable for the current request.
    });
  }
  return response;
}

// Activation alone does not guarantee the cache survived storage eviction.
// Check the active generation, including lazy translations and the conversion worker.
async function checkShell(online: boolean) {
  await repairs.get("");
  const cache = await caches.open(cacheName);
  const shell = await cache.match(appUrl(""));
  const manifest = await cache.match(appUrl("offline-required.json"));
  if (shell && manifest) {
    const urls = new Set((await cache.keys()).map((request) => request.url));
    const required: unknown = await manifest.json();
    if (Array.isArray(required) && required.length && required.every((url) => urls.has(url)))
      return true;
  }
  if (!online) return false;
  const task = repairs.get("") ?? populateCache(cache, "", shell).finally(() => repairs.delete(""));
  repairs.set("", task);
  await task;
  return true;
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));
self.addEventListener("message", (event) => {
  if (event.data?.type === "pastekit-code" && event.ports[0]) {
    event.waitUntil(
      packs
        .request(() => caches.open(cacheName), event.data)
        .catch(() => null)
        .then((value) => event.ports[0].postMessage(value)),
    );
  }
  if (event.data?.type === "check-pastekit" && event.ports[0]) {
    event.waitUntil(
      checkShell(event.data.online === true)
        .catch(() => false)
        .then((ok) => event.ports[0].postMessage(ok)),
    );
  }
  if (event.data === "activate-saved-update") event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  if (
    request.mode === "navigate" &&
    (url.pathname === scope.pathname || url.pathname === scope.pathname + "legacy/")
  ) {
    const result = navigation(request, url.pathname === scope.pathname ? "" : "legacy/");
    event.respondWith(result.then(({ response }) => response));
    event.waitUntil(
      result
        .then(({ repair }) => repair)
        .catch(() => {
          // A failed repair leaves this online response usable and can be retried on the next visit.
        }),
    );
  } else if (url.pathname.startsWith(immutablePath)) {
    event.respondWith(immutableAsset(request));
  } else if (favicon && url.href === appUrl(favicon.path)) {
    event.respondWith(cachedAsset(request));
  }
});
