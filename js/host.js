import {
  sb, configured, APP_NAME, $, $$, esc, errText, shapeSvg, TF_LABELS,
  serverOffset, gameChannel, seededOrder, fmt, notConfiguredScreen, rpc, opensCategory, isCutout,
  avatarHtml, flameSvg, storeGet, storeSet,
} from './common.js';
import { makeMap, goalIcon, dotIcon, fmtDist } from './map.js';
import { catLook, catIconSvg } from './cat-icons.js';

const bar = $('#bar');
const body = $('#body');
const ctrl = $('#ctrl');
const params = new URLSearchParams(location.search);
const gameId = params.get('game');
// Screen view: host.html?pin=123456 follows the game on another screen, without login and without controls.
const VIEW = !gameId && params.get('pin') ? params.get('pin').replace(/\D/g, '').slice(0, 6) : '';
let hits = [];                // screen view: right answers so far, for the streak flames
let soundOK = false;          // screen view: someone has clicked, so the browser lets us play sound

let game = null;
let quiz = null;
let questions = [];
let players = [];
let answers = [];
let offset = 0;
let channel = null;
let busy = false;
let rendered = '';         // key of what is on screen
let tickHandle = null;
let autoRevealing = false;
let intro = false;
let howto = -1;              // index of the point/map question whose how-to slide is up (big screen only)
let audio = null;           // the music clip playing on the big screen
let bgm = null;             // background song, looped through the quiz
let bgmRate = 1;          // start screen, shown between the lobby and the first question

const logo = `<span class="logo"><span class="dot"><i></i><i></i><i></i><i></i></span>${esc(APP_NAME)}</span>`;
const now = () => Date.now() + offset;
const currentQ = () => questions[game?.current_index] || null;

// ---------------------------------------------------------------- motion
const motionOK = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.8,.2,1)';
function enter(el, { y = 14, duration = 420, delay = 0, scale = 1 } = {}) {
  if (!el || !motionOK()) return;
  el.animate([{ opacity: 0, transform: `translateY(${y}px) scale(${scale})` }, { opacity: 1, transform: 'none' }],
    { duration, delay, easing: EASE, fill: 'backwards' });
}

// ---------------------------------------------------------------- boot
document.documentElement.classList.add('js');
(async function boot() {
  if (!configured) return notConfiguredScreen(body);
  if (VIEW) return bootView();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return message(`Du må være logget inn. <a href="admin.html">Gå til admin</a>`);
  if (!gameId) return message(`Mangler spill. <a href="admin.html">Gå til admin</a>`);

  const { data: g, error } = await sb.from('games').select('*').eq('id', gameId).single();
  if (error) return message(esc(errText(error)));
  game = g;
  const [{ data: qz }, { data: qs }] = await Promise.all([
    sb.from('quizzes').select('*').eq('id', game.quiz_id).single(),
    sb.from('questions').select('*').eq('quiz_id', game.quiz_id).order('position').order('created_at'),
  ]);
  quiz = qz; questions = qs || [];
  offset = await serverOffset();
  await loadPlayers();
  if (game.status !== 'lobby') await loadAnswers();

  channel = gameChannel(game.pin)
    .on('broadcast', { event: 'joined' }, () => loadPlayers().then(render))
    .on('broadcast', { event: 'answered' }, () => loadAnswers().then(render))
    .subscribe();

  setInterval(poll, 2000);
  window.addEventListener('keydown', (e) => {
    if (['Space', 'Enter', 'ArrowRight', 'PageDown'].includes(e.code) && !e.repeat) {
      e.preventDefault();
      $('#primary')?.click();
    }
  });
  window.addEventListener('resize', fitMedia);
  render();
})();

// ---------------- screen view
async function bootView() {
  document.title = 'Kviss: skjerm';
  document.body.classList.add('screen-view');
  try { await loadScreen(); } catch (e) {
    return message(String(e?.message || '').includes('GAME_NOT_FOUND')
      ? `Fant ikke noe spill med PIN ${esc(VIEW)}. <a href="./">Prøv en annen kode</a>` : esc(errText(e)));
  }
  offset = await serverOffset();
  channel = gameChannel(game.pin)
    .on('broadcast', { event: 'state' }, refresh)
    .on('broadcast', { event: 'joined' }, refresh)
    .on('broadcast', { event: 'answered' }, refresh)
    .on('broadcast', { event: 'intro' }, () => { if (game?.status === 'lobby') { intro = true; render(); } })
    .on('broadcast', { event: 'howto' }, ({ payload }) => { howto = Number.isInteger(payload?.index) ? payload.index : -1; render(); })
    // the main screen repeats its start-screen and how-to state, so screens that open late catch up
    .on('broadcast', { event: 'screen' }, ({ payload }) => {
      if (!payload || !game) return;
      const i = game.status === 'lobby' && !!payload.intro, h = Number.isInteger(payload.howto) ? payload.howto : -1;
      if (i !== intro || h !== howto) { intro = i; howto = h; render(); }
    })
    .subscribe();
  setInterval(refresh, 1500);
  window.addEventListener('resize', fitMedia);
  const unlock = () => { if (soundOK) return; soundOK = true; syncBgm(); if (audio?.paused && game?.status === 'question') audio.play().catch(() => {}); render(); };
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
  render();
}

