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
