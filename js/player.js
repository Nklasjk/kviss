import {
  sb, configured, APP_NAME, $, $$, esc, errText, shapeSvg, TF_LABELS, rpc,
  serverOffset, gameChannel, fmt, storeGet, storeSet, notConfiguredScreen,
  AVATARS, AVATAR_KEYS, avatarHtml, flameSvg,
} from './common.js';
import { makeMap, pinIcon, fmtDist } from './map.js';

const app = $('#app');
const STORE = 'kviss-player';
const urlPin = (new URLSearchParams(location.search).get('pin') || '').replace(/\D/g, '');
const logo = `<span class="logo"><span class="dot"><i></i><i></i><i></i><i></i></span>${esc(APP_NAME)}</span>`;

let me = storeGet(STORE);
if (me && urlPin && me.pin !== urlPin) me = null;

let state = null;
let offset = 0;
let channel = null;
let pollTimer = null;
let screenKey = '';
let point = null;
let sending = false;
let timeUp = false;
let raf = null;
let starting = false;
let howtoType = '';   // the big screen is showing how to answer a point or map question

const now = () => Date.now() + offset;

// ---------------------------------------------------------------- boot
if (!configured) notConfiguredScreen(app);
else if (me) startSession();
else joinView(urlPin);

// ---------------------------------------------------------------- join
function joinView(pin = '', note = '') {
  const saved = storeGet('kviss-avatar');
  const chosenAvatar = AVATARS[saved] ? saved : AVATAR_KEYS[Math.floor(Math.random() * AVATAR_KEYS.length)];
  stopSession();
  app.className = 'p-app';
  app.innerHTML = `
    <div class="p-main">
      <form class="join-card" id="join">
        <div class="logo">${logo}</div>
        <div class="field ${pin ? 'hidden' : ''}">
          <label for="pin">Spill-PIN</label>
          <input id="pin" name="pin" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="123456" value="${esc(pin)}">
        </div>
        <div class="field">
          <label for="nick">Ditt navn</label>
          <input id="nick" name="nickname" maxlength="20" autocomplete="nickname" placeholder="Kallenavn" value="${esc(storeGet('kviss-nick') || '')}">
        </div>
        <fieldset class="av-pick">
          <legend>Velg figur</legend>
          <div class="av-grid">
            ${AVATAR_KEYS.map((k) => `<label class="av-opt" title="${AVATARS[k].name}">
              <input type="radio" name="avatar" value="${k}" ${k === chosenAvatar ? 'checked' : ''}>${avatarHtml(k)}</label>`).join('')}
          </div>
        </fieldset>
        <p class="error" id="err" role="alert">${esc(note)}</p>
        <button type="submit" class="btn primary big">Bli med</button>
        <button type="button" class="btn link-btn" id="watchBtn">Bare se skjermen</button>
        ${pin ? `<p class="pin-note">PIN ${esc(pin)}. <a href="./" id="otherPin">Bruk en annen kode</a></p>` : ''}
      </form>
    </div>`;
  (pin ? $('#nick') : $('#pin')).focus();
  // An extra screen for a group or another office: same view as the big screen, no answering.
  $('#watchBtn').addEventListener('click', () => {
    const p = ($('#pin').value || '').replace(/\D/g, '');
    if (p.length !== 6) { $('#err').textContent = 'Skriv PIN-koden først.'; $('#pin').closest('.field')?.classList.remove('hidden'); $('#pin').focus(); return; }
    location.href = `host.html?pin=${p}`;
  });
  $('#join').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#join .btn');
    const p = $('#pin').value.replace(/\D/g, '');
    const n = $('#nick').value.trim();
    if (p.length !== 6) { $('#err').textContent = 'PIN-koden har 6 siffer.'; return; }
    if (!n) { $('#err').textContent = 'Skriv navnet ditt.'; return; }
    btn.disabled = true; $('#err').textContent = '';
    try {
      const av = $('input[name="avatar"]:checked')?.value || '';
      let r;
      try {
        r = await rpc('join_game', { p_pin: p, p_nickname: n, p_avatar: av });
      } catch (err) {
        // A database without figures yet: join without one rather than fail.
        if (!/p_avatar|function|schema cache/i.test(err?.message || '')) throw err;
        r = await rpc('join_game', { p_pin: p, p_nickname: n });
      }
      storeSet('kviss-avatar', av);
      me = { pin: p, player_id: r.player_id, secret: r.secret, nickname: r.nickname, avatar: r.avatar };
      storeSet(STORE, me);
      storeSet('kviss-nick', n);
      if (urlPin !== p) history.replaceState(null, '', `?pin=${p}`);
      startSession();
      channel?.send({ type: 'broadcast', event: 'joined', payload: {} });
    } catch (err) {
      $('#err').textContent = errText(err);
      btn.disabled = false;
    }
  });
}

