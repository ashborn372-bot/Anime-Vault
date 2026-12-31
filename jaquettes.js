// ==========================================================
// JAQUETTES PROPOSÉES : cherchées sur Kitsu d'après le titre saisi
// ==========================================================
// Pour réserver plus tard les propositions aux comptes connectés,
// il suffira de changer cette fonction.
const propositionsAutorisees = () => navigator.onLine;

const KITSU = ["https://kitsu.io/api/edge", "https://kitsu.app/api/edge"];
const zonePropositions = $("propositions");
const listePropositions = $("propositions-liste");
const etatPropositions = $("propositions-etat");

const resultatsGardes = new Map(); // une même recherche n'est faite qu'une fois
let rechercheActuelle = "";
let minuterie = null;
let choixActuel = 0; // sert à ignorer un téléchargement devenu inutile

async function chercherJaquettes(categorie, titre) {
  for (const hote of KITSU) {
    try {
      const reponse = await fetch(
        `${hote}/${categorie}?filter[text]=${encodeURIComponent(titre)}&page[limit]=8`,
        { headers: { Accept: "application/vnd.api+json" }, signal: AbortSignal.timeout(8000) }
      );
      if (!reponse.ok) continue;
      const { data } = await reponse.json();
      return data
        .map(({ id, attributes: a }) => ({
          id,
          categorie,
          infos: a, // épisodes, chapitres, format...
          titre: a.canonicalTitle,
          vignette: a.posterImage?.small ?? a.posterImage?.tiny,
          image: a.posterImage?.large ?? a.posterImage?.medium ?? a.posterImage?.original,
        }))
        .filter((r) => r.vignette && r.image);
    } catch {
      // adresse injoignable : on essaie la suivante
    }
  }
  throw new Error("injoignable");
}

function afficherPropositions(resultats) {
  listePropositions.replaceChildren();
  etatPropositions.textContent = resultats.length
    ? "Touche une jaquette pour l'utiliser"
    : "Aucune jaquette trouvée pour ce titre.";
  resultats.forEach((resultat) => {
    const bouton = creerBouton("proposition", "", () => choisirProposition(resultat, bouton));
    bouton.setAttribute("aria-label", `Utiliser la jaquette de ${resultat.titre}`);
    bouton.title = resultat.titre;
    const img = creerElement("img");
    img.src = resultat.vignette;
    img.alt = "";
    bouton.append(img, creerElement("span", "", resultat.titre));
    listePropositions.append(bouton);
  });
}

async function choisirProposition(resultat, bouton) {
  const numero = ++choixActuel;
  etatPropositions.textContent = "Récupération des informations…";
  const complement = completerInfos(resultat, numero); // en même temps que l'image
  try {
    const image = await recupererImage(resultat);
    if (numero !== choixActuel) return;
    jaquetteEnCours = image;
    champJaquette.value = "";
    listePropositions.querySelectorAll(".proposition").forEach((b) => b.setAttribute("aria-pressed", String(b === bouton)));
    synchroniserFormulaire();
    const message = typeof image === "string" ? "Jaquette choisie (visible avec internet)." : "Jaquette choisie.";
    const suite = await complement;
    if (numero === choixActuel) etatPropositions.textContent = message + suite;
  } catch {
    const suite = await complement;
    if (numero === choixActuel) etatPropositions.textContent = "Impossible de récupérer cette image." + suite;
  }
}

// ---------- Épisodes et saisons ----------
// Kitsu a une fiche par saison : on suit les liens « préquelle » et « suite »
const FICHES_MAX = 15;
const saisonsGardees = new Map();

