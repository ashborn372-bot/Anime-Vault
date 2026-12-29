// ==========================================================
// AFFICHAGE : galerie, liste, statistiques, filtres, messages
// ==========================================================
const $ = (id) => document.getElementById(id);

const galerie = $("galerie");
const champRecherche = $("recherche");
const selectTri = $("tri");
const filtreMenu = $("filtre-menu");
const genresListe = $("genres-liste");
const boutonsVue = document.querySelectorAll("[data-vue]");

let filtreStatut = "tous";
const genresChoisis = new Set();
let genresTousRequis = false; // false = au moins un des genres ; true = tous

// Chaque fonction compare deux titres
const TRIS = {
  recent: (a, b) => b.dateModification - a.dateModification,
  titreAZ: (a, b) => a.titre.localeCompare(b.titre, "fr", { sensitivity: "base" }),
  titreZA: (a, b) => TRIS.titreAZ(b, a),
  note: (a, b) => (b.note ?? -1) - (a.note ?? -1), // les titres sans note à la fin
  favoris: (a, b) => Number(b.favori) - Number(a.favori) || TRIS.recent(a, b),
};

function creerElement(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  if (texte !== undefined) element.textContent = texte;
  return element;
}

function creerBouton(classe, texte, action) {
  const bouton = creerElement("button", classe, texte);
  bouton.type = "button";
  if (action) bouton.addEventListener("click", action);
  return bouton;
}

// ---------- Jaquettes ----------
// Une seule adresse temporaire par image, pour ne pas en recréer à chaque affichage
const adressesImages = new WeakMap();
function adresseImage(blob) {
  if (typeof blob === "string") return blob; // jaquette gardée sous forme d'adresse
  if (!adressesImages.has(blob)) adressesImages.set(blob, URL.createObjectURL(blob));
  return adressesImages.get(blob);
}

const initiale = (titre) => creerElement("span", "initiale", [...titre.trim()][0]?.toUpperCase() ?? "?");

// Sans image, on en dessine une : une couleur tirée du titre et sa première lettre
function remplirJaquette(element, titre, blob) {
  element.replaceChildren();
  let somme = 0;
  for (const lettre of titre) somme = (somme * 31 + lettre.codePointAt(0)) % 360;
  // 137° (angle d'or) : deux titres voisins reçoivent des couleurs bien différentes
  element.style.setProperty("--teinte", titre ? (somme * 137) % 360 : 330);

  if (blob) {
    const img = creerElement("img");
    img.src = adresseImage(blob);
    img.alt = "";
    // Adresse devenue inaccessible (hors ligne, image retirée) : retour à l'initiale
    img.addEventListener("error", () => img.replaceWith(initiale(titre)));
    element.append(img);
  } else {
    element.append(initiale(titre));
  }
}

// ---------- Progression ----------
function pourcentage(actuel, total) {
  if (actuel === null || total === null || total <= 0) return null;
  return Math.min(100, Math.round((actuel / total) * 100));
}

function texteProgression(anime) {
  if (anime.chapitreActuel === null) return "—";
  return anime.episodes !== null ? `${anime.chapitreActuel} / ${anime.episodes}` : String(anime.chapitreActuel);
}

// ---------- Filtrage ----------
function passeFiltres(anime, terme) {
  if (filtreStatut !== "tous" && anime.statut !== filtreStatut) return false;

  if (genresChoisis.size > 0) {
    const choisis = [...genresChoisis];
    const aLeGenre = (g) => anime.genres.includes(g);
    if (!(genresTousRequis ? choisis.every(aLeGenre) : choisis.some(aLeGenre))) return false;
  }

  const texte = [anime.titre, LIBELLES[anime.statut], ...categories(anime), anime.commentaires];
  return normaliser(texte.join(" ")).includes(terme);
}

