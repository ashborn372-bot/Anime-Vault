// ==========================================================
// PARTAGER (PDF) : la fenêtre « Partager / Sauvegarder »
// ==========================================================
const popupPartage = $("popup-partage");
const zoneImpression = $("impression");
const titrePage = document.title;

$("btn-partager").addEventListener("click", () => popupPartage.showModal());
$("partage-fermer").addEventListener("click", () => popupPartage.close());
popupPartage.addEventListener("click", (event) => {
  if (event.target === popupPartage) popupPartage.close(); // clic sur le fond
});

// La fenêtre se ferme pour que le message de confirmation soit visible
$("btn-exporter").addEventListener("click", () => popupPartage.close());
$("champ-import").addEventListener("change", () => popupPartage.close());

const FILTRES_PARTAGE = {
  tous: () => true,
  favoris: (a) => a.favori,
  termine: (a) => a.statut === "termine",
  aVoir: (a) => a.statut === "aVoir",
};

// Une ligne du PDF
function creerFiche(anime, avecCommentaires) {
  const fiche = creerElement("article");

  let vignette;
  if (anime.jaquette) {
    vignette = creerElement("img", "vignette");
    vignette.src = adresseImage(anime.jaquette);
    vignette.alt = "";
  } else {
    vignette = creerElement("div", "vignette", [...anime.titre][0].toUpperCase());
  }

  const details = [LIBELLES[anime.statut]];
  if (anime.note !== null) details.push(`Note : ${anime.note}/10`);
  if (anime.chapitreActuel !== null) details.push(`Progression : ${texteProgression(anime)}`);
  if (anime.favori) details.push("♥ Coup de cœur");

  const texte = creerElement("div");
  texte.append(
    creerElement("h2", "", anime.titre),
    creerElement("p", "", details.join("  •  ")),
    creerElement("p", "", categories(anime).join(", "))
  );
  if (avecCommentaires && anime.commentaires) {
    texte.append(creerElement("p", "commentaire", anime.commentaires));
  }

  fiche.append(vignette, texte);
  return fiche;
}

function nettoyerImpression() {
  document.body.classList.remove("imprime-liste");
  zoneImpression.replaceChildren();
  document.title = titrePage;
}
window.addEventListener("afterprint", nettoyerImpression);

$("btn-pdf").addEventListener("click", async () => {
  const choix = $("partage-choix");
  const liste = animes.filter(FILTRES_PARTAGE[choix.value]).sort(TRIS.titreAZ);
  popupPartage.close();
  if (liste.length === 0) {
    notifier("Aucun titre dans cette sélection.");
    return;
  }

  nettoyerImpression();
  zoneImpression.append(
    creerElement("h1", "", "ANIME VAULT"),
    creerElement("p", "", `${choix.selectedOptions[0].text} : ${liste.length} titre${liste.length > 1 ? "s" : ""}`),
    ...liste.map((a) => creerFiche(a, $("partage-commentaires").checked))
  );
  // On attend les images, sinon elles manqueraient dans le PDF
  await Promise.all([...zoneImpression.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));

  document.body.classList.add("imprime-liste");
  document.title = "Anime Vault - ma liste"; // nom proposé pour le fichier PDF
  window.print();
});
