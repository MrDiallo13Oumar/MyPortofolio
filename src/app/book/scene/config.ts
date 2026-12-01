/** Dimensions du livre (unités monde ≈ 15 cm). Tout le reste en dérive. */
export const BOOK = {
  width: 1.4, // largeur d'une page (axe x)
  depth: 1.9, // hauteur d'une page (axe z, le livre est posé à plat)
  thickness: 0.1, // épaisseur totale fermé
  cover: 0.014, // épaisseur d'une couverture
  overhang: 0.03, // débord de la couverture sur le bloc de pages
} as const;

/** Couleurs de la scène, modifiables ici. */
export const SCENE_COLORS = {
  spot: '#ffcf9e',
  coverBlack: '#0c0c0e',
  silver: '#c8cad0',
  paper: '#e8e0d1',
  ink: '#1b1916',
  /** main qui apporte le café */
  skin: '#7d4a2e',
  sleeve: '#30323a',
} as const;

/** Polices utilisées dans les textures (chargées dans index.html). */
export const FONTS = {
  serif: "'Instrument Serif', Georgia, serif",
  sans: "'Inter', Helvetica, Arial, sans-serif",
} as const;
