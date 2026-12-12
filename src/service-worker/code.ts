import {
  codeStatus,
  filesFor,
  unusedFiles,
  type CodeManifest,
  type Pins,
  type CodeRequest,
} from "../lib/offline-code";

// Immutable module URLs are content hashed. Keep explicit selections across
// shell updates, checking each dependency against the active build on read.
export function codePacks(scope: URL, immutable: Set<string>) {
  const url = (path: string) => new URL(path, scope).href;
  const name = "pastekit-code:" + scope.pathname;
  const index = url("offline-code.json");
  const selection = url("offline-pins.json");
  async function install(shell: Cache, deadline?: AbortSignal) {
    const timeout = AbortSignal.timeout(8000);
    const response = await fetch(index, {
      cache: "no-store",
      redirect: "error",
      signal: deadline ? AbortSignal.any([deadline, timeout]) : timeout,
    });
    if (!response.ok) throw Error("Code index unavailable");
    const data: CodeManifest = await response.json();
    const paths = [...Object.values(data.languages), ...Object.values(data.themes)].flat();
    if (
      !paths.length ||
      paths.some(
        (path) =>
          !immutable.has(url(path)) || !path.endsWith(".js") || !Number.isFinite(data.sizes[path]),
      )
    )
      throw Error("Invalid code index");
    await shell.put(index, Response.json(data));
    return data;
  }

  async function handle(shell: Cache, { key, action }: CodeRequest) {
    const manifest: CodeManifest =
      (await (await shell.match(index))?.json()) ?? (await install(shell));
    const store = await caches.open(name);
    let pins: Pins = (await (await store.match(selection))?.json()) ?? {};
    if (action !== "list") {
      if (typeof key !== "string") throw Error("Missing selection");
      const files = filesFor(manifest, key);
      if (!files || !["save", "remove"].includes(action)) throw Error("Invalid selection");
      const next = { ...pins };
      const added: string[] = [];
      try {
        if (action === "save") {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 20000);
          try {
            for (const file of files) {
              const href = url(file);
              if (!immutable.has(href)) throw Error("Unknown asset");
              if (await store.match(href, { ignoreVary: true })) continue;
              const resource =
                (await shell.match(href, { ignoreVary: true })) ??
                (await fetch(href, { redirect: "error", signal: controller.signal }));
              if (!resource.ok || !resource.headers.get("content-type")?.includes("javascript"))
                throw Error("Missing code asset");
              await store.put(href, resource);
              added.push(file);
            }
          } finally {
            clearTimeout(timer);
          }
          next[key] = files;
        } else delete next[key];
        await store.put(selection, Response.json(next));
      } catch (error) {
        await Promise.allSettled(
          added.map((file) => store.delete(url(file), { ignoreVary: true })),
        );
        throw error;
      }
      pins = next;
    }

    // The worker can stop after committing the pins but before removing the
    // old files. Reconcile the dedicated pack cache even on a list request.
    const directory = url("_app/immutable/");
    const managed = new Set((await store.keys()).map((request) => request.url));
    const cached = [...managed]
      .filter((href) => href.startsWith(directory) && href.endsWith(".js"))
      .map((href) => href.slice(scope.href.length));
    for (const file of unusedFiles({ cached }, pins)) {
      await store.delete(url(file), { ignoreVary: true });
      managed.delete(url(file));
    }
    function paths(cached: Set<string>) {
      return new Set(Object.keys(manifest.sizes).filter((file) => cached.has(url(file))));
    }
    const automatic = new Set((await shell.keys()).map((request) => request.url));
    return codeStatus(manifest, pins, paths(managed), paths(automatic));
  }
  let queue = Promise.resolve();
  return {
    install,
    match: (request: Request) => caches.match(request, { cacheName: name, ignoreVary: true }),
    request(shell: () => Promise<Cache>, message: CodeRequest) {
      const result = queue.then(async () => handle(await shell(), message));
      queue = result.then(
        () => {},
        () => {},
      );
      return result;
    },
  };
}