async function lireSuites(id) {
  for (const hote of KITSU) {
    try {
      const reponse = await fetch(`${hote}/anime/${id}/media-relationships?include=destination&page[limit]=20`, {
        headers: { Accept: "application/vnd.api+json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!reponse.ok) continue;
      const { data, included = [] } = await reponse.json();
      return data
        .filter((lien) => ["prequel", "sequel"].includes(lien.attributes.role))
        .map((lien) => lien.relationships.destination.data)
        .map((cible) => included.find((f) => f.type === "anime" && cible?.type === "anime" && f.id === cible.id))
        .filter(Boolean);
    } catch {
      // adresse injoignable : on essaie la suivante
    }
  }
  throw new Error("injoignable");
}

async function chercherSaisons({ id, categorie, infos }) {
  // Scans et webtoons : des chapitres, mais pas de saisons
  if (categorie === "manga") return { episodes: infos.chapterCount ?? null, saisons: null };
  if (saisonsGardees.has(id)) return saisonsGardees.get(id);

  const fiches = new Map([[id, infos]]);
  const aVisiter = [id];
  while (aVisiter.length) {
    for (const fiche of await lireSuites(aVisiter.shift())) {
      if (fiches.has(fiche.id)) continue;
      if (fiches.size >= FICHES_MAX) throw new Error("série trop longue");
      fiches.set(fiche.id, fiche.attributes);
      aVisiter.push(fiche.id);
    }
  }

  // Films, OAV et saisons pas encore diffusées ne comptent pas
  const saisons = [...fiches.values()].filter(
    (f) => ["TV", "ONA"].includes(f.subtype) && ["finished", "current"].includes(f.status)
  );
  const resultat = saisons.length
    ? {
        saisons: saisons.length,
        // un seul total inconnu (série en cours) : mieux vaut laisser vide que faux
        episodes: saisons.every((f) => f.episodeCount) ? saisons.reduce((s, f) => s + f.episodeCount, 0) : null,
      }
    : { saisons: null, episodes: infos.episodeCount ?? null }; // un film, par exemple
  saisonsGardees.set(id, resultat);
  return resultat;
}

// On ne remplace jamais une valeur saisie à la main
function preremplir(nom, valeur) {
  const champ = champs[nom];
  if (champ.value !== "" && !champ.dataset.auto) return;
  // un total plus petit que la progression saisie serait sûrement faux
  if (nom === "episodes" && valeur !== null && valeur < Number(champs["chapitre_actuel"].value)) valeur = null;
  champ.value = valeur ?? "";
  if (valeur === null) delete champ.dataset.auto;
  else champ.dataset.auto = "oui";
}

async function completerInfos(resultat, numero) {
  let infos;
  try {
    infos = await chercherSaisons(resultat);
  } catch {
    infos = null;
  }
  if (numero !== choixActuel) return "";
  preremplir("episodes", infos?.episodes ?? null);
  preremplir("saisons", infos?.saisons ?? null);
  ajusterStatutSelonProgression();
  synchroniserFormulaire();
  if (!infos) return " Épisodes et saisons introuvables : saisis-les à la main.";
  return infos.episodes === null ? " Total inconnu : saisis-le si tu le connais." : " Vérifie épisodes et saisons.";
}

// Dès que la personne corrige un champ, il n'est plus « automatique »
["episodes", "saisons"].forEach((nom) =>
  champs[nom].addEventListener("input", () => delete champs[nom].dataset.auto)
);

// De préférence une copie de l'image (visible hors ligne). Si le site refuse
// la copie, on garde son adresse : l'affichage, lui, reste autorisé.
async function recupererImage({ image, vignette }) {
  try {
    const reponse = await fetch(image, { signal: AbortSignal.timeout(10000) });
    if (!reponse.ok) throw new Error("image");
    return await reduireImage(await reponse.blob());
  } catch {
    for (const adresse of [image, vignette]) {
      const essai = new Image();
      essai.src = adresse;
      try {
        await essai.decode();
        return adresse;
      } catch {
        // on essaie l'adresse suivante
      }
    }
    throw new Error("image");
  }
}

// Attend que la saisie s'arrête avant de chercher
function proposerJaquettes() {
  const titre = champs["titre"].value.trim();
  const categorie = ["scan", "webtoon"].includes(champs["type"].value) ? "manga" : "anime";
  const recherche = titre.length >= 3 && propositionsAutorisees() ? `${categorie}|${titre.toLowerCase()}` : "";
  if (recherche === rechercheActuelle) return;
  rechercheActuelle = recherche;
  clearTimeout(minuterie);
  choixActuel++;
  listePropositions.replaceChildren();
  zonePropositions.hidden = !recherche;
  if (!recherche) return;
  etatPropositions.textContent = "Recherche de jaquettes…";

  minuterie = setTimeout(async () => {
    try {
      const resultats = resultatsGardes.get(recherche) ?? (await chercherJaquettes(categorie, titre));
      resultatsGardes.set(recherche, resultats);
      if (recherche === rechercheActuelle) afficherPropositions(resultats);
    } catch {
      if (recherche !== rechercheActuelle) return;
      etatPropositions.textContent = "Propositions indisponibles pour le moment.";
      rechercheActuelle = "?"; // permet de réessayer à la prochaine frappe
    }
  }, 600);
}

form.addEventListener("change", proposerJaquettes);
window.addEventListener("online", proposerJaquettes);
window.addEventListener("offline", proposerJaquettes);
popup.addEventListener("close", () => {
  clearTimeout(minuterie);
  choixActuel++;
  rechercheActuelle = "";
  zonePropositions.hidden = true;
  listePropositions.replaceChildren();
  delete champs["episodes"].dataset.auto;
  delete champs["saisons"].dataset.auto;
});
