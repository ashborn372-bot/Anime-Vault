// Mode hors ligne : seulement pour le site en ligne (HTTPS), pas pour un fichier ouvert en local
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch((erreur) => console.warn("Mode hors ligne indisponible", erreur));
}
