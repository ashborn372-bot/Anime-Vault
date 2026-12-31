// ==========================================================
// EFFET ÉLASTIQUE : en bas de page, elle s'étire puis revient
// ==========================================================
(() => {
  const ETIREMENT_MAX = 90; // en pixels : augmente pour un effet plus fort
  const zones = [document.querySelector(".entete"), document.querySelector("main")];
  const page = document.documentElement;
  const sansAnimation = matchMedia("(prefers-reduced-motion: reduce)");

  let tirage = 0; // distance « tirée » au-delà du bas
  let departDoigt = null;
  let minuterie;

  const enBas = () => innerHeight + scrollY >= page.scrollHeight - 2;
  // Pas d'effet dans les fenêtres et les menus, qui défilent de leur côté
  const ignorer = (cible) =>
    sansAnimation.matches || document.querySelector("dialog[open]") || cible.closest?.(".filtre-menu");

  function etirer() {
    // Plus on tire, plus ça résiste
    const ecart = ETIREMENT_MAX * (1 - Math.exp(-tirage / 250));
    zones.forEach((zone) => {
      zone.style.transition = "none";
      zone.style.transformOrigin = "50% 100%";
      zone.style.transform = `translateY(${-ecart}px) scaleY(${1 + ecart / 2500})`;
    });
  }

  function relacher() {
    departDoigt = null;
    if (tirage === 0) return;
    tirage = 0;
    zones.forEach((zone) => {
      zone.style.transition = "transform 0.55s cubic-bezier(0.25, 1.7, 0.45, 1)"; // rebond
      zone.style.transform = "";
    });
  }

  // Souris et pavé tactile
  addEventListener("wheel", (event) => {
    if (event.ctrlKey || ignorer(event.target)) return; // Ctrl + molette = zoom
    if (event.deltaY > 0 && enBas()) {
      tirage = Math.min(tirage + event.deltaY, 900);
      etirer();
      clearTimeout(minuterie);
      minuterie = setTimeout(relacher, 140);
    } else if (event.deltaY < 0) {
      relacher();
    }
  }, { passive: true });

  // Écran tactile
  addEventListener("touchstart", (event) => {
    departDoigt = null;
    if (event.touches.length === 1 && !ignorer(event.target) && enBas()) departDoigt = event.touches[0].clientY;
  }, { passive: true });

  addEventListener("touchmove", (event) => {
    if (departDoigt === null) return;
    tirage = Math.max(0, departDoigt - event.touches[0].clientY) * 2;
    etirer();
  }, { passive: true });

  addEventListener("touchend", relacher);
  addEventListener("touchcancel", relacher);

  // En bas seulement, on coupe l'effet du téléphone pour ne pas le doubler
  // (en haut, « tirer pour actualiser » continue de fonctionner)
  addEventListener("scroll", () => {
    page.style.overscrollBehaviorY = enBas() && scrollY > 0 ? "none" : "";
  }, { passive: true });
})();

