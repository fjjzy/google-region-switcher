/**
 * Lucide (ISC License) 纯矢量 SVG 图标集（统一 16/18/20px，零 Emoji）
 */

const BASE_ATTRS =
  'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICONS = {
  user: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  users: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
  chevronDown: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="m6 9 6 6 6-6"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" width="18" height="18" ${BASE_ATTRS}><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" width="18" height="18" ${BASE_ATTRS}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  info: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
  play: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><polygon points="6 3 20 12 6 21 6 3"/></svg>`,
  activity: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/></svg>`,
  square: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><rect width="14" height="14" x="5" y="5" rx="2"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M20 6 9 17l-5-5"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`,
  shuffle: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="m18 14 4 4-4 4"/><path d="m18 2 4 4-4 4"/><path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22"/><path d="M2 6h1.972a4 4 0 0 1 3.6 2.2"/><path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45"/></svg>`,
  externalLink: `<svg viewBox="0 0 24 24" width="14" height="14" ${BASE_ATTRS}><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
  alertTriangle: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
  shieldCheck: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>`,
  download: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`,
  send: `<svg viewBox="0 0 24 24" width="15" height="15" ${BASE_ATTRS}><path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/></svg>`,
  arrowUpCircle: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><circle cx="12" cy="12" r="10"/><path d="m16 12-4-4-4 4"/><path d="M12 16V8"/></svg>`,
  globe: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
  x: `<svg viewBox="0 0 24 24" width="18" height="18" ${BASE_ATTRS}><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  moreHorizontal: `<svg viewBox="0 0 24 24" width="16" height="16" ${BASE_ATTRS}><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>`,
};