// ---------------------------------------------------------------- session
async function startSession() {
  app.innerHTML = `<div class="p-center"><div class="spinner" role="status" aria-label="Kobler til"></div></div>`;
  offset = await serverOffset();
  channel = gameChannel(me.pin)
    .on('broadcast', { event: 'state' }, () => refresh())
    .on('broadcast', { event: 'intro' }, () => { starting = true; screenKey = ''; render(); })
    .on('broadcast', { event: 'howto' }, ({ payload }) => { howtoType = payload?.type || 'pin'; screenKey = ''; render(); })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') channel.send({ type: 'broadcast', event: 'joined', payload: {} });
    });
  pollTimer = setInterval(refresh, 2500);
  document.addEventListener('visibilitychange', onVisible);
  refresh();
}
function onVisible() { if (!document.hidden) refresh(); }
function stopSession() {
  clearInterval(pollTimer);
  cancelAnimationFrame(raf);
  document.removeEventListener('visibilitychange', onVisible);
  if (channel) { sb.removeChannel(channel); channel = null; }
}

let refreshing = false;
async function refresh() {
  if (!me || refreshing) return;
  refreshing = true;
  try {
    state = await rpc('player_state', { p_player: me.player_id, p_secret: me.secret });
    render();
  } catch (err) {
    if (String(err?.message).includes('NO_PLAYER')) {
      storeSet(STORE, null);
      const pin = me.pin; me = null;
      joinView(pin, 'Du er ikke med i spillet lenger. Bli med på nytt.');
    }
  } finally {
    refreshing = false;
  }
}

// ---------------------------------------------------------------- render
function topBar() {
  return `<div class="p-top">${logo}<span class="spacer"></span>
    ${avatarHtml(state?.avatar ?? me?.avatar)}
    <span class="name">${esc(state?.nickname || me?.nickname || '')}</span>
    <span class="score" id="score" aria-label="Poeng">${fmt(state?.score)}</span></div>`;
}

