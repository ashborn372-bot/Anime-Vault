// ==========================================================
// ACTIONS ET DÉMARRAGE
// ==========================================================

// Toute écriture passe par ici : en cas d'échec, on le dit clairement
async function tenter(action) {
  try {
    await action();
    return true;
  } catch (erreur) {
    console.error(erreur);
    const message = "⚠ Échec de l'enregistrement : rien n'a été modifié.";
    if (popup.open) afficherInfo(message); // le toast serait caché derrière le pop-up
    else notifier(message);
    return false;
  }
}

// Remet un titre dans son état précédent, sauf s'il a changé entre-temps
function annulerVers(avant, apres) {
  return async () => {
    const actuel = trouver(avant.id);
    if (actuel !== apres) {
      notifier("Ce titre a changé depuis : annulation impossible.");
      return;
    }
    if (await tenter(() => enregistrer(avant))) {
      afficherAnimes();
      notifier("↩ Modification annulée");
    }
  };
}

function replacerFocus(id, classe) {
  galerie.querySelector(`[data-id="${CSS.escape(id)}"] ${classe}`)?.focus();
}

// Les clics rapides s'exécutent l'un après l'autre, sans en perdre
let file = Promise.resolve();
const aLaSuite = (action) => (file = file.then(action));

function avancer(id) {
  return aLaSuite(async () => {
    const avant = trouver(id);
    if (!avant) return;
    const apres = { ...avant, chapitreActuel: (avant.chapitreActuel ?? 0) + 1, dateModification: Date.now() };
    const fini = apres.episodes !== null && apres.chapitreActuel >= apres.episodes;
    apres.statut = fini ? "termine" : "enCours";

    if (!(await tenter(() => enregistrer(apres)))) return;
    afficherAnimes();
    notifier(
      fini ? `🎉 « ${apres.titre} » est terminé !` : `${apres.titre} : ${texteProgression(apres)}`,
      annulerVers(avant, apres)
    );
    replacerFocus(id, ".plus-un");
  });
}

function basculerFavori(id) {
  return aLaSuite(async () => {
    const avant = trouver(id);
    if (!avant) return;
    if (await tenter(() => enregistrer({ ...avant, favori: !avant.favori }))) {
      afficherAnimes();
      replacerFocus(id, ".coeur");
    }
  });
}

// ---------- Enregistrer le formulaire ----------
let envoiEnCours = false; // évite d'ajouter deux fois avec un double clic

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (envoiEnCours) return;
  envoiEnCours = true;
  try {
    const anime = lireFormulaire();
    if (!anime.titre) {
      afficherInfo("Le titre ne peut pas être vide.");
      return;
    }
    // On n'alerte que pour un nouveau titre ou un titre renommé
    const ancien = trouver(anime.id);
    const doublon = trouverDoublon(anime.titre, anime.id);
    if (doublon && (!ancien || normaliser(ancien.titre) !== normaliser(anime.titre))) {
      const ajouter = await demanderConfirmation(
        `« ${doublon.titre} » est déjà dans ton coffre. Enregistrer quand même ?`,
        "Enregistrer",
        "Revenir"
      );
      if (!ajouter) return;
    }
    if (!(await tenter(() => enregistrer(anime)))) return;
    afficherAnimes();
    popup.close();
    notifier(`✔ « ${anime.titre} » enregistré`);
  } finally {
    envoiEnCours = false;
  }
});

// ---------- Supprimer (avec confirmation, puis annulation possible) ----------
$("btn-supprimer").addEventListener("click", async () => {
  const anime = trouver(idEnEdition);
  if (!anime) return;
  if (!(await demanderConfirmation(`Supprimer « ${anime.titre} » du coffre ?`, "Supprimer", "Garder"))) return;
  if (!(await tenter(() => effacer(anime.id)))) return;

  afficherAnimes();
  popup.close();
  notifier(`🗑 « ${anime.titre} » supprimé`, async () => {
    if (trouver(anime.id)) return; // déjà revenu, par un import par exemple
    if (await tenter(() => enregistrer(anime))) {
      afficherAnimes();
      notifier(`↩ « ${anime.titre} » est revenu`);
    }
  });
});

async function chargerExemples() {
  if (await tenter(() => enregistrer(...creerExemples()))) afficherAnimes();
}

// ---------- Exporter / importer ----------
$("btn-exporter").addEventListener("click", async () => {
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([await creerSauvegarde()], { type: "application/json" }));
  lien.download = `anime-vault-${new Date().toLocaleDateString("fr-CA")}.json`;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
  notifier(`💾 ${animes.length} titre(s) exporté(s)`);
});

$("champ-import").addEventListener("change", async (event) => {
  const fichier = event.target.files[0];
  event.target.value = ""; // permet de réimporter le même fichier
  if (!fichier) return;
  try {
    const nombre = await importerSauvegarde(await fichier.text());
    afficherAnimes();
    notifier(`📥 ${nombre} titre(s) ajouté(s) ou mis à jour`);
  } catch (erreur) {
    console.error(erreur);
    notifier("⚠ Import impossible : ce fichier n'est pas une sauvegarde valide.");
  }
});

// ---------- « Que regarder ? » ----------
$("btn-hasard").addEventListener("click", () => {
  const candidats = animes.filter((a) => a.statut === "aVoir" || a.statut === "enPause");
  if (candidats.length === 0) {
    notifier("Rien « À voir » ni « En pause » pour l'instant.");
    return;
  }
  const anime = candidats[Math.floor(Math.random() * candidats.length)];

  champRecherche.value = "";
  filtreStatut = "tous";
  effacerGenres();
  afficherAnimes();
  const carte = galerie.querySelector(`[data-id="${CSS.escape(anime.id)}"]`);
  carte.classList.add("tiree");
  carte.scrollIntoView({ behavior: "smooth", block: "center" });
  notifier(`🎲 Ce soir : ${anime.titre}`);
});

// ---------- Recherche, tri, raccourcis ----------
champRecherche.addEventListener("input", afficherAnimes);
selectTri.addEventListener("change", afficherAnimes);

// N = nouveau titre, / = rechercher
document.addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[open]") || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.matches("input, textarea, select")) return;
  if (event.key === "n") {
    event.preventDefault();
    ouvrirAjout();
  } else if (event.key === "/") {
    event.preventDefault();
    champRecherche.focus();
  }
});

// ---------- Démarrage ----------
async function demarrer() {
  construireMenus();
  let vue = "galerie";
  try {
    if (localStorage.getItem("vault-vue") === "tableau") vue = "tableau";
  } catch {
    // stockage indisponible : on garde la galerie
  }
  choisirVue(vue);

  try {
    await chargerDonnees();
    navigator.storage?.persist?.(); // demande au navigateur de ne pas effacer les données
  } catch (erreur) {
    console.error(erreur);
    $("alerte-stockage").hidden = false;
  }
  afficherAnimes();
}
// Flèche « remonter » : visible seulement quand on est descendu
const btnHaut = $("btn-haut");
const majBtnHaut = () => (btnHaut.hidden = scrollY < 300);
addEventListener("scroll", majBtnHaut, { passive: true });
btnHaut.addEventListener("click", () => {
  const doux = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  scrollTo({ top: 0, behavior: doux ? "smooth" : "auto" });
});
majBtnHaut();

const donneesPretes = demarrer();
