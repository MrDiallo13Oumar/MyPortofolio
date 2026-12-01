import { PROJECTS, Project } from '../../data/projects';

/**
 * Structure du livre, calculée à partir de data/projects.ts.
 *
 *  double page 0          : (intérieur couverture) | page de garde
 *  double page 1          : profil                 | parcours
 *  double page 2          : réalisations           | projets significatifs & formation
 *  double page 3          : sommaire               | sommaire (suite)
 *  double page 4 … 3+N    : projet (texte)         | projet (capture)
 *  double page 4+N        : compétences            | contact
 *
 * Chaque feuille k a un recto (page droite de la double page k) et un verso
 * (page gauche de la double page k+1). La dernière feuille ne se tourne jamais.
 */
export type PageDef =
  | { kind: 'endpaper' }
  | { kind: 'title' }
  | { kind: 'profile' }
  | { kind: 'timeline' }
  | { kind: 'highlights' }
  | { kind: 'notable' }
  | { kind: 'toc'; part: 0 | 1 }
  | { kind: 'project-info'; project: Project; index: number }
  | { kind: 'project-shot'; project: Project; index: number }
  | { kind: 'skills' }
  | { kind: 'contact' }
  | { kind: 'colophon' };

export interface Spread {
  left: PageDef;
  right: PageDef;
  /** titre court (sommaire HTML, lecteurs d'écran) */
  label: string;
  project?: Project;
}

/** Nombre de lignes du sommaire sur la page de gauche (le reste passe à droite). */
export const TOC_LEFT_ROWS = 9;

export interface TocEntry {
  number: string;
  title: string;
  subtitle: string;
  spread: number;
}

export function buildSpreads(projects: Project[] = PROJECTS): Spread[] {
  const spreads: Spread[] = [
    { left: { kind: 'endpaper' }, right: { kind: 'title' }, label: 'Page de garde' },
    { left: { kind: 'profile' }, right: { kind: 'timeline' }, label: 'Profil & parcours' },
    { left: { kind: 'highlights' }, right: { kind: 'notable' }, label: 'Réalisations' },
    { left: { kind: 'toc', part: 0 }, right: { kind: 'toc', part: 1 }, label: 'Sommaire' },
  ];
  projects.forEach((project, index) =>
    spreads.push({
      left: { kind: 'project-info', project, index },
      right: { kind: 'project-shot', project, index },
      label: project.name,
      project,
    }),
  );
  spreads.push({ left: { kind: 'skills' }, right: { kind: 'contact' }, label: 'Compétences & contact' });
  return spreads;
}

export const SPREADS = buildSpreads();
export const PROFILE_SPREAD = 1;
export const HIGHLIGHTS_SPREAD = 2;
export const TOC_SPREAD = 3;
export const PROJECT_SPREAD_OFFSET = 4;
export const SKILLS_SPREAD = SPREADS.length - 1;
export const CONTACT_SPREAD = SPREADS.length - 1;

export function tocEntries(projects: Project[] = PROJECTS): TocEntry[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const rows: TocEntry[] = [
    { number: '', title: 'Profil & parcours', subtitle: 'Qui je suis, d’où je viens', spread: PROFILE_SPREAD },
    { number: '', title: 'Réalisations', subtitle: 'Ce que j’ai construit de plus marquant', spread: HIGHLIGHTS_SPREAD },
  ];
  projects.forEach((p, i) => rows.push({
    number: pad(i + 1),
    title: p.name,
    subtitle: /^TODO\b/.test(p.sector) ? '—' : p.sector,
    spread: PROJECT_SPREAD_OFFSET + i,
  }));
  rows.push({ number: '', title: 'Compétences & stack', subtitle: 'Serveur · Interface · IA · Cloud / DevOps', spread: SKILLS_SPREAD });
  rows.push({ number: '', title: 'Contact', subtitle: 'Email · WhatsApp · LinkedIn · GitHub', spread: CONTACT_SPREAD });
  return rows;
}

/** Page d'une feuille : recto = droite de la double page k, verso = gauche de la double page k+1. */
export function leafFaces(k: number): { front: PageDef; back: PageDef } {
  return {
    front: SPREADS[k].right,
    back: k + 1 < SPREADS.length ? SPREADS[k + 1].left : { kind: 'colophon' },
  };
}

/** Numéro de folio imprimé en bas de page (l'intérieur de couverture n'est pas compté). */
export function folio(spread: number, side: 'left' | 'right'): number {
  return side === 'right' ? spread * 2 + 1 : spread * 2;
}
