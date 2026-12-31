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
          titre: a.canonicalTitle,
          total: a.episodeCount ?? a.chapterCount,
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

const auto = {}; // dernières valeurs remplies automatiquement

function remplir(nom, valeur) {
  const champ = champs[nom];
  // on n'écrase pas un nombre saisi à la main
  if (champ.value !== "" && champ.value !== auto[nom]) return;
  auto[nom] = valeur ? String(valeur) : "";
  champ.value = auto[nom];
  champ.dispatchEvent(new Event("input", { bubbles: true }));
  champ.dispatchEvent(new Event("change", { bubbles: true }));
}

// Suit les liens « suite » et « préquelle » de fiche en fiche
async function compterSaisons(hote, depart) {
  const aVoir = [depart];
  const vus = new Set(aVoir);
  let saisons = 0;
  let episodes = 0;
  let complet = true;

  while (aVoir.length) {
    if (vus.size > 25) throw new Error("trop de fiches");
    const reponse = await fetch(
      `${hote}/anime/${aVoir.shift()}?include=mediaRelationships.destination`,
      { headers: { Accept: "application/vnd.api+json" }, signal: AbortSignal.timeout(8000) }
    );
    if (!reponse.ok) throw new Error("injoignable");
    const { data, included = [] } = await reponse.json();
    const a = data.attributes;

    // films, OVA et saisons pas encore sorties ne comptent pas
    if (["TV", "ONA"].includes(a.subtype) && ["finished", "current"].includes(a.status)) {
      saisons++;
      if (a.episodeCount) episodes += a.episodeCount;
      else complet = false;
    }

    for (const lien of included) {
      if (lien.type !== "mediaRelationships") continue;
      if (!["sequel", "prequel"].includes(lien.attributes.role)) continue;
      const cible = lien.relationships?.destination?.data;
      if (cible?.type === "anime" && !vus.has(cible.id)) {
        vus.add(cible.id);
        aVoir.push(cible.id);
      }
    }
  }
  return { saisons, episodes: complet ? episodes : null };
}

async function completerSaisons(id, numero) {
  for (const hote of KITSU) {
    try {
      const { saisons, episodes } = await compterSaisons(hote, id);
      if (numero !== choixActuel) return;
      if (saisons) remplir("saisons", saisons);
      if (episodes) remplir("episodes", episodes);
      return;
    } catch {
      // en cas d'échec, on essaie l'autre adresse
    }
  }
}

async function choisirProposition(resultat, bouton) {
  const numero = ++choixActuel;
  remplir("episodes", resultat.total);
  // les saisons n'existent que pour les animes
  if (!["scan", "webtoon"].includes(champs["type"].value)) completerSaisons(resultat.id, numero);
  etatPropositions.textContent = "Récupération de l'image…";
  try {
    const image = await recupererImage(resultat);
    if (numero !== choixActuel) return;
    jaquetteEnCours = image;
    champJaquette.value = "";
    listePropositions.querySelectorAll(".proposition").forEach((b) => b.setAttribute("aria-pressed", String(b === bouton)));
    etatPropositions.textContent =
      typeof image === "string" ? "Jaquette choisie (visible avec internet)." : "Jaquette choisie.";
    synchroniserFormulaire();
  } catch {
    if (numero === choixActuel) etatPropositions.textContent = "Impossible de récupérer cette image.";
  }
}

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
});