async function loadScreen() {
  const data = await rpc('screen_state', { p_pin: VIEW });
  const before = game ? `${game.status}|${game.current_index}` : '';
  game = data.game; quiz = data.quiz; questions = data.questions || []; players = data.players || [];
  answers = game.status === 'question' ? Array.from({ length: data.answer_count || 0 }, () => ({})) : (data.answers || []);
  hits = data.hits || [];
  if (before && before !== `${game.status}|${game.current_index}`) {
    stopAudio();
    howto = -1;
    if (game.status !== 'lobby') intro = false;
    autoRevealing = false;
  }
}

let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try { await loadScreen(); render(); } catch { /* try again on the next round */ } finally { refreshing = false; }
}

function message(html) {
  body.innerHTML = `<div class="host-msg"><div>${html}</div></div>`;
}

async function poll() {
  if (!game || busy) return;
  channel?.send({ type: 'broadcast', event: 'screen', payload: { intro, howto } });
  if (game.status === 'lobby' || game.status === 'question') {
    await loadPlayers();
    if (game.status === 'question') await loadAnswers();
    render();
  }
}

async function loadPlayers() {
  const { data } = await sb.from('players').select('id,nickname,avatar,score,joined_at').eq('game_id', gameId).order('joined_at');
  if (data) players = data;
}
async function loadAnswers() {
  const q = currentQ();
  if (!q) { answers = []; return; }
  const { data } = await sb.from('answers').select('player_id,choice,x,y,ms,correct,points,distance')
    .eq('game_id', gameId).eq('question_id', q.id);
  if (data) answers = data;
}

// ---------------- background music
const bgmMuted = () => storeGet('kviss-bgm-muted') === '1';

// Plays when there is a song, it is not muted, and no music question is playing.
function syncBgm() {
  if (!quiz?.bg_music) return;
  if (!bgm) {
    bgm = new Audio(quiz.bg_music);
    bgm.loop = true;
    bgm.preload = 'auto';
    // Browsers block sound until someone has clicked on the page; try again on the first click.
    const retry = () => syncBgm();
    document.addEventListener('pointerdown', retry);
    document.addEventListener('keydown', retry);
  }
  bgm.volume = Math.min(1, Math.max(0, (quiz.bg_music_volume ?? 40) / 100));
  const q = currentQ();
  // The song plays only while people answer: not on results, leaderboards or the how-to slide.
  const quiet = bgmMuted() || game?.status !== 'question' || howto >= 0 || q?.type === 'music' || (VIEW && !soundOK);
  if (game?.status !== 'question') setBgmRate(1);
  if (quiet) bgm.pause();
  else if (bgm.paused) bgm.play().catch(() => { /* waits for the first click */ });
}

function setBgmRate(r) {
  r = Math.round(r * 100) / 100;
  if (!bgm || r === bgmRate) return;
  bgmRate = r;
  bgm.playbackRate = r;
}

function stopAudio() {
  if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio = null; }
}

// Plays the clip in step with the question clock, so a reload picks up at the right spot.
function startAudio(q) {
  stopAudio();
  if (!q.audio_url) return;
  const a = new Audio(q.audio_url);
  audio = a;
  a.preload = 'auto';
  const viz = $('#viz');
  a.addEventListener('playing', () => viz?.classList.add('playing'));
  a.addEventListener('pause', () => viz?.classList.remove('playing'));
  a.addEventListener('ended', () => viz?.classList.remove('playing'));
  const begin = () => {
    const elapsed = Math.max(0, (now() - new Date(game.question_started_at).getTime()) / 1000);
    try { a.currentTime = Number(q.audio_start || 0) + elapsed; } catch { /* not seekable yet */ }
    a.play().then(() => $('#playAudio')?.classList.add('hidden'))
      .catch(() => $('#playAudio')?.classList.remove('hidden')); // browser blocked autoplay: show a button
  };
  a.addEventListener('loadedmetadata', begin, { once: true });
  a.addEventListener('error', () => { const m = $('#audioMsg'); if (m) m.textContent = 'Lydklippet kunne ikke spilles.'; });
  $('#playAudio')?.addEventListener('click', begin);
}

async function goto(status, index = null) {
  if (busy || VIEW) return;
  busy = true;
  stopAudio();
  try {
    howto = -1;
    await rpc('host_goto', { p_game: gameId, p_status: status, p_index: index });
    const { data } = await sb.from('games').select('*').eq('id', gameId).single();
    game = data;
    autoRevealing = false;
    if (status === 'question') { answers = []; offset = await serverOffset(); }
    if (status === 'reveal' || status === 'leaderboard' || status === 'ended') { await loadAnswers(); await loadPlayers(); }
    channel?.send({ type: 'broadcast', event: 'state', payload: { status } });
    rendered = '';
    render();
  } catch (e) {
    alert(errText(e));
  } finally {
    busy = false;
  }
}

