// ==========================================================
// COMPTE ET SYNCHRONISATION (Supabase)
// Le téléphone reste la copie principale : tout marche hors ligne,
// puis les changements sont échangés avec le compte.
// ==========================================================
const compteConfigure = Boolean(SUPABASE_URL && SUPABASE_CLE);
const adresseServeur = SUPABASE_URL.replace(/\/+$/, "");
const PAQUET = 20; // titres envoyés ou reçus à la fois (les jaquettes pèsent)

const etatCompte = $("compte-etat");

function lireSession() {
  try {
    return JSON.parse(localStorage.getItem("vault-session"));
  } catch {
    return null;
  }
}
let session = lireSession();

function garderSession(nouvelle) {
  session = nouvelle;
  if (nouvelle) localStorage.setItem("vault-session", JSON.stringify(nouvelle));
  else localStorage.removeItem("vault-session");
  afficherCompte();
}

function afficherCompte() {
  $("compte-absent").hidden = compteConfigure;
  $("compte-connexion").hidden = !compteConfigure || Boolean(session);
  $("compte-connecte").hidden = !compteConfigure || !session;
  if (session) $("compte-email").textContent = session.email;
}

const dire = (texte) => (etatCompte.textContent = texte);

// ---------- Échanges avec le serveur ----------
async function appeler(chemin, { jeton, corps, entetes, methode } = {}) {
  const reponse = await fetch(adresseServeur + chemin, {
    method: methode ?? (corps ? "POST" : "GET"),
    headers: {
      apikey: SUPABASE_CLE,
      "Content-Type": "application/json",
      ...(jeton && { Authorization: `Bearer ${jeton}` }),
      ...entetes,
    },
    body: corps && JSON.stringify(corps),
  });
  const texte = await reponse.text();
  const contenu = texte ? JSON.parse(texte) : null;
  if (!reponse.ok) {
    const erreur = new Error(contenu?.msg ?? contenu?.message ?? contenu?.error_description ?? reponse.status);
    erreur.statut = reponse.status;
    erreur.code = contenu?.error_code;
    throw erreur;
  }
  return contenu;
}

const versSession = (r) => ({
  acces: r.access_token,
  renouvellement: r.refresh_token,
  expire: Date.now() + r.expires_in * 1000,
  id: r.user.id,
  email: r.user.email,
});

async function jetonValide() {
  if (!session) throw new Error("déconnecté");
  if (Date.now() < session.expire - 60000) return session.acces;
  try {
    const r = await appeler("/auth/v1/token?grant_type=refresh_token", {
      corps: { refresh_token: session.renouvellement },
    });
    garderSession(versSession(r));
    return session.acces;
  } catch (erreur) {
    if (erreur.statut === 400 || erreur.statut === 401) garderSession(null); // session périmée
    throw erreur;
  }
}

// ---------- Synchronisation ----------
const versionDe = (anime) => anime.version ?? anime.dateModification;

function versionLocale(id) {
  const anime = trouver(id);
  return anime ? versionDe(anime) : lireSupprimes()[id] ?? -1;
}

const enPaquets = (liste) =>
  Array.from({ length: Math.ceil(liste.length / PAQUET) }, (_, i) => liste.slice(i * PAQUET, (i + 1) * PAQUET));

async function echanger() {
  const compte = session.id;
  const verifier = () => {
    if (session?.id !== compte) throw new Error("compte changé");
  };

  // 1. La liste de ce que le serveur possède (sans les données)
  const distants = [];
  for (let debut = 0; ; debut += 1000) {
    const page = await appeler(`/rest/v1/animes?select=id,version,supprime&order=id&limit=1000&offset=${debut}`, {
      jeton: await jetonValide(),
    });
    distants.push(...page);
    if (page.length < 1000) break;
  }

  // 2. Recevoir ce qui est plus récent en ligne
  const nouveaux = distants.filter((d) => d.version > versionLocale(d.id));
  for (const d of nouveaux.filter((d) => d.supprime)) {
    verifier();
    await retirerLocal(d.id, d.version);
  }
  for (const paquet of enPaquets(nouveaux.filter((d) => !d.supprime))) {
    const ids = paquet.map((d) => `"${d.id.replace(/["\\]/g, "\\$&")}"`).join(",");
    const lignes = await appeler(`/rest/v1/animes?select=id,version,donnees&id=in.${encodeURIComponent(`(${ids})`)}`, {
      jeton: await jetonValide(),
    });
    const recus = [];
    for (const ligne of lignes) {
      const anime = await lireTitreImporte(ligne.donnees);
      if (anime) recus.push({ ...anime, id: ligne.id, version: ligne.version });
    }
    verifier();
    // le titre a pu être modifié ici pendant le téléchargement
    await ecrireLocal(recus.filter((a) => a.version > versionLocale(a.id)));
  }

  // 3. Envoyer ce qui est plus récent ici
  const enLigne = new Map(distants.map((d) => [d.id, d]));
  const aEnvoyer = [
    ...animes.filter((a) => versionDe(a) > (enLigne.get(a.id)?.version ?? -1)),
    ...Object.entries(lireSupprimes())
      .filter(([id, version]) => enLigne.has(id) && version > enLigne.get(id).version)
      .map(([id, version]) => ({ id, version, supprime: true })),
  ];
  for (const paquet of enPaquets(aEnvoyer)) {
    const lignes = await Promise.all(
      paquet.map(async (a) => {
        if (a.supprime) return { id: a.id, version: a.version, supprime: true, donnees: null };
        const { version, ...donnees } = a;
        if (donnees.jaquette instanceof Blob) donnees.jaquette = await blobEnTexte(donnees.jaquette);
        return { id: a.id, version: versionDe(a), supprime: false, donnees };
      })
    );
    verifier();
    await appeler("/rest/v1/animes?on_conflict=user_id,id", {
      jeton: await jetonValide(),
      corps: lignes,
      entetes: { Prefer: "resolution=merge-duplicates,return=minimal" },
    });
  }
}

