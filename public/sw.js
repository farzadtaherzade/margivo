const shell = "margivo-shell-1";
self.oninstall = (e) => e.waitUntil(self.skipWaiting());
self.onactivate = (e) => e.waitUntil(self.clients.claim());
self.onfetch = (e) => {
  const req = e.request,
    url = new URL(req.url);
  if (url.origin !== location.origin || req.method !== "GET") return;
  const ui =
    url.pathname === "/" ||
    url.pathname.startsWith("/assets/") ||
    url.pathname === "/mark.svg" ||
    url.pathname === "/assets.json";
  e.respondWith(
    (async () => {
      try {
        const r = await fetch(req);
        if (ui && r.ok) {
          const cache = await caches.open(shell);
          await cache.put(req, r.clone());
        }
        return r;
      } catch {
        const cache = await caches.open(ui ? shell : "margivo-books");
        return (
          (await cache.match(req)) || new Response("Offline", { status: 503 })
        );
      }
    })(),
  );
};