// ---------------------------------------------------------------- render
function render() {
  if (!game) return;
  const q = currentQ();
  const total = questions.length;
  bar.innerHTML = `
    ${logo}
    <span class="title">${esc(quiz?.title || '')}</span>
    <span class="spacer"></span>
    ${game.status !== 'lobby' && game.status !== 'ended' ? `<span class="count">Spørsmål ${game.current_index + 1} av ${total}</span>` : ''}
    <span class="pin-chip">PIN ${esc(game.pin)}</span>
    ${VIEW ? `<span class="view-chip">Skjermvisning</span>${soundOK ? '' : '<button type="button" class="btn small primary" id="soundBtn">Slå på lyd</button>'}` : ''}
    ${quiz?.bg_music ? `<button type="button" class="btn small" id="bgmBtn" aria-pressed="${bgmMuted() ? 'false' : 'true'}">${bgmMuted() ? 'Musikk av' : 'Musikk på'}</button>` : ''}
    <button type="button" class="btn small" id="fs">Fullskjerm</button>`;
  if ($('#bgmBtn')) $('#bgmBtn').onclick = () => { storeSet('kviss-bgm-muted', bgmMuted() ? '' : '1'); syncBgm(); render(); };
  syncBgm();
  $('#fs').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());

  const joinHost = new URL('./', location.href).host;
  $('#footJoin').textContent = game.status === 'ended' ? '' : `Bli med på ${joinHost} med PIN ${game.pin}`;

  const key = `${game.status}|${game.current_index}|${intro}|${howto}`;
  const fresh = key !== rendered;
  rendered = key;

  body.classList.toggle('foot-row', !!q && ((game.status === 'question' && splitQ(q))
    || (game.status === 'reveal' && (q.type === 'pin' || q.type === 'map' || hasInfo(q) || revealPic(q)))));
  if (howto >= 0) body.classList.remove('foot-row');
  if (howto >= 0) { if (fresh) renderHowto(questions[howto]); } else switch (game.status) {
    case 'lobby': if (intro) { if (fresh) renderIntro(); } else renderLobby(fresh); break;
    case 'category': if (fresh) renderCategory(q); break;
    case 'question': renderQuestion(q, fresh); break;
    case 'reveal': if (fresh) renderReveal(q); break;
    case 'leaderboard': if (fresh) renderBoard(); break;
    case 'ended': if (fresh) renderPodium(); break;
  }
  if (fresh && !(game.status === 'lobby' && !intro)) {
    enter(body.firstElementChild);
    // answer fields arrive one after another
    if (game.status === 'question') $$('.tile', body).forEach((t, n) => enter(t, { y: 18, delay: 120 + n * 70 }));
    if (game.status === 'reveal') {
      const right = $('.tile.right', body);
      if (right && motionOK()) right.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 600, delay: 200, easing: EASE });
    }
    if (game.status === 'category') {
      enter($('.cat-name', body), { y: 40, duration: 700, delay: 150, scale: 0.96 });
      const art = $('.cat-huge, .cat-photo', body);
      if (art && motionOK()) art.animate([{ opacity: 0, translate: '8% 4%', scale: '0.9' }, { opacity: 1, translate: '0 0', scale: '1' }], { duration: 1100, delay: 100, easing: EASE, fill: 'backwards' });
    }
  }
  renderControls();
}

function renderControls() {
  if (VIEW) { if (ctrl.innerHTML) ctrl.innerHTML = ''; return; }
  const last = game.current_index >= questions.length - 1;
  let html = '';
  switch (game.status) {
    case 'lobby':
      html = intro
        ? `<button type="button" class="btn" id="back">Tilbake</button><button type="button" class="btn primary" id="primary">${opensCategory(questions, 0) ? 'Første kategori' : 'Første spørsmål'}</button>`
        : `<button type="button" class="btn primary" id="primary" ${players.length ? '' : 'disabled'}>Start quiz</button>`;
      break;
    case 'question':
      html = `<button type="button" class="btn" id="primary">Vis svar nå</button>`; break;
    case 'category':
      html = `<button type="button" class="btn primary" id="primary">Start</button>`; break;
    case 'reveal':
      html = `<button type="button" class="btn primary" id="primary">${last ? 'Se vinnerne' : 'Poengtavle'}</button>`; break;
    case 'leaderboard':
      html = `<button type="button" class="btn primary" id="primary">${last ? 'Se vinnerne' : 'Neste spørsmål'}</button>`; break;
    case 'ended':
      html = `<a class="btn" href="admin.html">Til admin</a>`; break;
  }
  if (howto >= 0) html = `<button type="button" class="btn primary" id="primary">Start spørsmålet</button>`;
  const ck = `${game.status}|${players.length > 0}|${last}|${intro}|${howto}`;
  if (ctrl.dataset.k !== ck) {
    ctrl.innerHTML = html;
    ctrl.dataset.k = ck;
    $('#primary')?.addEventListener('click', primaryAction);
    $('#back')?.addEventListener('click', () => { intro = false; render(); });
  }
}

function primaryAction() {
  if (VIEW) return;
  const last = game.current_index >= questions.length - 1;
  // A question that opens a new category gets its intro screen first.
  const next = (i) => (opensCategory(questions, i) ? goto('category', i) : ask(i));
  if (howto >= 0) return goto('question', howto);
  switch (game.status) {
    case 'lobby':
      if (!intro) {
        intro = true;
        channel?.send({ type: 'broadcast', event: 'intro', payload: {} });
        return render();
      }
      return next(0);
    case 'category': return ask(game.current_index);
    case 'question': return goto('reveal');
    // After the last question: straight to the winners, no leaderboard.
    case 'reveal': return last ? goto('ended') : goto('leaderboard');
    case 'leaderboard': return last ? goto('ended') : next(game.current_index + 1);
  }
}

// The first point question and the first map question get a short how-to slide first.
const needsHowto = (i) => {
  const t = questions[i]?.type;
  return (t === 'pin' || t === 'map') && !questions.slice(0, i).some((q) => q.type === t);
};
function ask(i) {
  if (!needsHowto(i)) return goto('question', i);
  howto = i;
  channel?.send({ type: 'broadcast', event: 'howto', payload: { type: questions[i].type, index: i } });
  render();
}