// ---------- Une carte de la galerie ----------
function creerCarte(anime) {
  const carte = creerElement("li", "carte");
  carte.dataset.id = anime.id;

  const ouvrir = creerBouton("carte-ouvrir", "", () => ouvrirModification(anime.id));
  ouvrir.title = anime.commentaires || "Cliquer pour modifier";
  ouvrir.setAttribute("aria-label", `Modifier ${anime.titre}`);

  const jaquette = creerElement("div", "jaquette");
  remplirJaquette(jaquette, anime.titre, anime.jaquette);
  jaquette.append(creerElement("span", `statut ${anime.statut}`, LIBELLES[anime.statut]));
  if (anime.note !== null) jaquette.append(creerElement("span", "badge-note", `★ ${anime.note}`));

  const coeur = creerBouton("coeur", "♥", () => basculerFavori(anime.id));
  coeur.setAttribute("aria-pressed", String(anime.favori));
  coeur.setAttribute("aria-label", `Coup de cœur : ${anime.titre}`);

  const barre = creerElement("div", "barre");
  const remplissage = creerElement("span");
  remplissage.style.width = `${pourcentage(anime.chapitreActuel, anime.episodes) ?? 0}%`;
  barre.append(remplissage);

  const pied = creerElement("div", "carte-pied");
  pied.append(creerElement("span", "", texteProgression(anime)));

  // « +1 » seulement tant qu'il reste quelque chose à voir
  if (anime.episodes === null || (anime.chapitreActuel ?? 0) < anime.episodes) {
    const plusUn = creerBouton("plus-un", "+1", () => avancer(anime.id));
    plusUn.setAttribute("aria-label", `Un épisode de plus : ${anime.titre}`);
    pied.append(plusUn);
  }

  const infos = creerElement("div", "carte-infos");
  infos.append(
    creerElement("h3", "", anime.titre),
    creerElement("p", "carte-categorie", categories(anime).join(" · ") || "Sans catégorie"),
    creerElement("p", "carte-saisons", anime.saisons ? `${anime.saisons} saison${anime.saisons > 1 ? "s" : ""}` : ""),
    barre,
    pied
  );
  carte.append(jaquette, infos, ouvrir, coeur);
  return carte;
}

// ---------- Statistiques ----------
function afficherStats() {
  const notes = animes.filter((a) => a.note !== null).map((a) => a.note);
  const moyenne = notes.length
    ? (notes.reduce((s, n) => s + n, 0) / notes.length).toFixed(1).replace(".", ",")
    : "—";

  const donnees = [
    [animes.length, "Titres"],
    [animes.filter((a) => a.statut === "enCours").length, "En cours"],
    [animes.filter((a) => a.statut === "termine").length, "Terminés"],
    [animes.reduce((s, a) => s + (a.chapitreActuel ?? 0), 0), "Vus / lus"],
    [moyenne, "Note moy."],
  ];
  $("stats").replaceChildren(
    ...donnees.map(([valeur, libelle]) => {
      const bloc = creerElement("div", "stat");
      bloc.append(creerElement("strong", "", valeur), creerElement("span", "", libelle));
      return bloc;
    })
  );
}

// ---------- Affichage complet ----------
function afficherMessageVide(texte, avecExemples) {
  const element = creerElement("li", "galerie-vide");
  element.append(creerElement("p", "", texte));
  if (avecExemples) element.append(creerBouton("btn-hasard", "Charger des exemples", chargerExemples));
  galerie.append(element);
}

function afficherAnimes() {
  galerie.replaceChildren();
  afficherStats();
  mettreAJourFiltres();

  const terme = normaliser(champRecherche.value);
  const resultats = animes.filter((a) => passeFiltres(a, terme)).sort(TRIS[selectTri.value]);
  const filtreActif = terme !== "" || filtreStatut !== "tous" || genresChoisis.size > 0;

  $("compteur").textContent = filtreActif
    ? `${resultats.length} résultat${resultats.length > 1 ? "s" : ""} sur ${animes.length}`
    : animes.length === 0
      ? "Aucun titre"
      : `${animes.length} titre${animes.length > 1 ? "s" : ""}`;

  if (animes.length === 0) {
    afficherMessageVide("Ton coffre est vide. Ajoute un titre avec le bouton +.", true);
  } else if (resultats.length === 0) {
    afficherMessageVide("Aucun titre ne correspond à cette recherche ou à ces filtres.");
  } else {
    galerie.append(...resultats.map(creerCarte));
  }
}

// ---------- Menus déroulants (statut et genres) ----------
const menus = [
  { conteneur: $("filtre-statut"), bouton: $("filtre-bouton"), menu: filtreMenu },
  { conteneur: $("filtre-genres"), bouton: $("genres-bouton"), menu: $("genres-menu") },
];

function basculerMenu({ bouton, menu }, ouvrir) {
  menu.hidden = !ouvrir;
  bouton.setAttribute("aria-expanded", String(ouvrir));
}
const fermerTousLesMenus = () => menus.forEach((m) => basculerMenu(m, false));

