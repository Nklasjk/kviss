import {
  sb, configured, APP_NAME, $, $$, esc, errText, shapeSvg, TF_LABELS, rpc,
  serverOffset, gameChannel, fmt, storeGet, storeSet, notConfiguredScreen,
} from './common.js';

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

const now = () => Date.now() + offset;

// ---------------------------------------------------------------- boot
if (!configured) notConfiguredScreen(app);
else if (me) startSession();
else joinView(urlPin);

// ---------------------------------------------------------------- join
function joinView(pin = '', note = '') {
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
        <p class="error" id="err" role="alert">${esc(note)}</p>
        <button type="submit" class="btn primary big">Bli med</button>
        ${pin ? `<p class="pin-note">PIN ${esc(pin)}. <a href="./" id="otherPin">Bruk en annen kode</a></p>` : ''}
      </form>
    </div>`;
  (pin ? $('#nick') : $('#pin')).focus();
  $('#join').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#join .btn');
    const p = $('#pin').value.replace(/\D/g, '');
    const n = $('#nick').value.trim();
    if (p.length !== 6) { $('#err').textContent = 'PIN-koden har 6 siffer.'; return; }
    if (!n) { $('#err').textContent = 'Skriv navnet ditt.'; return; }
    btn.disabled = true; $('#err').textContent = '';
    try {
      const r = await rpc('join_game', { p_pin: p, p_nickname: n });
      me = { pin: p, player_id: r.player_id, secret: r.secret, nickname: r.nickname };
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
    <span class="name">${esc(state?.nickname || me?.nickname || '')}</span>
    <span class="score" id="score" aria-label="Poeng">${fmt(state?.score)}</span></div>`;
}

function render() {
  if (!state) return;
  const q = state.question;
  const key = [state.status, state.index, q?.id, state.answered, timeUp, starting].join('|');
  if (key === screenKey) { const s = $('#score'); if (s) s.textContent = fmt(state.score); return; }
  if (state.index !== Number(screenKey.split('|')[1]) || state.status !== 'question') timeUp = false;
  screenKey = [state.status, state.index, q?.id, state.answered, timeUp, starting].join('|');
  cancelAnimationFrame(raf);
  app.className = 'p-app';

  switch (state.status) {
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
}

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
    if (left <= 0) { timeUp = true; screenKey = ''; render(); return; }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

function renderAnswer(q) {
  point = null;
  const head = `<div class="p-timebar"><i id="tb"></i></div><div class="p-prompt">${esc(q.prompt)}</div>`;
  if (q.type === 'pin') {
    app.innerHTML = topBar() + `<div class="p-main">${head}
      <div class="p-pin-img" id="pinImg"><img src="${esc(q.image_url)}" alt="" draggable="false"></div>
      <p class="p-pin-help" id="pinHelp">Trykk på bildet der du tror det er</p>
      <button type="button" class="btn primary big p-send" id="send" disabled>Send svar</button></div>`;
    const box = $('#pinImg');
    box.addEventListener('click', (e) => {
      const r = box.getBoundingClientRect();
      point = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
      let m = $('.target-mark', box);
      if (!m) { m = document.createElement('span'); m.className = 'target-mark'; box.appendChild(m); }
      m.style.left = `${point.x * 100}%`; m.style.top = `${point.y * 100}%`;
      $('#send').disabled = false;
      $('#pinHelp').textContent = 'Flytt ved å trykke et annet sted, eller send.';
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
  else if (q?.type === 'pin') {
    cls = r.points > 0 ? 'result-good' : 'result-bad';
    head = r.points >= 900 ? 'Midt i blinken.' : r.points >= 500 ? 'Nærme.' : r.points > 0 ? 'Litt unna.' : 'Bom.';
  } else if (r.correct) { cls = 'result-good'; head = 'Riktig.'; }
  else { cls = 'result-bad'; head = 'Feil.'; }

  app.className = `p-app ${cls}`;
  app.innerHTML = topBar() + `<div class="p-result">
    <h1 class="head">${head}</h1>
    <div class="pts" aria-label="Poeng for svaret">+${fmt(r.points || 0)}</div>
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
        <span class="pos">${i + 1}.</span><span class="name">${esc(r.nickname)}</span><span class="score">${fmt(r.score)}</span></li>`).join('')}
    </ol>
    <button type="button" class="btn" id="again">Bli med i en ny quiz</button>
  </div>`;
  $('.p-results .me')?.scrollIntoView({ block: 'center' });
  $('#again').addEventListener('click', () => { storeSet(STORE, null); me = null; location.href = './'; });
  clearInterval(pollTimer);
}
