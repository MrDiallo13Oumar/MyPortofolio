# Portofolio

This project was generated with [Angular CLI](https://github.com/angular/angular-cli) version 16.2.16.

## Development server

Run `ng serve` for a dev server. Navigate to `http://localhost:4200/`. The application will automatically reload if you change any of the source files.

## Livre 3D (page d'accueil `/`)

Le portfolio est un livre 3D (three.js + GSAP) dans le module lazy `src/app/book/`. Les anciennes pages restent sur `/sites/*`.

| Besoin | Où |
| --- | --- |
| Ajouter / modifier un projet | `src/app/data/projects.ts` — une entrée = une double page + une ligne au sommaire + une carte dans la version HTML |
| Captures d'un projet | `npm run capture -- <slug>` → `src/assets/projects/<slug>/{desktop,mobile}.webp` (`CAPTURE_WAIT=9000` pour les sites avec intro animée) |
| Compétences | `src/app/data/skills.ts` |
| Nom, accroche, contacts | `src/app/book/data/site.ts` |
| Couleurs de la scène (spot, papier, encre, argent) | `src/app/book/scene/config.ts` (`SCENE_COLORS`) ; couleur d'un projet : `primaryColor` |
| Logo | remplacer `src/assets/logo.svg` ; le monogramme de la couverture vient de `SITE.initials` |
| Mise en page des pages | `src/app/book/pages/page-renderer.ts` |
| Navigation (signals) | `src/app/book/book-navigation.service.ts` |

Navigation : clic à droite / à gauche, glisser (la page suit la souris), molette (une page par geste), ← → , Échap pour refermer, swipe sur mobile (une page à la fois), sommaire cliquable dans le livre et via l'indicateur « 03 / 18 ».
Version HTML (sans WebGL, `prefers-reduced-motion`, ou `?classic` dans l'URL) : grille de cartes avec le même contenu.

Tests (avec `ng serve` lancé) :

```bash
GPU=1 npm run test:nav -- http://localhost:4200   # teste chaque méthode de navigation (Playwright)
GPU=1 npm run fps -- http://localhost:4200        # mesure les fps livre fermé / ouvert
```

`GPU=1` utilise la carte graphique du Mac (Metal) ; sans, Chromium rend en logiciel (très lent mais fonctionnel).

## Code scaffolding

Run `ng generate component component-name` to generate a new component. You can also use `ng generate directive|pipe|service|class|guard|interface|enum|module`.

## Build

Run `ng build` to build the project. The build artifacts will be stored in the `dist/` directory.

## Running unit tests

Run `ng test` to execute the unit tests via [Karma](https://karma-runner.github.io).

## Running end-to-end tests

Run `ng e2e` to execute the end-to-end tests via a platform of your choice. To use this command, you need to first add a package that implements end-to-end testing capabilities.

## Further help

To get more help on the Angular CLI use `ng help` or go check out the [Angular CLI Overview and Command Reference](https://angular.io/cli) page.
