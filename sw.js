// Internet d'abord (pour recevoir les mises à jour), copie gardée si on est hors ligne
const CACHE = "anime-vault-v7";
const FICHIERS = [
  "./", "index.html", "style.css", "config.js", "donnees.js", "affichage.js", "formulaire.js", "app.js",
  "partage.js", "sync.js", "jaquettes.js", "elastique.js", "animation.js", "hors-ligne.js", "manifest.webmanifest", "favicon.svg", "icone-192.png", "icone-512.png",
];
const POLICES = ["https://fonts.googleapis.com", "https://fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FICHIERS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const origine = new URL(request.url).origin;
  if (request.method !== "GET" || (origine !== location.origin && !POLICES.includes(origine))) return;

  event.respondWith(
    fetch(request)
      .then((reponse) => {
        if (reponse.ok) {
          const copie = reponse.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copie)));
        }
        return reponse;
      })
      .catch(async () => (await caches.match(request)) ?? Response.error())
  );
});