function renderHowto(q) {
  const map = q.type === 'map';
  const scene = map
    ? `<svg class="howto-scene" viewBox="0 0 240 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect x="0" y="0" width="240" height="180" class="sea"/>
        <path class="land" d="M30 20 L120 12 L150 50 L132 96 L160 130 L118 168 L60 160 L40 110 L18 70 Z"/>
        <path class="land2" d="M170 30 L222 24 L230 80 L196 96 L176 70 Z"/>
      </svg>`
    : `<svg class="howto-scene" viewBox="0 0 240 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect x="0" y="0" width="240" height="180" class="sky"/>
        <rect x="26" y="70" width="60" height="110" class="b1"/><rect x="96" y="40" width="54" height="140" class="b2"/><rect x="160" y="90" width="56" height="90" class="b3"/>
        <rect x="108" y="56" width="10" height="10" class="win"/><rect x="128" y="56" width="10" height="10" class="win"/><rect x="108" y="80" width="10" height="10" class="win"/>
      </svg>`;
  const steps = map ? [
    ['Trykk på kartet', 'der du tror stedet er. Nålen havner der du trykker.'],
    ['Zoom og flytt', 'Knip med to fingre for å zoome, og dra for å flytte kartet.'],
    ['Angre?', 'Trykk et nytt sted, så flytter nålen seg.'],
    ['Ferdig', 'Trykk «Send», eller la tiden gå ut. Nålen der den står, teller.'],
  ] : [
    ['Trykk på bildet', 'der du tror svaret er. Nålen havner der du trykker.'],
    ['Zoom inn', 'Knip med to fingre for å se detaljer.'],
    ['Angre?', 'Trykk et nytt sted, så flytter nålen seg.'],
    ['Ferdig', 'Trykk «Send», eller la tiden gå ut. Nålen der den står, teller.'],
  ];
  body.innerHTML = `
    <section class="howto">
      <div class="howto-txt">
        <p class="howto-kicker">Neste spørsmål: ${map ? 'kart' : 'klikk på bildet'}</p>
        <h1 class="howto-title">Slik svarer du.</h1>
        <ol class="howto-steps">${steps.map(([h, t]) => `<li><strong>${h}</strong> ${t}</li>`).join('')}</ol>
        <p class="howto-pts">Jo nærmere, jo flere poeng. Inntil 1000.</p>
      </div>
      <div class="howto-phone" aria-hidden="true">
        <div class="howto-screen">${scene}
          <span class="howto-tap"></span><span class="howto-pin"></span>
        </div>
        <div class="howto-send">Send</div>
      </div>
    </section>`;
}

// ---------------- lobby
function renderLobby(fresh) {
  const joinUrl = new URL(`./?pin=${game.pin}`, location.href).toString();
  if (fresh) {
    const qr = qrcode(0, 'M');
    qr.addData(joinUrl);
    qr.make();
    body.innerHTML = `
      <div class="lobby">
        <div class="join-box">
          <h2>Skann for å bli med.</h2>
          <div class="qr">${qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true, alt: 'QR-kode for å bli med' })}</div>
          <div class="join-url">Eller gå til <strong>${esc(joinUrl.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</strong> og skriv:</div>
          <div class="big-pin figure">${esc(game.pin)}</div>
        </div>
        <div class="lobby-players">
          <div class="head-row"><h2>Spillere.</h2><span class="figure" id="pc" aria-live="polite">0</span></div>
          ${VIEW ? '' : '<p class="hint" id="kickHint">Klikk på et navn for å fjerne spilleren.</p>'}
          <div class="chips" id="chips"></div>
        </div>
      </div>`;
  }
  $('#pc').textContent = players.length;
  const chips = $('#chips');
  // more players, smaller name tags, so everyone fits on the screen
  chips.classList.toggle('many', players.length > 16);
  chips.classList.toggle('crowd', players.length > 32);
  const shown = new Set($$('.chip', chips).map((c) => c.dataset.id));
  const ids = new Set(players.map((p) => p.id));
  $$('.chip', chips).forEach((c) => { if (!ids.has(c.dataset.id)) c.remove(); });
  players.forEach((p) => {
    if (shown.has(p.id)) return;
    const c = document.createElement(VIEW ? 'span' : 'button');
    if (!VIEW) c.type = 'button';
    c.className = 'chip btn';
    c.dataset.id = p.id;
    c.innerHTML = `${avatarHtml(p.avatar)}<span>${esc(p.nickname)}</span>`;
    if (motionOK()) c.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 450, easing: 'cubic-bezier(.34,1.56,.64,1)' });
    if (!VIEW) c.onclick = async () => {
      if (!confirm(`Fjerne ${p.nickname}?`)) return;
      await sb.from('players').delete().eq('id', p.id);
      await loadPlayers(); render();
    };
    chips.appendChild(c);
  });
  if (!players.length && !$('.waiting-dots', chips)) {
    chips.innerHTML = `<span class="waiting waiting-dots">Venter på spillere</span>`;
  } else if (players.length) {
    $('.waiting-dots', chips)?.remove();
  }
}

// ---------------- start screen
function renderIntro() {
  const cats = new Set(questions.map((q) => String(q.category || '').trim().toLowerCase()).filter(Boolean)).size;
  const img = quiz?.intro_image;
  body.innerHTML = `
    <section class="intro ${img ? 'has-img' : ''}">
      ${img ? `<img class="intro-bg ${isCutout(img) ? 'cutout' : ''}" src="${esc(img)}" alt="">` : ''}
      <div class="intro-card">
        <h1 class="intro-title">${esc(quiz?.title || '')}</h1>
        ${quiz?.intro_text ? `<p class="intro-text">${esc(quiz.intro_text)}</p>` : ''}
        <p class="intro-meta">${players.length} spillere, ${questions.length} spørsmål${cats > 1 ? ` i ${cats} kategorier` : ''}.</p>
      </div>
    </section>`;
}