menus.forEach((m) => {
  m.bouton.addEventListener("click", () => {
    const ouvrir = m.menu.hidden;
    fermerTousLesMenus();
    basculerMenu(m, ouvrir);
  });
});
document.addEventListener("click", (event) => {
  if (!menus.some((m) => m.conteneur.contains(event.target))) fermerTousLesMenus();
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const ouvert = menus.find((m) => !m.menu.hidden);
  if (ouvert) {
    fermerTousLesMenus();
    ouvert.bouton.focus();
  }
});

function construireMenus() {
  [{ valeur: "tous", libelle: "Tous" }, ...STATUTS].forEach(({ valeur, libelle }) => {
    const bouton = creerBouton("filtre-option", "", () => {
      filtreStatut = valeur;
      fermerTousLesMenus();
      afficherAnimes();
    });
    bouton.dataset.valeur = valeur;
    bouton.append(
      creerElement("span", `point ${valeur}`),
      creerElement("span", "filtre-texte", libelle),
      creerElement("span", "compte")
    );
    const li = creerElement("li");
    li.append(bouton);
    filtreMenu.append(li);
  });

  GENRES.forEach(({ valeur, libelle }) => {
    const label = creerElement("label", "genre-option");
    const caseCocher = creerElement("input");
    caseCocher.type = "checkbox";
    caseCocher.value = valeur;
    caseCocher.addEventListener("change", () => {
      if (caseCocher.checked) genresChoisis.add(valeur);
      else genresChoisis.delete(valeur);
      afficherAnimes();
    });
    label.append(caseCocher, ` ${libelle}`);
    genresListe.append(label);
  });
}

function mettreAJourFiltres() {
  filtreMenu.querySelectorAll(".filtre-option").forEach((bouton) => {
    const valeur = bouton.dataset.valeur;
    const nombre = valeur === "tous" ? animes.length : animes.filter((a) => a.statut === valeur).length;
    bouton.querySelector(".compte").textContent = nombre;
    bouton.setAttribute("aria-pressed", String(valeur === filtreStatut));
    if (valeur === filtreStatut) {
      $("filtre-point").className = `point ${valeur}`;
      $("filtre-libelle").textContent = LIBELLES[valeur] ?? "Tous";
      $("filtre-compte").textContent = nombre;
    }
  });
  $("genres-compte").textContent = genresChoisis.size;
  $("genres-compte").hidden = genresChoisis.size === 0;
}

function effacerGenres() {
  genresChoisis.clear();
  genresListe.querySelectorAll("input").forEach((c) => (c.checked = false));
}
$("genres-effacer").addEventListener("click", () => {
  effacerGenres();
  afficherAnimes();
});
$("genres-tous").addEventListener("change", (event) => {
  genresTousRequis = event.target.checked;
  afficherAnimes();
});

// ---------- Vue galerie ou liste ----------
function choisirVue(vue) {
  galerie.classList.toggle("liste", vue === "tableau"); // mêmes cartes, en lignes
  boutonsVue.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.vue === vue)));
  try {
    localStorage.setItem("vault-vue", vue);
  } catch {
    // stockage indisponible : la vue ne sera simplement pas retenue
  }
}
boutonsVue.forEach((b) => b.addEventListener("click", () => choisirVue(b.dataset.vue)));

// ---------- Messages, avec bouton « Annuler » si besoin ----------
let minuterieToast;
let annulation = null;

function notifier(message, annuler = null) {
  annulation = annuler;
  $("toast-texte").textContent = message;
  $("toast-annuler").hidden = annuler === null;
  $("toast").classList.add("visible");
  clearTimeout(minuterieToast);
  minuterieToast = setTimeout(cacherMessage, annuler ? 7000 : 3000);
}

function cacherMessage() {
  annulation = null;
  $("toast").classList.remove("visible");
  $("toast-annuler").hidden = true;
}

$("toast-annuler").addEventListener("click", async () => {
  const action = annulation;
  cacherMessage();
  if (action) await action();
});

// ---------- Fenêtre de confirmation ----------
function demanderConfirmation(texte, libelleOui, libelleNon) {
  const fenetre = $("popup-confirmation");
  $("texte-confirmation").textContent = texte;
  $("confirmation-oui").textContent = libelleOui;
  $("confirmation-non").textContent = libelleNon;
  fenetre.returnValue = "";
  fenetre.showModal();
  return new Promise((resoudre) => {
    fenetre.addEventListener("close", () => resoudre(fenetre.returnValue === "oui"), { once: true });
  });
}
