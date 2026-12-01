/**
 * Profil, parcours et réalisations (source : CV de décembre 2026).
 * Ces données alimentent les premières doubles pages du livre et la version HTML.
 */

export const PROFILE = {
  title: 'Ingénieur logiciel Full Stack & IA',
  stackLine: 'Python · TypeScript · Cloud / DevOps',
  summary:
    'Développeur full stack avec 4 ans d’expérience sur des applications web et mobiles en production, côté serveur comme côté interface, livrées à de vrais utilisateurs en Guinée. J’intègre des modèles d’IA dans mon travail et dans mes produits : API Claude, agents multi-canal, outils branchés via le protocole MCP. Je porte un produit d’un bout à l’autre — conception, code, déploiement, exploitation et support.',
  values: 'Rigoureux et autonome, je documente ce que je construis et je dis clairement ce qui ne marche pas.',
  /** chiffres clés (le nombre de projets est calculé depuis projects.ts) */
  stats: [
    { value: '4 ans', label: 'en production' },
    { value: '2', label: 'entreprises co-fondées' },
  ],
  languages: ['Français — courant', 'Anglais technique', 'Soussou', 'Malinké'],
  availability: 'Disponible dès décembre 2026',
};

export interface Experience {
  role: string;
  company: string;
  period: string;
  summary: string;
}

export const EXPERIENCE: Experience[] = [
  {
    role: 'Co-fondateur & chef de projet technique',
    company: 'DevFusion',
    period: '2024 — aujourd’hui',
    summary: 'Plateformes web et mobiles de bout en bout ; migration vers un SaaS multi-tenant ; paiements locaux et messagerie.',
  },
  {
    role: 'Consultant IT externe',
    company: 'Afridigicom',
    period: 'sept. 2026 — aujourd’hui',
    summary: 'Accompagnement technique, exploitation (OVH, DNS, SSL), incidents de production, GA4 sur une SPA Angular.',
  },
  {
    role: 'Co-fondateur',
    company: 'ZIMBA360',
    period: '2026 — aujourd’hui',
    summary: 'Conception et déploiement des plateformes web de l’agence ; domaine et messagerie professionnelle.',
  },
  {
    role: 'Développeur web',
    company: 'Afridigicom',
    period: 'août 2025 — août 2026',
    summary: 'Plateformes web et mobiles sur API REST sécurisées, dont GuinéeTicket et son back-office.',
  },
  {
    role: 'Développeur web & mobile',
    company: 'SPA Technologie',
    period: 'août 2024 — mars 2025',
    summary: 'Angular, Ionic, TypeScript et PHP/MySQL en cycles Agile.',
  },
  {
    role: 'Assistant IT',
    company: 'La GDJ',
    period: 'févr. 2024 — août 2024',
    summary: 'Support, incidents, parc et réseau, documentation technique.',
  },
  {
    role: 'Développeur web',
    company: 'Tra-Consulting',
    period: 'nov. 2022 — janv. 2024',
    summary: 'Plateformes web PHP/MySQL et interfaces responsives.',
  },
];

export interface Highlight {
  title: string;
  detail: string;
}

/** Réalisations mises en avant (double page « Réalisations », page de gauche). */
export const HIGHLIGHTS: Highlight[] = [
  {
    title: 'Un SaaS multi-tenant',
    detail: 'Migration d’une application mono-entreprise : refonte du schéma, isolation stricte des données par entreprise, rôles et comptes gérés depuis le back-office.',
  },
  {
    title: 'Les paiements locaux en GNF',
    detail: 'Intégration d’Orange Money et MTN MoMo, et de la messagerie (SMS, Twilio, AfricasTalking) dans des produits en production.',
  },
  {
    title: 'Des agents IA multi-canal',
    detail: 'Agent de prospection sur l’API Claude : email, WhatsApp et SMS, avec tableau de bord de suivi.',
  },
  {
    title: 'Un workflow piloté par l’IA',
    detail: 'Claude Code connecté à des serveurs MCP (Figma, Playwright, Blender) à partir de spécifications détaillées.',
  },
];

/** Projets significatifs hors sites clients (page de droite). */
export const NOTABLE_PROJECTS: Highlight[] = [
  { title: 'Agent de prospection IA', detail: 'Multi-canal (email, WhatsApp, SMS) sur l’API Claude, tableau de bord de suivi.' },
  { title: 'SaaS sécurité', detail: 'Gestion d’entreprises de sécurité : multi-tenant, interfaces clients / équipe, rôles.' },
  { title: 'Dev-Arch', detail: 'Archivage et gestion documentaire pour les entreprises.' },
  { title: 'U-Complex', detail: 'Gestion de complexes de loisirs, clé en main — commercialisée.' },
];

export const EDUCATION = [
  { title: 'Licence en Génie Informatique', place: 'Université Ahmadou Dieng', period: '2019 — 2023' },
];
