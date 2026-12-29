// ==========================================================
// FORMULAIRE : la page d'enregistrement
// ==========================================================
const popup = $("popup-ajout");
const form = $("form-ajout");
const champs = form.elements;
const apercu = $("apercu");
const champJaquette = $("jaquette");
const choixStatut = $("choix-statut");
const etoiles = $("etoiles");
const infoStatut = $("info-statut");

let idEnEdition = null; // null = on ajoute un nouveau titre
let jaquetteEnCours = null; // image choisie (Blob) ou null

const nombreOuNull = (valeur) => (valeur === "" ? null : Number(valeur));

function afficherInfo(texte) {
  infoStatut.textContent = texte;
  infoStatut.hidden = false;
}

// Le statut suit la progression :
// - progression = total  -> « Terminé »
// - un titre « Terminé » dont la progression n'atteint plus le total -> « En cours »
function ajusterStatutSelonProgression() {
  const total = nombreOuNull(champs["episodes"].value);
  const actuel = nombreOuNull(champs["chapitre_actuel"].value);
  if (total === null || actuel === null) return;
  const statut = champs["statut"];

  if (actuel >= total && statut.value !== "termine") {
    statut.value = "termine";
    afficherInfo("Le statut est passé à « Terminé » : la progression a atteint le total.");
  } else if (actuel < total && statut.value === "termine") {
    statut.value = "enCours";
    afficherInfo("Le statut est repassé à « En cours » : la progression n'atteint plus le total.");
  }
}

// Met pastilles, étoiles, barre, jaquette et alerte de doublon en accord avec les champs
function synchroniserFormulaire() {
  champs["chapitre_actuel"].max = champs["episodes"].value;

  choixStatut.querySelectorAll(".puce").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.valeur === champs["statut"].value));
  });

  const note = nombreOuNull(champs["note"].value);
  [...etoiles.children].forEach((b, i) => {
    b.classList.toggle("pleine", note !== null && i < note);
    b.setAttribute("aria-pressed", String(note === i + 1));
  });
  $("note-texte").textContent = note === null ? "Pas de note" : `${note}/10`;

  const avancement = pourcentage(
    nombreOuNull(champs["chapitre_actuel"].value),
    nombreOuNull(champs["episodes"].value)
  );
  $("apercu-barre").style.width = `${avancement ?? 0}%`;

  remplirJaquette(apercu, champs["titre"].value, jaquetteEnCours);
  $("btn-retirer-jaquette").hidden = jaquetteEnCours === null;

  const doublon = trouverDoublon(champs["titre"].value, idEnEdition);
  $("alerte-doublon").hidden = !doublon;
  if (doublon) {
    $("alerte-doublon").textContent =
      `⚠ « ${doublon.titre} » est déjà dans ton coffre (${LIBELLES[doublon.statut]}).`;
  }
  proposerJaquettes();
}

STATUTS.forEach(({ valeur, libelle }) => {
  const bouton = creerBouton(`puce ${valeur}`, "", () => {
    champs["statut"].value = valeur;
    infoStatut.hidden = true;
    synchroniserFormulaire();
  });
  bouton.dataset.valeur = valeur;
  bouton.append(creerElement("span", "point"), libelle);
  choixStatut.append(bouton);
});

for (let n = 1; n <= 10; n++) {
  const bouton = creerBouton("etoile", "★", () => {
    champs["note"].value = champs["note"].value === String(n) ? "" : n; // recliquer efface
    synchroniserFormulaire();
  });
  bouton.setAttribute("aria-label", `${n} sur 10`);
  etoiles.append(bouton);
}

// « Où j'en suis » ne peut pas dépasser le nombre d'épisodes ou de chapitres
function limiterProgression() {
  const total = nombreOuNull(champs["episodes"].value);
  const actuel = nombreOuNull(champs["chapitre_actuel"].value);
  if (total === null || total < 1 || actuel === null || actuel <= total) return;
  champs["chapitre_actuel"].value = total;
  afficherInfo(`« Où j'en suis » est limité à ${total}, le total saisi.`);
}
champs["chapitre_actuel"].addEventListener("input", limiterProgression);
// le total n'est vérifié qu'une fois sa saisie finie : « 1 » précède « 12 »
champs["episodes"].addEventListener("change", () => {
  limiterProgression();
  ajusterStatutSelonProgression();
  synchroniserFormulaire();
});

champs["episodes"].addEventListener("input", ajusterStatutSelonProgression);
champs["chapitre_actuel"].addEventListener("input", ajusterStatutSelonProgression);
form.addEventListener("input", synchroniserFormulaire);