// ---------------- category intro
function renderCategory(q) {
  if (!q) return message('Fant ikke spørsmålet.');
  let n = 0;
  for (let i = game.current_index; i < questions.length; i++) {
    if (i > game.current_index && opensCategory(questions, i)) break;
    if (String(questions[i].category || '').trim().toLowerCase() !== String(q.category || '').trim().toLowerCase()) break;
    n++;
  }
  const look = catLook(quiz, q.category);
  const art = look.image
    ? `<img class="cat-photo ${isCutout(look.image) ? 'cutout' : ''}" src="${esc(look.image)}" alt="">`
    : `<div class="cat-huge">${catIconSvg(look.icon)}</div>`;
  body.innerHTML = `
    <section class="cat-screen">
      ${art}
      <div class="cat-txt">
        <h1 class="cat-name">${esc(String(q.category || '').trim())}</h1>
        <p class="cat-note">Ny kategori, ${n} spørsmål.</p>
      </div>
    </section>`;
}

// ---------------- question
function tilesHtml(q, reveal = false) {
  const items = q.type === 'tf'
    ? TF_LABELS.map((t, k) => ({ k, text: t, color: k + 1 }))
    : (q.options || []).map((t, k) => ({ k, text: t, color: k })).filter((o) => String(o.text || '').trim());
  if (q.type === 'pin' || q.type === 'map') return '';
  const counts = {};
  answers.forEach((a) => { counts[a.choice] = (counts[a.choice] || 0) + 1; });
  return `<div class="tiles">
    ${items.map((o) => {
      const right = reveal && o.k === q.correct;
      const cls = reveal ? (right ? 'right' : 'dim') : '';
      return `<div class="tile c${o.color} ${cls}">
        ${shapeSvg(o.color)}<span class="txt">${esc(o.text)}</span>
        ${right ? '<span class="tag">Riktig</span>' : ''}${reveal ? `<span class="cnt">${counts[o.k] || 0}</span>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

// Questions with a picture or a map: picture large on the left, clock, count and answers on the right.
const splitQ = (q) => !!q && (q.type === 'reveal' || q.type === 'pin' || q.type === 'map' || q.type === 'music' || !!q.image_url);
const revealPic = (q) => !!q && !!(q.info_image || q.type === 'reveal' || q.image_url);



function renderQuestion(q, fresh) {
  if (!q) return message('Fant ikke spørsmålet.');
  if (fresh) {
    let media = '';
    if (q.type === 'reveal') {
      const order = seededOrder(q.id, 36);
      media = `<div class="reveal-wrap"><img src="${esc(q.image_url)}" alt=""><div class="reveal-grid" id="grid">
        ${Array.from({ length: 36 }, (_, k) => `<i data-o="${order.indexOf(k)}"></i>`).join('')}</div></div>`;
    } else if (q.type === 'music') {
      media = `<div class="music-stage">
        <div class="music-viz" id="viz" aria-hidden="true">${'<i></i>'.repeat(28)}</div>
        <button type="button" class="btn primary hidden" id="playAudio">Spill av lyden</button>
        <p class="say" id="audioMsg">Lytt godt.</p>
      </div>`;
    } else if (q.type === 'map') {
      media = `<div class="host-map" id="hmap"></div>`;
    } else if (q.image_url) {
      media = `<img class="${isCutout(q.image_url) ? 'cutout' : ''}" src="${esc(q.image_url)}" alt="">`;
    } else {
      media = `<div class="say">Svar på mobilen.</div>`;
    }
    const count = `<div class="side-stat count"><div class="figure" id="ansCount" aria-live="polite">0</div><div class="lbl" id="ansLbl">svar</div>
      <div class="ans-meter" aria-hidden="true"><i id="ansMeter"></i></div></div>`;
    const where = q.type === 'pin' ? 'Trykk på bildet på mobilen der du tror det er.'
      : q.type === 'map' ? 'Trykk på kartet på mobilen der du tror det er.' : '';
    body.innerHTML = splitQ(q)
      ? `<div class="q-prompt">${esc(q.prompt)}</div>
        <div class="q-timebar" id="qBar" role="timer" aria-label="Tiden som er igjen"><i id="timeProg"></i></div>
        <div class="q-split ${where ? 'no-tiles' : ''}">
          <div class="q-media">${media}</div>
          <div class="q-side">
            <div class="q-stats">${count}</div>
            ${where ? `<p class="where">${where}</p>` : tilesHtml(q)}
          </div>
        </div>`
      : `<div class="q-prompt">${esc(q.prompt)}</div>
        <div class="q-timebar" id="qBar" role="timer" aria-label="Tiden som er igjen"><i id="timeProg"></i></div>
        <div class="q-plain">
          <div class="q-stats">${count}</div>
          ${tilesHtml(q)}
        </div>`;
    if (q.type === 'music') startAudio(q);
    if (q.type === 'map') makeMap($('#hmap'), { labels: false, interactive: false, view: { lat: q.map_lat, lng: q.map_lng, zoom: q.map_zoom } }).catch((e) => console.error('Kart:', e));
    $$('.q-media img').forEach((img) => img.addEventListener('load', fitMedia));
    fitMedia();
    startTick();
  }
  const c = $('#ansCount');
  if (c) c.textContent = answers.length;
  const cl = $('#ansLbl');
  if (cl) cl.textContent = players.length ? `av ${players.length} har svart` : 'svar';
  const m = $('#ansMeter');
  if (m) m.style.transform = `scaleX(${players.length ? Math.min(1, answers.length / players.length) : 0})`;

  if (!autoRevealing && players.length && answers.length >= players.length) {
    autoRevealing = true;
    setTimeout(() => { if (game.status === 'question') goto('reveal'); }, 700);
  }
}

function startTick() {
  cancelAnimationFrame(tickHandle);
  const q = currentQ();
  const start = new Date(game.question_started_at).getTime();
  const limit = q.time_limit * 1000;
  const cells = q.type === 'reveal' ? $$('#grid i') : [];
  const step = () => {
    if (game.status !== 'question') return;
    const el = Math.max(0, now() - start);
    const left = Math.max(0, limit - el);
    // The song speeds up a little towards the end: up to 15 % faster over the last 10 seconds.
    const ramp = Math.min(10000, limit / 2);
    setBgmRate(1 + 0.15 * Math.min(1, Math.max(0, (ramp - left) / ramp)));
    const prog = $('#timeProg');
    if (prog) {
      prog.style.transform = `scaleX(${left / limit})`;
      $('#qBar').classList.toggle('low', left < 5000);
    }
    if (cells.length) {
      const gone = Math.min(36, Math.floor((el / limit) * 36));
      cells.forEach((c) => c.classList.toggle('gone', Number(c.dataset.o) < gone));
    }
    if (left <= 0) {
      if (!autoRevealing) { autoRevealing = true; goto('reveal'); }
      return;
    }
    tickHandle = requestAnimationFrame(step);
  };
  tickHandle = requestAnimationFrame(step);
}

// Images must fit the space between the prompt and the answer tiles.
function fitMedia() {
  const box = $('.q-media');
  if (!box) return;
  const h = box.clientHeight - 10, w = box.clientWidth - 10; // room for the ink border and hard shadow
  $$('img', box).filter((img) => !img.closest('.info-over'))
    .forEach((img) => { img.style.maxHeight = `${h}px`; img.style.maxWidth = `${w}px`; });
}

// ---------------- reveal
// Extra facts for the answer.
//  With alternatives: the text takes the place of the alternatives (beside the right one),
//  the picture goes where the question's picture is or could be.
//  Without alternatives (map, point drop): text and picture are laid over the picture or map.
const infoText = (q) => String(q.info_text || '').trim();
const hasInfo = (q) => !!(infoText(q) || q.info_image);
function infoOver(q, corner = 'tl') {
  if (!hasInfo(q)) return '';
  return `<div class="info-over at-${corner}">
    ${q.info_image ? `<img class="${isCutout(q.info_image) ? 'cutout' : ''}" src="${esc(q.info_image)}" alt="">` : ''}
    ${infoText(q) ? `<p>${esc(infoText(q))}</p>` : ''}
  </div>`;
}
// Answer with extra facts: the picture (or the answer bars) fills the left, the right answer,
// the facts and the counts stack on the right.
function answerSide(q, right) {
  const k = q.correct;
  const color = q.type === 'tf' ? k + 1 : k;
  const label = q.type === 'tf' ? TF_LABELS[k] : (q.options || [])[k];
  const count = answers.filter((a) => a.choice === k).length;
  return `<div class="ans-side">
    <div class="tile c${color} right">${shapeSvg(color)}<span class="txt">${esc(label)}</span><span class="cnt">${count}</span></div>
    ${infoText(q) ? `<p class="info-text">${esc(infoText(q))}</p>` : ''}
    <div class="ans-stats">
      <span><b class="good">${right}</b> riktige</span>
      <span><b>${answers.length}</b> svar</span>
    </div>
  </div>`;
}

function renderReveal(q) {
  cancelAnimationFrame(tickHandle);
  if (!q) return;
  if (q.type === 'pin') return renderPinReveal(q);
  if (q.type === 'map') return renderMapReveal(q);

  let media;
  if (q.info_image) {
    media = `<img class="${isCutout(q.info_image) ? 'cutout' : ''}" src="${esc(q.info_image)}" alt="">`;
  } else if (q.type === 'reveal' || q.image_url) {
    media = `<img class="${isCutout(q.image_url) ? 'cutout' : ''}" src="${esc(q.image_url)}" alt="">`;
  } else {
    const items = q.type === 'tf'
      ? TF_LABELS.map((t, k) => ({ k, color: k + 1 }))
      : (q.options || []).map((t, k) => ({ k, t, color: k })).filter((o) => String(o.t || '').trim());
    const counts = items.map((o) => answers.filter((a) => a.choice === o.k).length);
    const max = Math.max(1, ...counts);
    media = `<div class="bars">
      ${items.map((o, n) => `
        <div class="bar-col">
          <div class="figure">${counts[n]}</div>
          <div class="bar c${o.color} ${o.k === q.correct ? '' : 'off'}" style="height:${Math.max(3, (counts[n] / max) * 80)}%"></div>
          ${shapeSvg(o.color)}
        </div>`).join('')}
    </div>`;
  }
  const right = answers.filter((a) => a.correct).length;
  body.innerHTML = hasInfo(q) || revealPic(q)
    ? `<div class="q-prompt">${esc(q.prompt)}</div>
      <div class="ans-info">
        <div class="q-media">${media}</div>
        ${answerSide(q, right)}
      </div>`
    : `<div class="q-prompt">${esc(q.prompt)}</div>
      <div class="q-mid">
        <div class="side-stat good"><div class="figure">${right}</div><div class="lbl">riktige</div></div>
        <div class="q-media">${media}</div>
        <div class="side-stat"><div class="figure">${answers.length}</div><div class="lbl">svar</div></div>
      </div>
      ${tilesHtml(q, true)}`;
  $$('.q-media img').forEach((img) => img.addEventListener('load', fitMedia));
  fitMedia();
}

async function renderMapReveal(q) {
  const L = window.L;
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const sorted = [...answers].filter((a) => a.x != null).sort((a, b) => a.distance - b.distance);
  const best = sorted[0];
  body.innerHTML = `
    <div class="q-prompt">${esc(q.prompt)}</div>
    <div class="q-mid solo">
      <div class="q-media"><div class="map-wrap"><div class="host-map" id="hmap"></div>${infoOver(q)}</div></div>
    </div>
    <div class="pin-summary">${best
      ? `<span>Nærmest: <span class="who">${esc(byId[best.player_id]?.nickname || '')}</span>, ${fmtDist(best.distance)} unna, ${fmt(best.points)} poeng</span>`
      : '<span>Ingen svarte.</span>'}<span class="n">${answers.length} svar</span></div>`;
  const map = await makeMap($('#hmap'), { labels: false, interactive: false, view: { lat: q.target_lat, lng: q.target_lng, zoom: 8 } });
  const goal = [q.target_lat, q.target_lng];
  const pts = [goal];
  // furthest first, so the closest guesses are drawn on top
  [...sorted].reverse().forEach((a) => {
    const n = sorted.indexOf(a);
    const at = [a.y, a.x];
    pts.push(at);
    L.polyline([at, goal], { className: 'map-line', interactive: false }).addTo(map);
    const m = L.marker(at, { icon: dotIcon(n), interactive: false }).addTo(map);
    if (n < 5) m.bindTooltip(`${byId[a.player_id]?.nickname || ''}, ${fmtDist(a.distance)}`, { permanent: true, direction: 'top', className: 'map-tip', offset: [0, -10] });
  });
  L.marker(goal, { icon: goalIcon(), interactive: false, zIndexOffset: 1000 }).addTo(map);
  // keep the pins clear of the facts panel in the top-left corner
  const fit = () => {
    map.invalidateSize();
    const over = $('.info-over', body);
    const left = over ? over.offsetWidth + 60 : 70;
    if (pts.length > 1) map.fitBounds(pts, { paddingTopLeft: [left, 70], paddingBottomRight: [70, 70], maxZoom: 15 });
  };
  requestAnimationFrame(fit);
  setTimeout(fit, 350);
}

function renderPinReveal(q) {
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const sorted = [...answers].filter((a) => a.x != null).sort((a, b) => a.distance - b.distance);
  const dots = sorted.map((a, n) => {
    const label = n < 5 ? `<span class="pin-label" style="left:${a.x * 100}%;top:${a.y * 100}%">${esc(byId[a.player_id]?.nickname || '')}</span>` : '';
    return `<span class="pin-dot c${n % 4}" style="left:${a.x * 100}%;top:${a.y * 100}%"></span>${label}`;
  }).join('');
  const best = sorted[0];
  body.innerHTML = `
    <div class="q-prompt">${esc(q.prompt)}</div>
    <div class="q-mid solo">
      <div class="q-media"><div class="pin-wrap"><img src="${esc(q.image_url)}" alt="">
        <span class="pin-target" style="left:${q.target_x * 100}%;top:${q.target_y * 100}%"></span>${dots}${infoOver(q, (q.target_y < 0.5 ? 'b' : 't') + (q.target_x < 0.5 ? 'r' : 'l'))}</div></div>
    </div>
    <div class="pin-summary">${best
      ? `<span>Nærmest: <span class="who">${esc(byId[best.player_id]?.nickname || '')}</span>, ${fmt(best.points)} poeng</span>`
      : '<span>Ingen svarte.</span>'}<span class="n">${answers.length} svar</span></div>`;
  $$('.q-media img').forEach((img) => img.addEventListener('load', fitMedia));
  fitMedia();
}

// ---------------- leaderboard
// Correct answers in a row up to the current question. The flame goes to the longest streak
// (3 or more), but only while one or two players hold it.
async function streakHolders() {
  const { data } = VIEW ? { data: hits } : await sb.from('answers').select('player_id,question_id,correct').eq('game_id', gameId).eq('correct', true);
  const hit = new Set((data || []).map((a) => `${a.player_id}|${a.question_id}`));
  const streak = {};
  for (const p of players) {
    let s = 0;
    for (let i = game.current_index; i >= 0; i--) {
      if (hit.has(`${p.id}|${questions[i]?.id}`)) s++; else break;
    }
    streak[p.id] = s;
  }
  const best = Math.max(0, ...Object.values(streak));
  const holders = Object.keys(streak).filter((id) => streak[id] === best);
  return best >= 3 && holders.length <= 2 ? Object.fromEntries(holders.map((id) => [id, best])) : {};
}

const byScore = (key) => (a, b) => (b[key] - a[key]) || (new Date(a.joined_at) - new Date(b.joined_at));

async function renderBoard() {
  const gains = Object.fromEntries(answers.map((a) => [a.player_id, a.points]));
  const flames = await streakHolders();
  if (game.status !== 'leaderboard') return;
  const list = players.map((p) => ({ ...p, before: p.score - (gains[p.id] || 0) }));
  const now = [...list].sort(byScore('score'));
  const prev = [...list].sort(byScore('before'));
  const prevRank = Object.fromEntries(prev.map((p, n) => [p.id, n]));
  const top = now.slice(0, 5);
  const showMoves = game.current_index > 0;
  // Nobody on the list got this one right: lift the best player of the round from further down.
  const rightIds = new Set(answers.filter((a) => a.correct).map((a) => a.player_id));
  const fire = top.some((p) => rightIds.has(p.id)) ? null
    : now.slice(5)
      .filter((p) => (gains[p.id] || 0) > 0)
      .sort((a, b) => (rightIds.has(b.id) - rightIds.has(a.id)) || (gains[b.id] - gains[a.id]))[0] || null;
  const fireHtml = fire ? `
    <aside class="on-fire" aria-label="Rundens beste">
      <p class="fire-kicker">${flameSvg} I flammer denne runden</p>
      ${avatarHtml(fire.avatar, 'fire-av')}
      <p class="fire-name">${esc(fire.nickname)}</p>
      <p class="fire-gain">+${fmt(gains[fire.id])} poeng</p>
      <p class="fire-note">Rundens beste, nå på ${now.indexOf(fire) + 1}. plass.</p>
    </aside>` : '';
  body.innerHTML = `
    <h1 class="board-title">Poengtavle.</h1>
    <div class="board-area ${fire ? 'with-fire' : ''}">
    <div class="board">
      ${top.map((p, n) => {
        const moved = prevRank[p.id] - n;
        return `
        <div class="board-row ${n === 0 ? 'first' : ''}" data-id="${p.id}">
          <span class="pos">${n + 1}.</span>
          ${avatarHtml(p.avatar, 'board-av')}
          <span class="name">${esc(p.nickname)}</span>
          ${flames[p.id] ? `<span class="streak" title="${flames[p.id]} riktige på rad">${flameSvg}${flames[p.id]}</span>` : ''}
          ${showMoves && moved ? `<span class="move ${moved > 0 ? 'up' : 'down'}">${moved > 0 ? '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.5L9.5 8.5h-9z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 8.5L.5 1.5h9z" fill="currentColor"/></svg>'}${Math.abs(moved)}</span>` : ''}
          ${gains[p.id] ? `<span class="gain">+${fmt(gains[p.id])}</span>` : ''}
          <span class="score" data-from="${p.before}" data-to="${p.score}">${fmt(motionOK() ? p.before : p.score)}</span>
        </div>`;
      }).join('') || '<div class="host-msg">Ingen spillere</div>'}
    </div>${fireHtml}
    </div>`;
  const fc = $('.on-fire', body);
  if (fc && motionOK()) fc.animate([{ opacity: 0, transform: 'translateX(40px) rotate(3deg)' }, { opacity: 1, transform: 'none' }], { duration: 700, delay: 1500, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'backwards' });
  if (!motionOK()) { $$('.move', body).forEach((m) => m.classList.add('show')); return; }

  // Rows start where they stood before this question and glide to their new place.
  const rows = $$('.board-row', body);
  if (!rows.length) return;
  const step = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : rows[0].offsetHeight;
  rows.forEach((row, n) => {
    const from = Math.min(prevRank[row.dataset.id], top.length);
    const dy = (from - n) * step;
    row.style.zIndex = from > n ? 3 : from < n ? 1 : 2; // climbers pass in front
    row.animate([
      { transform: `translateY(${dy}px)`, opacity: from >= top.length ? 0 : 1 },
      { transform: 'none', opacity: 1 },
    ], { duration: 1000, delay: 450 + n * 60, easing: EASE, fill: 'backwards' });
  });
  // Scores count up while the rows move.
  const t0 = performance.now() + 450;
  const nums = $$('.score[data-to]', body);
  const tick = (t) => {
    const k = Math.min(1, Math.max(0, (t - t0) / 1100));
    const e = 1 - Math.pow(1 - k, 3);
    nums.forEach((el) => { el.textContent = fmt(Math.round(+el.dataset.from + (+el.dataset.to - +el.dataset.from) * e)); });
    if (k < 1 && game.status === 'leaderboard') requestAnimationFrame(tick);
    else $$('.move', body).forEach((m) => m.classList.add('show'));
  };
  requestAnimationFrame(tick);
}

// ---------------- podium
function renderPodium() {
  const top = [...players].sort(byScore('score'));
  const pod = (p, place) => p ? `
    <div class="pod p${place}">
      ${avatarHtml(p.avatar, 'pod-av')}
      <div class="who">${esc(p.nickname)}</div>
      <div class="pts">${fmt(p.score)} poeng</div>
      <div class="block">${place}</div>
    </div>` : `<div class="pod p${place}" aria-hidden="true" style="visibility:hidden"><div class="block"></div></div>`;
  const rest = top.slice(3);
  body.innerHTML = `
    <div class="final ${rest.length ? '' : 'solo'}">
      <div class="final-podium">
        <h1 class="board-title">Vinnere.</h1>
        <div class="podium">${pod(top[1], 2)}${pod(top[0], 1)}${pod(top[2], 3)}</div>
      </div>
      ${rest.length ? `
        <div class="final-rest">
          <h2>Resten av feltet.</h2>
          <ol class="results ${rest.length > 12 ? 'two' : ''}" start="4">
            ${rest.map((p, n) => `<li><span class="pos">${n + 4}.</span>${avatarHtml(p.avatar)}<span class="name">${esc(p.nickname)}</span><span class="score">${fmt(p.score)}</span></li>`).join('')}
          </ol>
        </div>` : ''}
    </div>`;
}
