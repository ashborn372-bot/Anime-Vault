// ==========================================================
// ANIMATION : une fenêtre s'ouvre depuis l'élément cliqué et se referme dessus
// ==========================================================
(() => {
  const DUREE = 320; // en millisecondes
  const sansAnimation = matchMedia("(prefers-reduced-motion: reduce)");
  let dernierClic = null;

  // « capture » : on note l'élément cliqué avant que la fenêtre ne s'ouvre
  document.addEventListener("click", (event) => {
    if (event.target.closest("dialog")) return;
    dernierClic = event.target.closest("[data-id], button");
  }, true);

  // La liste est reconstruite après un enregistrement : on retient de quoi
  // retrouver l'élément (son identifiant), pas seulement l'élément lui-même
  function retenirOrigine() {
    const element = dernierClic;
    const id = element?.closest("[data-id]")?.dataset.id;
    return () => {
      const cible = id
        ? [...document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`)].find((e) => e.offsetParent)
        : element;
      return cible?.isConnected && cible.offsetParent ? cible.getBoundingClientRect() : null;
    };
  }

  // Position « repliée » : la fenêtre ramenée à la taille et à la place de l'élément
  function repliee(fenetre, origine) {
    const f = fenetre.getBoundingClientRect();
    if (!origine) return { transform: "scale(0.85)", opacity: 0 }; // élément disparu (suppression)
    // le point de transformation est le centre de la fenêtre
    const dx = origine.left + origine.width / 2 - (f.left + f.width / 2);
    const dy = origine.top + origine.height / 2 - (f.top + f.height / 2);
    return {
      transform: `translate(${dx}px, ${dy}px) scale(${origine.width / f.width}, ${origine.height / f.height})`,
      opacity: 0.2,
    };
  }

  const ouverte = { transform: "none", opacity: 1 };

  function animer(fenetre, images, fondu) {
    const options = { duration: DUREE, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "both" };
    const animation = fenetre.animate(images, options);
    const fond = fenetre.animate(fondu, { ...options, pseudoElement: "::backdrop" });
    return { animation, fond };
  }

  function animerFenetre(fenetre) {
    const ouvrirNormalement = fenetre.showModal.bind(fenetre);
    const fermerNormalement = fenetre.close.bind(fenetre);
    let origine = () => null;
    let fermeture = false;

    fenetre.classList.add("depuis-element");

    fenetre.showModal = () => {
      ouvrirNormalement();
      if (sansAnimation.matches) return;
      origine = retenirOrigine();
      const { animation, fond } = animer(fenetre, [repliee(fenetre, origine()), ouverte], [{ opacity: 0 }, { opacity: 1 }]);
      animation.onfinish = () => {
        animation.cancel();
        fond.cancel();
      };
    };

    fenetre.close = (valeur) => {
      if (!fenetre.open || fermeture) return;
      if (sansAnimation.matches) return fermerNormalement(valeur);
      fermeture = true;
      fenetre.inert = true; // pas de second clic pendant la fermeture
      const { animation, fond } = animer(fenetre, [ouverte, repliee(fenetre, origine())], [{ opacity: 1 }, { opacity: 0 }]);
      animation.onfinish = () => {
        fermerNormalement(valeur);
        animation.cancel();
        fond.cancel();
        fenetre.inert = false;
        fermeture = false;
      };
    };

    // La touche Échap passe aussi par l'animation
    fenetre.addEventListener("cancel", (event) => {
      event.preventDefault();
      fenetre.close();
    });
  }

  document.querySelectorAll("#popup-ajout, #popup-partage").forEach(animerFenetre);
})();