function render() {
  if (!state) return;
  const q = state.question;
  if (state.status === 'question' || state.status === 'ended') howtoType = '';
  const key = [state.status, state.index, q?.id, state.answered, timeUp, starting, howtoType].join('|');
  if (key === screenKey) { const s = $('#score'); if (s) s.textContent = fmt(state.score); return; }
  if (state.index !== Number(screenKey.split('|')[1]) || state.status !== 'question') timeUp = false;
  screenKey = [state.status, state.index, q?.id, state.answered, timeUp, starting, howtoType].join('|');
  cancelAnimationFrame(raf);
  app.className = 'p-app';

  if (howtoType) {
    const map = howtoType === 'map';
    app.innerHTML = topBar() + center(`
      <h1>Neste: ${map ? 'kart' : 'klikk på bildet'}.</h1>
      <ol class="p-howto">
        <li>Trykk der du tror det er.</li>
        <li>Knip med to fingre for å zoome${map ? ', dra for å flytte' : ''}.</li>
        <li>Trykk et nytt sted for å flytte nålen.</li>
        <li>Trykk «Send», eller la tiden gå ut.</li>
      </ol>
      <p class="muted">Jo nærmere, jo flere poeng.</p>`);
  } else switch (state.status) {
    case 'lobby':
      app.innerHTML = topBar() + center(starting
        ? `<h1>Quizen starter nå.</h1><p class="muted">Følg med på storskjermen.</p>`
        : `<h1>Du er med.</h1><p class="muted">Se etter navnet ditt på skjermen.<br>Quizen starter snart.</p>`);
      break;
    case 'question':
      if (state.answered) {
        app.innerHTML = topBar() + center(`<h1>Svar sendt.</h1>
          <p class="muted">Venter på de andre.</p>`);
      } else if (timeUp || remaining() <= 0) {
        app.innerHTML = topBar() + center(`<h1>Tiden er ute.</h1>`);
      } else {
        renderAnswer(q);
      }
      break;
    case 'category':
      app.innerHTML = topBar() + center(`
        <h1>${esc(state.category || '')}</h1>
        <p class="muted">Ny kategori. Følg med på storskjermen.</p>`);
      break;
    case 'reveal':
    case 'leaderboard':
      renderResult();
      break;
    case 'ended':
      renderEnd();
      break;
  }
  // each new screen slides softly into place
  const main = app.querySelector('.p-main, .p-result');
  if (main && motionOK()) {
    main.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
    $$('.p-ans', app).forEach((b, n) => b.animate([{ opacity: 0, transform: 'translateY(16px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 60 + n * 60, easing: EASE, fill: 'backwards' }));
    const head = app.querySelector('.p-result .head, .p-result .pts');
    if (head) head.animate([{ transform: 'scale(.7)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, delay: 80, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'backwards' });
  }
}
const motionOK = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2,.8,.2,1)';

const center = (html) => `<div class="p-main"><div class="p-center">${html}</div></div>`;

function remaining() {
  const q = state.question;
  if (!q) return 0;
  return q.time_limit * 1000 - (now() - new Date(q.started_at).getTime());
}

function startTimer() {
  const q = state.question;
  const limit = q.time_limit * 1000;
  const bar = $('#tb');
  const step = () => {
    const left = remaining();
    if (bar) bar.style.transform = `scaleX(${Math.max(0, left / limit)})`;
    // Point drop: a placed point counts as the answer when time runs out.
    if ((q.type === 'pin' || q.type === 'map') && point && !sending && !state.answered && left <= 250) {
      send(null, point.x, point.y);
      return;
    }
    if (left <= 0) { timeUp = true; screenKey = ''; render(); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

function renderAnswer(q) {
  point = null;
  const head = `<div class="p-timebar"><i id="tb"></i></div><div class="p-prompt">${esc(q.prompt)}</div>`;
  if (q.type === 'map') {
    app.innerHTML = topBar() + `<div class="p-main">${head}
      <div class="p-map" id="pmap"></div>
      <p class="p-pin-help" id="pinHelp">Trykk på kartet der du tror det er. Zoom med to fingre.</p>
      <div class="p-pin-actions">
        <button type="button" class="btn primary big p-send" id="send" disabled>Send svar</button>
      </div></div>`;
    let marker = null;
    makeMap($('#pmap'), { labels: false, interactive: true, view: q.map || undefined }).then((map) => map.on('click', (e) => {
      const p = e.latlng.wrap();
      point = { x: p.lng, y: p.lat };
      if (marker) marker.setLatLng(p); else marker = window.L.marker(p, { icon: pinIcon(), interactive: false }).addTo(map);
      $('#send').disabled = false;
      $('#pinHelp').textContent = 'Nålen sendes av seg selv når tiden er ute. Trykk et annet sted for å flytte den.';
    })).catch(() => { $('#pinHelp').textContent = 'Kartet kunne ikke lastes. Sjekk nettet.'; });
    $('#send').addEventListener('click', () => point && send(null, point.x, point.y));
  } else if (q.type === 'pin') {
    app.innerHTML = topBar() + `<div class="p-main">${head}
      <div class="p-pin-stage">
        <div class="p-pin-img" id="pinImg"><div class="p-pin-layer" id="pinLayer"><img src="${esc(q.image_url)}" alt="" draggable="false"></div></div>
      </div>
      <p class="p-pin-help" id="pinHelp">Trykk der du tror det er. Knip med to fingre for å zoome.</p>
      <div class="p-pin-actions">
        <button type="button" class="btn big hidden" id="unzoom">Vis hele bildet</button>
        <button type="button" class="btn primary big p-send" id="send" disabled>Send svar</button>
      </div></div>`;
    setupPinZoom($('#pinImg'), $('#pinLayer'), (x, y) => {
      point = { x, y };
      $('#send').disabled = false;
      $('#pinHelp').textContent = 'Punktet sendes av seg selv når tiden er ute. Trykk et annet sted for å flytte det.';
    });
    $('#send').addEventListener('click', () => point && send(null, point.x, point.y));
  } else {
    const items = q.type === 'tf'
      ? TF_LABELS.map((t, k) => ({ k, t, c: k + 1 }))
      : (q.options || []).map((t, k) => ({ k, t, c: k })).filter((o) => String(o.t || '').trim());
    app.innerHTML = topBar() + `<div class="p-main">${head}
      <div class="p-answers ${items.length <= 2 ? 'two' : ''}">
        ${items.map((o) => `<button type="button" class="p-ans c${o.c}" data-k="${o.k}">${shapeSvg(o.c)}<span>${esc(o.t)}</span></button>`).join('')}
      </div></div>`;
    $$('.p-ans').forEach((b) => b.addEventListener('click', () => send(Number(b.dataset.k))));
  }
  startTimer();
}

// Pinch to zoom, drag to pan, tap to place. The marker keeps its size on screen,
// so it covers less of the picture the further in you zoom.
function setupPinZoom(view, layer, onPlace) {
  let s = 1, tx = 0, ty = 0;
  const pts = new Map();
  let gesture = null;
  let mark = null;

  const clamp = () => {
    const w = view.clientWidth, h = view.clientHeight;
    s = Math.min(6, Math.max(1, s));
    tx = Math.min(0, Math.max(w - w * s, tx));
    ty = Math.min(0, Math.max(h - h * s, ty));
  };
  const apply = () => {
    clamp();
    layer.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    if (mark) mark.style.transform = `translate(-50%, -50%) scale(${1 / s})`;
    $('#unzoom')?.classList.toggle('hidden', s <= 1.01);
  };
  const two = () => {
    const [a, b] = [...pts.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };

  view.addEventListener('pointerdown', (e) => {
    try { view.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      gesture = { kind: 'tap', x0: e.clientX, y0: e.clientY, tx0: tx, ty0: ty, t0: performance.now() };
    } else if (pts.size === 2) {
      const r = view.getBoundingClientRect(), g = two();
      gesture = { kind: 'pinch', d0: g.d, s0: s, px: (g.mx - r.left - tx) / s, py: (g.my - r.top - ty) / s };
    }
  });
  view.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !gesture) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = view.getBoundingClientRect();
    if (gesture.kind === 'pinch' && pts.size >= 2) {
      const g = two();
      s = gesture.s0 * (g.d / Math.max(1, gesture.d0));
      s = Math.min(6, Math.max(1, s));
      tx = g.mx - r.left - gesture.px * s;
      ty = g.my - r.top - gesture.py * s;
      apply();
    } else if (pts.size === 1 && gesture.kind !== 'pinch') {
      const dx = e.clientX - gesture.x0, dy = e.clientY - gesture.y0;
      if (gesture.kind === 'tap' && Math.hypot(dx, dy) > 8) gesture.kind = 'pan';
      if (gesture.kind === 'pan' && s > 1) { tx = gesture.tx0 + dx; ty = gesture.ty0 + dy; apply(); }
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (gesture?.kind === 'tap' && pts.size === 0 && performance.now() - gesture.t0 < 600) {
      const r = view.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - r.left - tx) / s / r.width));
      const y = Math.min(1, Math.max(0, (e.clientY - r.top - ty) / s / r.height));
      if (!mark) { mark = document.createElement('span'); mark.className = 'target-mark'; layer.appendChild(mark); }
      mark.style.left = `${x * 100}%`;
      mark.style.top = `${y * 100}%`;
      apply();
      onPlace(x, y);
    }
    if (pts.size === 0) gesture = null;
    else if (pts.size === 1 && gesture?.kind === 'pinch') {
      const [p] = [...pts.values()];
      gesture = { kind: 'pan', x0: p.x, y0: p.y, tx0: tx, ty0: ty, t0: 0 };
    }
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
  $('#unzoom')?.addEventListener('click', () => { s = 1; tx = 0; ty = 0; apply(); });
}

async function send(choice, x = null, y = null) {
  if (sending) return;
  sending = true;
  $$('.p-ans, #send').forEach((b) => { b.disabled = true; });
  try {
    await rpc('submit_answer', {
      p_player: me.player_id, p_secret: me.secret, p_question: state.question.id,
      p_choice: choice, p_x: x, p_y: y,
    });
    state.answered = true;
    channel?.send({ type: 'broadcast', event: 'answered', payload: {} });
  } catch (err) {
    const m = String(err?.message);
    if (m.includes('ALREADY')) state.answered = true;
    else if (m.includes('CLOSED') || m.includes('TOO_LATE')) timeUp = true;
    else alert(errText(err));
  } finally {
    sending = false;
    screenKey = '';
    render();
  }
}

function rankText() {
  const r = state.rank;
  return `Du er på ${r}. plass av ${state.players}.`;
}

function renderResult() {
  const r = state.result || { answered: false };
  const q = state.question;
  let cls, head;
  if (!r.answered) { cls = 'result-none'; head = 'Ikke svart.'; }
  else if (q?.type === 'pin' || q?.type === 'map') {
    cls = r.points >= 500 ? 'result-good' : r.points >= 100 ? 'result-none' : 'result-bad';
    head = r.points >= 900 ? 'Midt i blinken.' : r.points >= 500 ? 'Nærme.' : r.points >= 100 ? 'Litt unna.' : 'Bom.';
  } else if (r.correct) { cls = 'result-good'; head = 'Riktig.'; }
  else { cls = 'result-bad'; head = 'Feil.'; }

  app.className = `p-app ${cls}`;
  app.innerHTML = topBar() + `<div class="p-result">
    <h1 class="head">${head}</h1>
    <div class="pts" aria-label="Poeng for svaret">+${fmt(r.points || 0)}</div>
    ${q?.type === 'map' && r.answered && r.distance != null ? `<div class="rank">${fmtDist(r.distance)} unna.</div>` : ''}
    ${r.info ? `<p class="p-info">${esc(r.info)}</p>` : ''}
    ${state.streak >= 3 && r.correct ? `<div class="rank streak">${flameSvg}${state.streak} riktige på rad</div>` : ''}
    ${state.index < state.total - 1 ? `<div class="rank">${rankText()}</div>` : `<div class="rank">Vinnerne vises på storskjermen.</div>`}
  </div>`;
}

function renderEnd() {
  app.className = 'p-app';
  const list = state.results || [];
  app.innerHTML = topBar() + `<div class="p-main">
    <h1 class="p-end-head">Resultater.</h1>
    <ol class="p-results">
      ${list.map((r, i) => `<li class="${r.me ? 'me' : ''}"${r.me ? ' aria-current="true"' : ''}>
        <span class="pos">${i + 1}.</span>${avatarHtml(r.avatar)}<span class="name">${esc(r.nickname)}</span><span class="score">${fmt(r.score)}</span></li>`).join('')}
    </ol>
    <button type="button" class="btn" id="again">Bli med i en ny quiz</button>
  </div>`;
  $('.p-results .me')?.scrollIntoView({ block: 'center' });
  $('#again').addEventListener('click', () => { storeSet(STORE, null); me = null; location.href = './'; });
  clearInterval(pollTimer);
}
