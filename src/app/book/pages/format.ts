/** Petits utilitaires de texte, sans dépendance à three.js (utilisés aussi par la version HTML). */

/** Les champs encore à remplir (« TODO ») s'affichent comme un tiret. */
export const shown = (v: string) => (/^TODO\b/.test(v.trim()) ? '—' : v);
export const shownList = (v: string[]) => {
  const items = v.filter((x) => !/^TODO\b/.test(x.trim()));
  return items.length ? items.join('  ·  ') : '—';
};

export const displayUrl = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '').replace('xn--lesawardsdunumrique-ozb.com', 'lesawardsdunumérique.com');
  } catch {
    return url;
  }
};
