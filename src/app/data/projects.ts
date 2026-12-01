/**
 * TOUTES les données projets du portfolio.
 *
 * Ajouter un projet = ajouter une entrée ici :
 *  - le livre gagne automatiquement une double page + une ligne au sommaire,
 *  - la version classique (sans WebGL) gagne une carte.
 * Captures : `npm run capture -- <slug>` → src/assets/projects/<slug>/{desktop,mobile}.webp
 */
export interface Project {
  slug: string;
  name: string;
  /** URL du site (domaine accentué → forme punycode) */
  url: string;
  sector: string;
  /** 1–2 phrases */
  description: string;
  role: string;
  stack: string[];
  year: string;
  /** couleur principale de la marque (fond de la page de droite) */
  primaryColor: string;
  /** captures WebP ; absent → cadre « capture à venir » */
  images?: { desktop: string; mobile: string };
}

const img = (slug: string) => ({
  desktop: `assets/projects/${slug}/desktop.webp`,
  mobile: `assets/projects/${slug}/mobile.webp`,
});

export const PROJECTS: Project[] = [
  {
    slug: 'afridigicom',
    name: 'AFRIDIGICOM',
    url: 'https://afridigicom.com',
    sector: 'Agence digitale',
    description: 'Plateforme de présentation de services digitaux.',
    role: 'Développeur web, puis consultant IT externe',
    stack: ['HTML', 'CSS', 'JS'],
    year: '2025 — aujourd’hui',
    primaryColor: '#049cd8',
    images: img('afridigicom'),
  },
  {
    slug: 'cate-btp',
    name: 'CATE BTP',
    url: 'https://cate-btp.com',
    sector: 'BTP / Entreprise',
    description: 'Site corporate pour une entreprise du secteur BTP.',
    role: 'Développeur full-stack',
    stack: ['HTML', 'CSS', 'JS'],
    year: 'TODO',
    primaryColor: '#466192',
    images: img('cate-btp'),
  },
  {
    slug: 'guineeticket',
    name: 'GuinéeTicket',
    url: 'https://guineeticket.com',
    sector: 'Billetterie & événements',
    description:
      'Billetterie en ligne et panel admin : événements, transport et loisirs, avec scan QR, gestion des prestataires et planning.',
    role: 'Développeur web (Afridigicom) — plateforme et back-office',
    stack: ['Angular', 'Ionic', 'PHP', 'MySQL'],
    year: '2025 — 2026',
    primaryColor: '#f5b800',
    images: img('guineeticket'),
  },
  {
    slug: 'bademastudio',
    name: 'Badema Studio',
    url: 'https://bademastudio.com',
    sector: 'Production audiovisuelle',
    description: 'Studio de production audiovisuelle à Conakry : clips, spots publicitaires, documentaires, films, photo et couverture d’événements.', // TODO: vérifier (déduit du site)
    role: 'Développeur full-stack',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#ca162a',
    images: img('bademastudio'),
  },
  {
    slug: 'bordeaux',
    name: 'BORDEAUX',
    url: 'https://bordeaux-gn.com',
    sector: 'Marketplace · petites annonces',
    description: 'Marketplace guinéenne pour acheter, vendre et louer entre particuliers et pros : immobilier, véhicules, électronique, avec paiement Orange Money et MTN MoMo.', // TODO: vérifier (déduit du site)
    role: 'Spécifications, base de données, plan de lancement et d’exploitation',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#7b1e28',
    images: img('bordeaux'),
  },
  {
    slug: 'devfusion',
    name: 'DevFusion',
    url: 'https://devfusion-gn.com',
    sector: 'Studio web & mobile',
    description: 'Mon studio de développement web et mobile, co-fondé à Conakry.',
    role: 'Co-fondateur & chef de projet technique',
    stack: ['TODO'],
    year: '2024 — aujourd’hui',
    primaryColor: '#d4a017',
    // images : aucune — TODO : le domaine affiche la page de parking LWS (site pas encore en ligne) ; relancer `npm run capture -- devfusion`
  },
  {
    slug: 'maridor',
    name: 'MARIDOR',
    url: 'https://maridor-gn.com',
    sector: 'Épices guinéennes',
    description: 'Marque d’épices naturelles née à Conakry : poisson et crevette séchés transformés en assaisonnements prêts à l’emploi, commande via WhatsApp.', // TODO: vérifier (déduit du site)
    role: 'Développeur full-stack',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#f26423',
    images: img('maridor'),
  },
  {
    slug: 'mmatour',
    name: "M'MA TOUR",
    url: 'https://mmatour.com',
    sector: 'SaaS · files d’attente',
    description: 'SaaS de gestion de files d’attente et de rendez-vous.',
    role: 'Développeur full-stack',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#0f8a6c',
    // images : aucune — TODO : le domaine affiche la page de parking LWS (site pas encore en ligne) ; relancer `npm run capture -- mmatour`
  },
  {
    slug: 'zimba360',
    name: 'ZIMBA360',
    url: 'https://zimba360.com',
    sector: 'Agence créative',
    description: 'Mon agence créative 360° à Conakry : branding, web, mobile, audiovisuel, événementiel et impression, de l’idée à la livraison.', // TODO: vérifier (déduit du site)
    role: 'Co-fondateur — conception et déploiement des plateformes',
    stack: ['TODO'],
    year: '2026',
    primaryColor: '#16316a',
    images: img('zimba360'),
  },
  {
    slug: 'gui-poulet',
    name: 'Gui-Poulet',
    url: 'https://guipoulet.com',
    sector: 'Aviculture',
    description: 'Production avicole guinéenne : œufs, poulets de chair, poussins d’un jour, aliments de volaille et engrais organique, avec chaîne du froid.', // TODO: vérifier (déduit du site)
    role: 'Développeur full-stack',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#cf5913',
    images: img('gui-poulet'),
  },
  {
    slug: 'cabinet-m2c',
    name: 'Cabinet M2C',
    url: 'https://cabinetm2c.com',
    sector: 'Cabinet / Business',
    description: 'Site vitrine pour cabinet professionnel.',
    role: 'Développeur full-stack',
    stack: ['HTML', 'CSS'],
    year: 'TODO',
    primaryColor: '#c4551e',
    images: img('cabinet-m2c'),
  },
  {
    slug: 'spl',
    name: 'SPL',
    url: 'https://spl-gn.com',
    sector: 'Mines, BTP & logistique',
    description: 'Sabougnouma Prestation Et Logistique : transport de minerai, location d’engins, BTP et gestion du personnel en Guinée et en Sierra Leone.', // TODO: vérifier (déduit du site)
    role: 'Développeur full-stack',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#2f3a1f',
    images: img('spl'),
  },
  {
    slug: 'awards-numerique',
    name: 'Les Awards du Numérique',
    url: 'https://xn--lesawardsdunumrique-ozb.com', // lesawardsdunumérique.com
    sector: 'Civic Tech',
    description: 'Plateforme complète de gestion des awards : candidatures, votes et jury.',
    role: 'Développeur full-stack',
    stack: ['Angular', 'PHP', 'MySQL', 'JWT'],
    year: 'TODO',
    primaryColor: '#5b2bd6',
    images: img('awards-numerique'),
  },
  {
    slug: 'global-study-travel',
    name: 'Global Study and Travel Services',
    url: 'https://globalstudyandtravelservices.com',
    sector: 'Études & voyages à l’étranger',
    description: 'Agence de Conakry qui accompagne étudiants et voyageurs : orientation, admissions et visas (Canada, Chine, Turquie…), traduction, légalisation et envoi de colis.', // TODO: vérifier (déduit du site)
    role: 'Développeur full-stack',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#062d4c',
    images: img('global-study-travel'),
  },
  {
    slug: 'helium',
    name: 'Helium',
    url: 'https://helium-gn.com',
    sector: 'Communication visuelle',
    description: 'Agence de communication visuelle : identités, campagnes et supports grand format à forte valeur perçue.', // TODO: vérifier (déduit du site)
    role: 'Développeur full-stack',
    stack: ['TODO'],
    year: 'TODO',
    primaryColor: '#c1e8f4',
    images: img('helium'),
  },
];
