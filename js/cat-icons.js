// Standard category icons (64x64, bold line drawings, stroke = currentColor) and the
// automatic choice from a category's name. An icon chosen in the editor, or an uploaded
// picture, takes precedence.
const L = 'fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"';
export const CAT_ICONS = {
  jul:      { name: 'Jul', words: 'jul, nissen, vinter', svg: `<path ${L} d="M32 9 46 26h-6l10 13h-8l11 13H11l11-13h-8l10-13h-6z"/><path ${L} d="M28 52v8h8v-8"/><circle cx="32" cy="7" r="4" fill="currentColor"/>` },
  musikk:   { name: 'Musikk', words: 'musikk, sang, låter', svg: `<path ${L} d="M24 47V15l27-6v32"/><circle cx="17" cy="47" r="7.5" fill="currentColor"/><circle cx="44" cy="41" r="7.5" fill="currentColor"/><path ${L} d="M24 24l27-6"/>` },
  historie: { name: 'Historie', words: 'historie, fortid', svg: `<path ${L} d="M8 22 32 8l24 14z"/><path ${L} d="M16 28v20M26 28v20M38 28v20M48 28v20M10 54h44M12 49h40"/>` },
  sport:    { name: 'Sport', words: 'sport, fotball, idrett', svg: `<path ${L} d="M20 9h24v14a12 12 0 0 1-24 0z"/><path ${L} d="M20 14h-8v4a9 9 0 0 0 9 9M44 14h8v4a9 9 0 0 1-9 9M32 35v10M22 55h20M26 45h12v10H26z"/>` },
  geografi: { name: 'Geografi', words: 'geografi, steder, reise, kart', svg: `<circle ${L} cx="32" cy="32" r="24"/><ellipse ${L} cx="32" cy="32" rx="10" ry="24"/><path ${L} d="M8 32h48M12 20h40M12 44h40"/>` },
  film:     { name: 'Film og TV', words: 'film, tv, serier', svg: `<rect ${L} x="8" y="26" width="48" height="28" rx="2"/><path ${L} d="M8 26 10 13l45-6 1 13"/><path ${L} d="M20 11.5 24 24M34 9.5 38 22"/><path d="M27 33v14l12-7z" fill="currentColor"/>` },
  mat:      { name: 'Mat og drikke', words: 'mat, drikke, oppskrift', svg: `<path ${L} d="M18 8v14a6 6 0 0 0 12 0V8M24 8v48"/><path ${L} d="M44 8c7 5 8 20 0 24v24"/>` },
  natur:    { name: 'Natur og dyr', words: 'natur, dyr, planter', svg: `<path ${L} d="M54 10C26 10 10 24 10 42c0 6 2 10 4 12 4-18 14-28 26-34-12 9-20 20-23 35 3 1 6 1 9 1 20 0 28-18 28-46z"/>` },
  kontoret: { name: 'Jobb og kontor', words: 'kontoret, jobb, kolleger', svg: `<rect ${L} x="8" y="22" width="48" height="32" rx="3"/><path ${L} d="M24 22v-7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7M8 35h48"/><rect x="28" y="31" width="8" height="8" rx="1" fill="currentColor"/>` },
  vitenskap:{ name: 'Vitenskap', words: 'vitenskap, kjemi, teknologi', svg: `<path ${L} d="M24 8h16M28 8v18L12 51a3.5 3.5 0 0 0 3 5h34a3.5 3.5 0 0 0 3-5L36 26V8"/><path d="M18.5 42h27l5.5 9.5a2 2 0 0 1-2 2.5H15a2 2 0 0 1-2-2.5z" fill="currentColor"/>` },
  kunst:    { name: 'Kunst og kultur', words: 'kunst, kultur, bøker', svg: `<path ${L} d="M32 8C18 8 8 18 8 31s10 25 22 25c4 0 6-2 6-5s-3-4-3-7 2-5 6-5h7c6 0 10-4 10-10C56 17 46 8 32 8z"/><circle cx="21" cy="26" r="4" fill="currentColor"/><circle cx="31" cy="18" r="4" fill="currentColor"/><circle cx="43" cy="22" r="4" fill="currentColor"/>` },
  blandet:  { name: 'Alt annet', words: 'brukes når navnet ikke passer', svg: `<path ${L} d="M32 8a16 16 0 0 0-9 29c2 2 3 4 3 7v2h12v-2c0-3 1-5 3-7a16 16 0 0 0-9-29z"/><path ${L} d="M26 52h12M28 58h8"/><path ${L} d="M32 16a8 8 0 0 0-8 8"/>` },
};

const WORDS = {"jul": ["jul", "christmas", "xmas", "nisse", "vinter", "advent", "snø", "pepperkake"], "musikk": ["musikk", "sang", "låt", "music", "song", "band", "artist", "melodi", "konsert", "hits"], "historie": ["histori", "fortid", "oldtid", "history", "vikingtid", "krig"], "sport": ["sport", "fotball", "idrett", "ski", "håndball", "ol", "vm", "em", "langrenn", "football"], "geografi": ["geografi", "sted", "reise", "kart", "land", "verden", "hovedstad", "by", "byer", "geography", "travel"], "film": ["film", "tv", "serie", "kino", "movie", "netflix", "skuespill"], "mat": ["mat", "drikke", "oppskrift", "kjøkken", "food", "drink", "vin", "øl", "kaffe", "kake"], "natur": ["natur", "dyr", "plante", "skog", "fugl", "animal", "nature", "hav"], "kontoret": ["kontor", "jobb", "kolleg", "arbeid", "firma", "bedrift", "office", "work", "ansatt"], "vitenskap": ["vitenskap", "kjemi", "fysikk", "teknologi", "data", "science", "tech", "matte", "matematikk", "romfart"], "kunst": ["kunst", "kultur", "bok", "bøker", "litteratur", "maleri", "art", "teater", "forfatter"]};

// Word starts match ("Julesanger" -> jul); words of 2 letters must match whole ("OL", "VM").
export function autoIcon(name) {
  const tokens = String(name || '').toLowerCase().split(/[^a-zæøåäöü0-9]+/).filter(Boolean);
  for (const [key, list] of Object.entries(WORDS)) {
    if (tokens.some((t) => list.some((w) => (w.length <= 2 ? t === w : t.startsWith(w))))) return key;
  }
  return 'blandet';
}
export const styleKey = (name) => String(name || '').trim().toLowerCase();
// The look of one category: { icon, image } where icon is the chosen or automatic icon.
export function catLook(quiz, name) {
  const s = (quiz?.category_style || {})[styleKey(name)] || {};
  return { icon: CAT_ICONS[s.icon] ? s.icon : autoIcon(name), chosen: !!CAT_ICONS[s.icon], image: s.image || null };
}
export const catIconSvg = (key, attrs = '') => `<svg viewBox="0 0 64 64" aria-hidden="true" ${attrs}>${(CAT_ICONS[key] || CAT_ICONS.blandet).svg}</svg>`;