// Une seule synchronisation à la fois ; un changement pendant ce temps en relance une
let enCours = false;
let aRefaire = false;

async function synchroniser() {
  if (!compteConfigure || !session) return;
  if (!navigator.onLine) return dire("Hors ligne : la synchronisation reprendra avec internet.");
  if (enCours) return (aRefaire = true);
  enCours = true;
  dire("Synchronisation…");
  try {
    await donneesPretes;
    do {
      aRefaire = false;
      await echanger();
    } while (aRefaire && session);
    dire(`✔ Synchronisé à ${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`);
  } catch (erreur) {
    console.warn(erreur);
    dire(session ? "⚠ Synchronisation impossible pour le moment." : "Session expirée : reconnecte-toi.");
  } finally {
    enCours = false;
    afficherAnimes();
  }
}

let minuterieSync = null;
function planifierSync() {
  clearTimeout(minuterieSync);
  minuterieSync = setTimeout(synchroniser, 1500);
}

// ---------- Connexion ----------
const MESSAGES = {
  invalid_credentials: "E-mail ou mot de passe incorrect.",
  email_not_confirmed: "Confirme d'abord ton adresse avec le lien reçu par e-mail.",
  user_already_exists: "Un compte existe déjà : utilise « Se connecter ».",
  weak_password: "Mot de passe trop faible.",
  email_address_not_authorized: "Le serveur ne peut pas encore écrire à cette adresse.",
  over_email_send_rate_limit: "Trop d'e-mails envoyés : réessaie plus tard.",
};

async function ouvrirSession(reponse) {
  const nouvelle = versSession(reponse);
  await donneesPretes;
  const proprietaire = localStorage.getItem("vault-proprietaire");
  if (proprietaire && proprietaire !== nouvelle.id) {
    if (animes.length) {
      const oui = await demanderConfirmation(
        `Les ${animes.length} titre(s) de cet appareil viennent d'un autre compte. Les ajouter à celui-ci ?`,
        "Ajouter",
        "Annuler"
      );
      if (!oui) return;
    }
    oublierSupprimes();
  }
  localStorage.setItem("vault-proprietaire", nouvelle.id);
  garderSession(nouvelle);
  await synchroniser();
}

async function identifier(inscription) {
  const email = $("compte-champ-email").value.trim();
  const password = $("compte-champ-mdp").value;
  if (!email || password.length < 6) return dire("Entre ton e-mail et un mot de passe d'au moins 6 caractères.");
  dire("Un instant…");
  try {
    const reponse = await appeler(inscription ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", {
      corps: { email, password },
    });
    $("compte-champ-mdp").value = "";
    if (reponse.access_token) await ouvrirSession(reponse);
    else dire("Compte demandé : ouvre le lien reçu par e-mail, puis connecte-toi.");
  } catch (erreur) {
    console.warn(erreur);
    dire(MESSAGES[erreur.code] ?? "⚠ Connexion impossible. Vérifie internet et config.js.");
  }
}

$("compte-connexion").addEventListener("submit", (event) => {
  event.preventDefault();
  identifier(false);
});
$("compte-creer").addEventListener("click", () => identifier(true));
$("compte-sync").addEventListener("click", synchroniser);
$("compte-sortir").addEventListener("click", () => {
  garderSession(null);
  dire("Déconnecté. Tes titres restent sur cet appareil.");
});

window.addEventListener("online", synchroniser);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && synchroniser());

afficherCompte();
synchroniser();