// Boutons − et +
form.querySelectorAll("[data-pas]").forEach((bouton) => {
  bouton.addEventListener("click", () => {
    const champ = champs[bouton.dataset.cible];
    const mini = Number(champ.min);
    const maxi = champ.max === "" ? Infinity : Number(champ.max);
    const depart = champ.value === "" ? mini - 1 : Number(champ.value);
    champ.value = Math.max(mini, Math.min(maxi, depart + Number(bouton.dataset.pas)));
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    champ.dispatchEvent(new Event("change", { bubbles: true }));
  });
});

// Jaquette : réduite à 400 px de large avant d'être gardée
async function reduireImage(source) {
  const image = await createImageBitmap(source);
  const echelle = Math.min(1, 400 / image.width);
  const toile = document.createElement("canvas");
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  toile.getContext("2d").drawImage(image, 0, 0, toile.width, toile.height);
  return new Promise((r) => toile.toBlob(r, "image/jpeg", 0.85));
}
champJaquette.addEventListener("change", async () => {
  const fichier = champJaquette.files[0];
  if (!fichier) return;
  try {
    jaquetteEnCours = await reduireImage(fichier);
    synchroniserFormulaire();
  } catch {
    afficherInfo("Ce fichier n'est pas une image lisible.");
  }
});
$("btn-retirer-jaquette").addEventListener("click", () => {
  jaquetteEnCours = null;
  champJaquette.value = "";
  synchroniserFormulaire();
});

// ---------- Ouverture ----------
function ouvrirAjout() {
  idEnEdition = null;
  $("titre-popup").textContent = "Nouveau titre";
  $("btn-supprimer").hidden = true;
  synchroniserFormulaire();
  popup.showModal();
}

function ouvrirModification(id) {
  const anime = trouver(id);
  if (!anime) return;
  idEnEdition = id;
  $("titre-popup").textContent = "Modifier le titre";
  $("btn-supprimer").hidden = false;

  champs["titre"].value = anime.titre;
  champs["statut"].value = anime.statut;
  champs["note"].value = anime.note ?? "";
  champs["saisons"].value = anime.saisons ?? "";
  champs["episodes"].value = anime.episodes ?? "";
  champs["chapitre_actuel"].value = anime.chapitreActuel ?? "";
  champs["type"].value = anime.type;
  champs["public_cible"].value = anime.public;
  form.querySelectorAll('input[name="genres"]').forEach((c) => (c.checked = anime.genres.includes(c.value)));
  champs["commentaires"].value = anime.commentaires;
  champs["favori"].checked = anime.favori;
  jaquetteEnCours = anime.jaquette;

  limiterProgression(); // corrige un ancien titre qui dépasserait
  synchroniserFormulaire();
  popup.showModal();
}

function lireFormulaire() {
  limiterProgression();
  return {
    id: idEnEdition ?? nouvelId(),
    titre: champs["titre"].value.trim(),
    statut: champs["statut"].value,
    note: nombreOuNull(champs["note"].value),
    saisons: nombreOuNull(champs["saisons"].value),
    episodes: nombreOuNull(champs["episodes"].value),
    chapitreActuel: nombreOuNull(champs["chapitre_actuel"].value),
    type: champs["type"].value,
    public: champs["public_cible"].value,
    genres: [...form.querySelectorAll('input[name="genres"]:checked')].map((c) => c.value),
    commentaires: champs["commentaires"].value.trim(),
    favori: champs["favori"].checked,
    jaquette: jaquetteEnCours,
    dateModification: Date.now(),
  };
}

// ---------- Fermeture ----------
$("btn-ajouter").addEventListener("click", ouvrirAjout);
$("btn-annuler").addEventListener("click", () => popup.close());
$("btn-fermer").addEventListener("click", () => popup.close());

popup.addEventListener("close", () => {
  form.reset();
  champs["note"].value = ""; // reset ne vide pas un champ caché
  jaquetteEnCours = null;
  infoStatut.hidden = true;
  idEnEdition = null;
});

// Fermer en cliquant sur le fond flou (pas avec le clavier)
function estDansLePopup(event) {
  const r = popup.getBoundingClientRect();
  return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
}
let appuiSurLeFond = false;
popup.addEventListener("mousedown", (event) => {
  appuiSurLeFond = event.target === popup && !estDansLePopup(event);
});
popup.addEventListener("click", (event) => {
  if (appuiSurLeFond && event.target === popup && !estDansLePopup(event)) popup.close();
});
