// ==========================================================
// DONNÉES : modèle, stockage (IndexedDB) et sauvegarde de secours
// ==========================================================

// Les statuts et les genres sont lus dans le formulaire :
// il n'y a ainsi qu'un seul endroit à modifier pour en ajouter un.
function lireOptions(selecteur) {
  return [...document.querySelectorAll(selecteur)]
    .filter((option) => option.value !== "")
    .map((option) => ({ valeur: option.value, libelle: option.textContent.trim() }));
}
const STATUTS = lireOptions("#statut option");
const TYPES = lireOptions("#type option");
const PUBLICS = lireOptions("#public option");
const GENRES = [...document.querySelectorAll('input[name="genres"]')].map((c) => ({
  valeur: c.value,
  libelle: c.parentElement.textContent.trim(),
}));

// Dictionnaire "value" -> texte affiché (ex. "slice_of_life" -> "Slice of Life")
const LIBELLES = Object.fromEntries(
  [...STATUTS, ...TYPES, ...PUBLICS, ...GENRES].map(({ valeur, libelle }) => [valeur, libelle])
);

// La liste en mémoire : c'est une copie de ce qui est enregistré dans la base
let animes = [];

function nouvelId() {
  return crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const trouver = (id) => animes.find((a) => a.id === id);

// Met en minuscules et retire les accents : "Épisode" et "episode" deviennent identiques
function normaliser(texte) {
  return texte
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function trouverDoublon(titre, idIgnore) {
  const cherche = normaliser(titre);
  return cherche ? animes.find((a) => a.id !== idIgnore && normaliser(a.titre) === cherche) : undefined;
}

// Liste des libellés de catégorie d'un titre : type, public cible puis genres
function categories(anime) {
  return [anime.type, anime.public, ...anime.genres].filter(Boolean).map((v) => LIBELLES[v]);
}

// ---------- Base de données du navigateur ----------
let base = null; // reste null si le stockage est indisponible

function ouvrirBase() {
  return new Promise((resoudre, rejeter) => {
    const demande = indexedDB.open("anime-vault", 1);
    demande.onupgradeneeded = () => demande.result.createObjectStore("animes", { keyPath: "id" });
    demande.onsuccess = () => resoudre(demande.result);
    demande.onerror = () => rejeter(demande.error);
  });
}

// Exécute une opération et attend qu'elle soit réellement écrite
function transaction(mode, operation) {
  if (!base) return Promise.resolve([]); // mode « mémoire seulement »
  return new Promise((resoudre, rejeter) => {
    const t = base.transaction("animes", mode);
    const demande = operation(t.objectStore("animes"));
    t.oncomplete = () => resoudre(demande?.result);
    t.onabort = t.onerror = () => rejeter(t.error);
  });
}

async function chargerDonnees() {
  base = await ouvrirBase();
  animes = await transaction("readonly", (magasin) => magasin.getAll());
}

// Titres supprimés (identifiant -> date), pour supprimer aussi sur les autres appareils
function lireSupprimes() {
  try {
    return JSON.parse(localStorage.getItem("vault-supprimes")) ?? {};
  } catch {
    return {};
  }
}
function noterSupprime(id, version) {
  const liste = lireSupprimes();
  if (version === null) delete liste[id];
  else liste[id] = version;
  try {
    localStorage.setItem("vault-supprimes", JSON.stringify(liste));
  } catch {
    // stockage indisponible
  }
}
const oublierSupprimes = () => localStorage.removeItem("vault-supprimes");

// Écrit sur l'appareil (tous ou aucun), puis met la mémoire à jour
async function ecrireLocal(liste) {
  await transaction("readwrite", (magasin) => {
    liste.forEach((anime) => magasin.put(anime));
  });
  liste.forEach((anime) => {
    noterSupprime(anime.id, null);
    const position = animes.findIndex((a) => a.id === anime.id);
    if (position === -1) animes.push(anime);
    else animes[position] = anime;
  });
}

async function retirerLocal(id, version) {
  await transaction("readwrite", (magasin) => {
    magasin.delete(id);
  });
  animes = animes.filter((a) => a.id !== id);
  noterSupprime(id, version);
}

// Changements faits par la personne : datés pour la synchronisation
const apresDate = (ancienne) => Math.max(Date.now(), (ancienne ?? 0) + 1);

async function enregistrer(...liste) {
  liste.forEach((anime) => {
    anime.version = apresDate(trouver(anime.id)?.version ?? lireSupprimes()[anime.id]);
  });
  await ecrireLocal(liste);
  window.planifierSync?.();
}

async function effacer(id) {
  await retirerLocal(id, apresDate(trouver(id)?.version));
  window.planifierSync?.();
}

// ---------- Sauvegarde de secours (fichier .json) ----------
function blobEnTexte(blob) {
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resoudre(lecteur.result);
    lecteur.onerror = () => rejeter(lecteur.error);
    lecteur.readAsDataURL(blob);
  });
}

