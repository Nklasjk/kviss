import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, APP_NAME } from './config.js';

export { APP_NAME };
export const configured = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR-ANON');

export const sb = createClient(
  configured ? SUPABASE_URL : 'https://example.supabase.co',
  configured ? SUPABASE_ANON_KEY : 'missing',
  { auth: { persistSession: true, autoRefreshToken: true } }
);

// ---------- answer colours & shapes ----------
const SHAPE_PATHS = [
  '<circle cx="12" cy="12" r="9"/>',
  '<path d="M12 3 L21.5 20 H2.5 Z"/>',
  '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/>',
  '<path d="M12 2 L22 12 L12 22 L2 12 Z"/>',
];
export const shapeSvg = (i) =>
  `<svg class="shape" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${SHAPE_PATHS[i % 4]}</svg>`;

// ---------- player figures (original drawings, 24x24, fill = currentColor) ----------
export const AVATARS = {
  star: { name: 'Stjerne', svg: '<path d="M12 2.5l2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.2 6.1 20.5l1.3-6.6L2.5 9.3l6.6-.8z"/>' },
  heart: { name: 'Hjerte', svg: '<path d="M12 21s-8.5-5.2-8.5-11.2A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 3.2C20.5 15.8 12 21 12 21z"/>' },
  bolt: { name: 'Lyn', svg: '<path d="M13.5 2L4.5 13.5h6L9.5 22l9-11.5h-6z"/>' },
  moon: { name: 'Måne', svg: '<path d="M15.5 3a9 9 0 1 0 5.5 15.6A7.5 7.5 0 0 1 15.5 3z"/>' },
  sun: { name: 'Sol', svg: '<circle cx="12" cy="12" r="4.6"/><path d="M12 1.5v3.4M12 19.1v3.4M1.5 12h3.4M19.1 12h3.4M4.6 4.6l2.4 2.4M17 17l2.4 2.4M4.6 19.4L7 17M17 7l2.4-2.4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>' },
  snow: { name: 'Snøfnugg', svg: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.5 10.5l3.4-.9-.9-3.4M20.5 13.5l-3.4.9.9 3.4M3.5 13.5l3.4.9-.9 3.4M20.5 10.5l-3.4-.9.9-3.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' },
  tree: { name: 'Juletre', svg: '<path d="M12 2l4.5 6h-2.2l4.2 5.5h-2.3l4.3 5.5H3.5l4.3-5.5H5.5l4.2-5.5H7.5z"/><rect x="10.3" y="19" width="3.4" height="3.2"/>' },
  gift: { name: 'Gave', svg: '<rect x="3" y="9" width="18" height="4" rx="1"/><rect x="4.5" y="13" width="15" height="8.5" rx="1"/><path d="M12 9c-1.5-3.5-5.5-4.6-5.5-2.2C6.5 8.6 9.5 9 12 9zm0 0c1.5-3.5 5.5-4.6 5.5-2.2 0 1.8-3 2.2-5.5 2.2z"/><rect x="11" y="9" width="2" height="12.5" fill-opacity=".35"/>' },
  bell: { name: 'Bjelle', svg: '<path d="M12 2.5c-.9 0-1.6.7-1.6 1.6v.6A6.2 6.2 0 0 0 5.8 10.8v4.4L3.8 18v1h16.4v-1l-2-2.8v-4.4a6.2 6.2 0 0 0-4.6-6.1v-.6c0-.9-.7-1.6-1.6-1.6z"/><circle cx="12" cy="21" r="1.8"/>' },
  crown: { name: 'Krone', svg: '<path d="M3 7.5l4.5 4L12 4.5l4.5 7 4.5-4-1.8 11H4.8z"/><rect x="4.8" y="19.5" width="14.4" height="2.2" rx=".6"/>' },
  note: { name: 'Note', svg: '<path d="M9 18.5V5.2L20 3v12.5" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linejoin="round"/><ellipse cx="6.4" cy="18.6" rx="3.2" ry="2.6"/><ellipse cx="17.2" cy="15.6" rx="3.2" ry="2.6"/>' },
  gem: { name: 'Diamant', svg: '<path d="M7 3.5h10l4.5 5.5L12 21 2.5 9z"/><path d="M2.5 9h19M9 3.5L7.5 9 12 21M15 3.5L16.5 9 12 21" stroke="currentColor" stroke-opacity=".35" stroke-width="1.2" fill="none"/>' },
  leaf: { name: 'Blad', svg: '<path d="M20.5 3.5C9 3.5 3.5 9 3.5 15.5c0 2 .6 3.5 1.4 4.6C6 14 10 9.5 15 7.5c-4 3-7 6.8-8.6 12.8 1 .4 2 .6 3.1.6 7.1 0 11-6.3 11-17.4z"/>' },
  planet: { name: 'Planet', svg: '<circle cx="12" cy="12" r="6"/><ellipse cx="12" cy="12" rx="10.5" ry="3.6" transform="rotate(-24 12 12)" stroke="currentColor" stroke-width="1.8" fill="none"/>' },
  cloud: { name: 'Sky', svg: '<path d="M7 19.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5-1.3A5.2 5.2 0 0 1 17.5 19.5z"/>' },
  cat: { name: 'Katt', svg: '<path d="M4 3.5l4.3 4.2a10 10 0 0 1 7.4 0L20 3.5v9.2c0 4.6-3.6 8.3-8 8.3s-8-3.7-8-8.3z"/><circle cx="9" cy="12.5" r="1.3" fill="var(--av-bg)"/><circle cx="15" cy="12.5" r="1.3" fill="var(--av-bg)"/><path d="M10.6 15.8h2.8L12 17.3z" fill="var(--av-bg)"/>' },
};
export const AVATAR_KEYS = Object.keys(AVATARS);
// A figure on its own coloured square; the colour follows the figure, so the same figure always looks the same.
export function avatarHtml(key, cls = '') {
  const k = AVATARS[key] ? key : '';
  if (!k) return `<span class="av av-empty ${cls}" aria-hidden="true"></span>`;
  const n = AVATAR_KEYS.indexOf(k) % 4;
  return `<span class="av av-c${n} ${cls}" role="img" aria-label="${AVATARS[k].name}"><svg viewBox="0 0 24 24" fill="currentColor">${AVATARS[k].svg}</svg></span>`;
}
// The streak mark: a flame and the number of correct answers in a row.
export const flameSvg = '<svg class="flame" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12.5 1.5c.6 3.6-1.3 5.4-3 7.3C7.8 10.7 6 12.6 6 15.6A6 6 0 0 0 12 21.5a6 6 0 0 0 6-6c0-3.3-1.8-5.3-2.8-6.4.1 1.9-.6 3.3-1.9 3.9.6-3.9-.3-8.1-.8-11.5zM12 20a3 3 0 0 1-3-3c0-1.8 1.6-2.8 2.4-4.6.9 1.5 3.6 2.6 3.6 4.6a3 3 0 0 1-3 3z"/></svg>';

export const TYPE_LABELS = {
  mc: 'Flervalg',
  tf: 'Sant / usant',
  reveal: 'Bildeavsløring',
  pin: 'Pek på bildet',
  map: 'Kart',
  music: 'Musikk',
};
export const TF_LABELS = ['Sant', 'Usant'];

// Pictures with a see-through background are stored as PNG; everything else as JPG.
export const isCutout = (url) => /\.png(\?|$)/i.test(String(url || ''));

// A question opens a new category when its category differs from the one before it.
export const catKey = (q) => String(q?.category || '').trim().toLowerCase();
export function opensCategory(list, i) {
  const c = catKey(list[i]);
  return !!c && (i === 0 || c !== catKey(list[i - 1]));
}

// ---------- small helpers ----------
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const fmt = (n) => Number(n || 0).toLocaleString('nb-NO');

export function storeGet(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
export function storeSet(key, value) {
  try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}

const ERRORS = {
  GAME_NOT_FOUND: 'Fant ingen quiz med den koden.',
  GAME_ENDED: 'Denne quizen er ferdig.',
  GAME_FULL: 'Quizen er full.',
  NICK_TAKEN: 'Det navnet er tatt. Prøv et annet.',
  NICK_INVALID: 'Skriv et navn (maks 20 tegn).',
  CLOSED: 'Tiden er ute for dette spørsmålet.',
  TOO_LATE: 'Tiden er ute for dette spørsmålet.',
  ALREADY: 'Du har allerede svart.',
  NO_PLAYER: 'Du er ikke med i denne quizen lenger.',
  NOT_HOST: 'Du er ikke vert for dette spillet.',
  'Invalid login credentials': 'Feil e-post eller passord.',
  'Failed to fetch': 'Ingen kontakt med serveren. Sjekk nettet.',
};
export function errText(err) {
  const msg = err?.message || String(err || '');
  for (const key of Object.keys(ERRORS)) if (msg.includes(key)) return ERRORS[key];
  return msg || 'Noe gikk galt.';
}

// RPC wrapper that throws on error
export async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return data;
}

// Server clock offset, so timers on every device agree with the database.
export async function serverOffset() {
  try {
    const t0 = Date.now();
    const now = await rpc('server_now');
    const t1 = Date.now();
    return new Date(now).getTime() - (t0 + t1) / 2;
  } catch { return 0; }
}

// Live channel per game. Messages are only "something changed" pings;
// every screen also polls, so nothing is lost if a ping is missed.
export function gameChannel(pin) {
  return sb.channel(`kviss-${pin}`, { config: { broadcast: { self: false } } });
}

// Deterministic shuffle (photo reveal order is the same on every reload).
export function seededOrder(seedText, n) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const rand = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const arr = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function notConfiguredScreen(root) {
  root.innerHTML = `<div class="card narrow">
    <h1>Ikke koblet til ennå.</h1>
    <p>Fyll inn Supabase-adressen og nøkkelen i <code>js/config.js</code>. Se README for steg-for-steg.</p>
  </div>`;
}
