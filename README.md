# Anime Vault 愛

Application web pour suivre ses animes, scans et webtoons, dans un style manga.
Faite en HTML, CSS et JavaScript, sans framework.

## Fonctionnalités

- Ajout de titres avec statut, note, progression, genres et commentaires
- Jaquettes : image personnelle ou proposition à partir du titre (Kitsu)
- Vue grille ou liste, recherche, filtres, tri et statistiques
- « Que regarder ? » : tirage au sort parmi les titres à voir ou en pause
- Données enregistrées sur l'appareil (IndexedDB), disponibles hors ligne
- Sauvegarde et restauration en JSON, partage de la liste en PDF
- Synchronisation par compte e-mail (Supabase), à configurer
- Installable sur téléphone (PWA), une fois le site en ligne

## Lancer le projet

Ouvrir `index.html` dans un navigateur.

Pour l'installation sur téléphone et le mode hors ligne, mettre le dossier sur un hébergement en HTTPS.

## Configurer la synchronisation

1. Créer un projet sur [supabase.com](https://supabase.com).
2. Exécuter `supabase.sql` dans le SQL Editor.
3. Renseigner l'adresse du projet et la clé **publishable** dans `config.js`.

Ne jamais mettre la clé `secret` ou `service_role` dans le projet.

## Organisation

| Fichier | Rôle |
| --- | --- |
| `index.html` | Structure de la page |
| `style.css` | Thème, mise en page, impression |
| `donnees.js` | Stockage, sauvegarde, import |
| `affichage.js` | Cartes, filtres, statistiques, messages |
| `formulaire.js` | Fenêtre d'ajout et de modification |
| `app.js` | Actions et démarrage |
| `jaquettes.js` | Jaquettes proposées |
| `config.js`, `sync.js`, `supabase.sql` | Compte et synchronisation |
| `partage.js` | Export PDF |
| `animation.js`, `elastique.js` | Effets visuels |
| `sw.js`, `hors-ligne.js`, `manifest.webmanifest` | Mode hors ligne et installation |

## État actuel

- La synchronisation a été testée avec un serveur simulé, pas encore avec un vrai projet Supabase.
- Pas encore testé sur Firefox ni sur un vrai téléphone.
- « Mot de passe oublié » n'est pas géré.

## Crédits

Recherche de jaquettes : [Kitsu](https://kitsu.app). Les images appartiennent à leurs ayants droit.

Projet développé avec l'aide de Claude (IA), et utilisé pour apprendre.