async function creerSauvegarde() {
  const liste = await Promise.all(
    animes.map(async (a) => ({ ...a, jaquette: a.jaquette instanceof Blob ? await blobEnTexte(a.jaquette) : a.jaquette }))
  );
  return JSON.stringify({ application: "anime-vault", version: 1, animes: liste }, null, 2);
}

// Vérifie et nettoie un titre venant d'un fichier : on ne lui fait pas confiance
async function lireTitreImporte(brut) {
  if (!brut || typeof brut.titre !== "string" || !brut.titre.trim()) return null;

  const connu = (liste, v) => liste.some((o) => o.valeur === v);
  const entier = (v, mini, maxi = Infinity) => (Number.isInteger(v) && v >= mini && v <= maxi ? v : null);

  let jaquette = null;
  if (typeof brut.jaquette === "string" && brut.jaquette.startsWith("https://")) {
    jaquette = brut.jaquette;
  } else if (typeof brut.jaquette === "string" && brut.jaquette.startsWith("data:image/")) {
    try {
      jaquette = await (await fetch(brut.jaquette)).blob();
    } catch {
      jaquette = null; // image abîmée : le titre est gardé sans elle
    }
  }

  const episodes = entier(brut.episodes, 1);
  const vus = entier(brut.chapitreActuel, 0);

  return {
    id: typeof brut.id === "string" && brut.id ? brut.id : nouvelId(),
    titre: brut.titre.trim(),
    statut: connu(STATUTS, brut.statut) ? brut.statut : "nonTrie",
    note: entier(brut.note, 1, 10),
    saisons: entier(brut.saisons, 1),
    episodes,
    chapitreActuel: episodes !== null && vus !== null ? Math.min(vus, episodes) : vus,
    type: connu(TYPES, brut.type) ? brut.type : "",
    public: connu(PUBLICS, brut.public) ? brut.public : "",
    genres: Array.isArray(brut.genres) ? brut.genres.filter((g) => connu(GENRES, g)) : [],
    commentaires: typeof brut.commentaires === "string" ? brut.commentaires : "",
    favori: brut.favori === true,
    jaquette,
    dateModification: Number.isFinite(brut.dateModification) ? brut.dateModification : Date.now(),
  };
}

// Fusionne un fichier avec la liste : rien n'est supprimé, et pour un même
// identifiant on garde la version modifiée le plus récemment.
async function importerSauvegarde(texte) {
  const contenu = JSON.parse(texte);
  if (contenu?.application !== "anime-vault" || !Array.isArray(contenu.animes)) {
    throw new Error("format");
  }
  const lus = (await Promise.all(contenu.animes.map(lireTitreImporte))).filter(Boolean);
  const utiles = lus.filter((a) => !trouver(a.id) || a.dateModification > trouver(a.id).dateModification);
  await enregistrer(...utiles);
  return utiles.length;
}

// ---------- Exemples (seulement à la demande) ----------
function creerExemples() {
  const jour = 24 * 60 * 60 * 1000;
  const modele = (titre, statut, reste, age) => ({
    id: nouvelId(), titre, statut, note: null, saisons: null, episodes: null,
    chapitreActuel: null, type: "anime", public: "", genres: [], commentaires: "",
    favori: false, jaquette: null, dateModification: Date.now() - age * jour, ...reste,
  });
  return [
    modele("Exemple 1", "termine", { note: 9, saisons: 2, episodes: 24, chapitreActuel: 24, public: "shonen", genres: ["action"] }, 5),
    modele("Exemple 2", "enCours", { episodes: 120, chapitreActuel: 45, type: "scan", genres: ["action", "aventure"] }, 1),
    modele("Exemple 3", "aVoir", { public: "seinen", genres: ["drame"] }, 9),
  ];
}
