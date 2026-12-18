import {
  sb, configured, APP_NAME, $, $$, esc, errText, shapeSvg, TYPE_LABELS, TF_LABELS,
  notConfiguredScreen, isCutout,
} from './common.js';
import { makeMap, pinIcon, SCALES, DEFAULT_VIEW } from './map.js';
import { CAT_ICONS, autoIcon, catLook, catIconSvg, styleKey } from './cat-icons.js';

const app = $('#app');
let session = null;
let quiz = null;
let questions = [];
let categories = [];        // category names, in the order they are played
const TIMES = [5, 10, 15, 20, 25, 30, 36, 45, 60, 90, 120];
const logo = `<span class="logo"><span class="dot"><i></i><i></i><i></i><i></i></span>${esc(APP_NAME)}</span>`;

// ---------------------------------------------------------------- boot
if (!configured) {
  notConfiguredScreen(app);
} else {
  const { data } = await sb.auth.getSession();
  session = data.session;
  sb.auth.onAuthStateChange((_evt, s) => {
    const changed = !!s !== !!session;
    session = s;
    if (changed) route();
  });
  window.addEventListener('hashchange', route);
  route();
}

function route() {
  if (!session) return loginView();
  const m = location.hash.match(/quiz=([0-9a-f-]+)/);
  if (m) editorView(m[1]); else listView();
}

function topBar(extra = '') {
  return `<header class="admin-top">
    <a href="#" aria-label="Til quizlisten" style="text-decoration:none">${logo}</a>
    ${extra}
    <span class="spacer"></span>
    <span class="save-state" id="saveState"></span>
    <span class="who">${esc(session?.user?.email || '')}</span>
    <button type="button" class="btn small" id="logout">Logg ut</button>
  </header>`;
}
function bindTopBar() {
  $('#logout')?.addEventListener('click', async () => { await sb.auth.signOut(); location.hash = ''; });
}

// ---------------------------------------------------------------- login
function loginView() {
  app.innerHTML = `
    <form class="card narrow" id="loginForm">
      <h1>Admin.</h1>
      <div class="field"><label for="email">E-post</label><input id="email" name="email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="pw">Passord</label><input id="pw" name="password" type="password" autocomplete="current-password" required></div>
      <p class="error" id="loginErr" role="alert"></p>
      <button type="submit" class="btn primary" style="width:100%">Logg inn</button>
    </form>`;
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || $('#loginForm button');
    btn.disabled = true; $('#loginErr').textContent = '';
    const { error } = await sb.auth.signInWithPassword({ email: $('#email').value.trim(), password: $('#pw').value });
    btn.disabled = false;
    if (error) $('#loginErr').textContent = errText(error);
  });
}

// ---------------------------------------------------------------- quiz list
async function listView() {
  app.innerHTML = topBar() + `<main class="admin-main" aria-busy="true"><div class="page-head"><h1>Dine quizer.</h1></div><div class="quiz-list">${'<div class="skeleton-row"></div>'.repeat(3)}</div></main>`;
  bindTopBar();
  const [{ data: qz, error }, { data: games }] = await Promise.all([
    sb.from('quizzes').select('id,title,created_at,questions(count)').order('created_at', { ascending: false }),
    sb.from('games').select('id,pin,status,created_at,quizzes(title)').neq('status', 'ended')
      .order('created_at', { ascending: false }).limit(5),
  ]);
  const main = $('.admin-main');
  main.removeAttribute('aria-busy');
  if (error) {
    main.innerHTML = `<div class="page-head"><h1>Dine quizer.</h1></div>
      <div class="empty"><p class="error">Kunne ikke hente quizene: ${esc(errText(error))}</p>
      <button type="button" class="btn" id="retry">Prøv igjen</button></div>`;
    $('#retry').addEventListener('click', listView);
    return;
  }

  main.innerHTML = `
    <div class="page-head">
      <h1>Dine quizer.</h1>
      <button type="button" class="btn primary" id="newQuiz">Ny quiz</button>
    </div>
    <div class="quiz-list">
      ${qz.length ? qz.map((q) => `
        <div class="quiz-row">
          <div class="grow">
            <div class="title">${esc(q.title)}</div>
            <div class="meta">${q.questions?.[0]?.count ?? 0} spørsmål</div>
          </div>
          <div class="row-actions">
            <a class="btn small" href="#quiz=${q.id}">Rediger</a>
            <button type="button" class="btn small" data-start="${q.id}">Start spill</button>
            <button type="button" class="btn small" data-copy="${q.id}">Kopier</button>
            <button type="button" class="btn small danger" data-del="${q.id}" data-title="${esc(q.title)}">Slett</button>
          </div>
        </div>`).join('') : `<div class="empty"><p>Ingen quizer ennå. Lag den første med «Ny quiz».</p></div>`}
    </div>
    ${games?.length ? `
      <div class="active-games">
        <h2>Pågående spill.</h2>
        <div class="quiz-list">
          ${games.map((g) => `
            <div class="quiz-row">
              <div class="grow"><div class="title">PIN ${esc(g.pin)}</div>
                <div class="meta">${esc(g.quizzes?.title || '')}</div><div class="meta">Status: ${statusText(g.status)}</div></div>
              <div class="row-actions">
                <a class="btn small" href="host.html?game=${g.id}">Åpne storskjerm</a>
                <button type="button" class="btn small" data-end="${g.id}">Avslutt</button>
              </div>
            </div>`).join('')}
        </div>
      </div>` : ''}`;

  $('#newQuiz').addEventListener('click', async () => {
    const { data, error: e } = await sb.from('quizzes').insert({ title: 'Ny quiz' }).select().single();
    if (e) return alert(errText(e));
    location.hash = `quiz=${data.id}`;
  });
  $$('[data-start]').forEach((b) => b.addEventListener('click', () => startGame(b.dataset.start, b)));
  $$('[data-copy]').forEach((b) => b.addEventListener('click', () => copyQuiz(b.dataset.copy, b)));
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Slette «${b.dataset.title}» og alle spørsmålene? Dette kan ikke angres.`)) return;
    const { error: e } = await sb.from('quizzes').delete().eq('id', b.dataset.del);
    if (e) alert(errText(e)); else listView();
  }));
  $$('[data-end]').forEach((b) => b.addEventListener('click', async () => {
    await sb.from('games').update({ status: 'ended' }).eq('id', b.dataset.end);
    listView();
  }));
}

function statusText(s) {
  return { lobby: 'venter på spillere', question: 'spørsmål pågår', reveal: 'viser svar', leaderboard: 'viser poengtavle', ended: 'ferdig' }[s] || s;
}

// ---------------------------------------------------------------- start a game
async function startGame(quizId, btn) {
  if (btn) btn.disabled = true;
  try {
    const { data: qs, error } = await sb.from('questions').select('*').eq('quiz_id', quizId)
      .order('position').order('created_at');
    if (error) throw error;
    if (!qs.length) throw new Error('Quizen har ingen spørsmål ennå.');
    const problems = qs.map((q, i) => ({ i, issues: validate(q) })).filter((p) => p.issues.length);
    if (problems.length) {
      throw new Error('Rett opp dette først:\n' + problems.map((p) => `• Spørsmål ${p.i + 1}: ${p.issues.join(', ')}`).join('\n'));
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const pin = String(Math.floor(100000 + Math.random() * 900000));
      const { data, error: e } = await sb.from('games').insert({ quiz_id: quizId, pin }).select().single();
      if (!e) { location.href = `host.html?game=${data.id}`; return; }
      if (!String(e.message).includes('duplicate')) throw e;
    }
    throw new Error('Klarte ikke å lage en PIN. Prøv igjen.');
  } catch (e) {
    alert(errText(e));
    if (btn) btn.disabled = false;
  }
}

// ---------------------------------------------------------------- validation
function filled(opts) { return (opts || []).map((o) => String(o || '').trim()); }
function validate(q) {
  const out = [];
  const opts = filled(q.options);
  if (!String(q.prompt || '').trim()) out.push('skriv et spørsmål');
  if (q.type === 'music' && !q.audio_url) out.push('last opp et lydklipp');
  if (q.type === 'mc' || q.type === 'reveal' || q.type === 'music') {
    if (opts.filter(Boolean).length < 2) out.push(q.type === 'reveal' ? 'fyll inn minst to navn' : 'fyll inn minst to svar');
    if (q.correct == null || !opts[q.correct]) out.push('velg riktig svar');
  }
  if (q.type === 'tf' && q.correct == null) out.push('velg sant eller usant');
  if ((q.type === 'reveal' || q.type === 'pin') && !q.image_url) out.push('last opp et bilde');
  if (q.type === 'pin' && q.image_url && (q.target_x == null || q.target_y == null)) out.push('klikk på bildet for å sette riktig sted');
  if (q.type === 'map' && (q.target_lat == null || q.target_lng == null)) out.push('sett riktig sted i kartet');
  return out;
}

// ---------------------------------------------------------------- editor
async function editorView(id) {
  app.innerHTML = topBar(`<a class="btn small" href="#">Alle quizer</a>`) +
    `<main class="admin-main" aria-busy="true"><div class="spinner" role="status" aria-label="Laster"></div></main>`;
  bindTopBar();
  const [{ data: qz, error }, { data: qs, error: e2 }] = await Promise.all([
    sb.from('quizzes').select('*').eq('id', id).single(),
    sb.from('questions').select('*').eq('quiz_id', id).order('position').order('created_at'),
  ]);
  if (error || e2) { $('.admin-main').innerHTML = `<p class="error">${esc(errText(error || e2))}</p>`; return; }
  quiz = qz; questions = qs;

  $('.admin-main').classList.add('wide');
  $('.admin-main').innerHTML = `
   <div class="editor-grid">
    <div class="editor-col">
    <input class="title-input" id="quizTitle" name="title" value="${esc(quiz.title)}" aria-label="Navn på quizen">
    <div class="editor-actions">
      <button type="button" class="btn primary" id="startBtn">Start spill</button>
      <button type="button" class="btn" id="importBtn">Hent spørsmål fra en annen quiz</button>
      <span class="muted" id="qCount"></span>
    </div>
    <section class="intro-settings" id="introSettings"></section>
    <details class="intro-settings fold" id="catSettings"></details>
    <div id="qlist"></div>
    </div>
    <aside class="overview" id="overview" aria-label="Oversikt over spørsmålene"></aside>
   </div>`;

  $('#quizTitle').addEventListener('input', (e) => {
    quiz.title = e.target.value;
    queueSave('title', () => sb.from('quizzes').update({ title: quiz.title.trim() || 'Uten navn' }).eq('id', quiz.id));
  });
  renderIntroSettings();
  $('#startBtn').addEventListener('click', async (e) => { await flushSaves(); startGame(quiz.id, e.currentTarget); });
  $('#importBtn').addEventListener('click', openImport);

  // Category list. Quizzes made before the list existed get one built from their questions.
  categories = Array.isArray(quiz.categories) ? [...quiz.categories] : [];
  let added = false;
  for (const q of questions) {
    const c = catOf(q);
    if (c && !categories.some((x) => x.toLowerCase() === c.toLowerCase())) { categories.push(c); added = true; }
  }
  if (added) await saveCategories();
  regroup();
  await renumber();
  renderCategories();
  renderList();
}

// ---------------- categories
const catOf = (q) => String(q.category || '').trim();
const groupOf = (q) => {
  const k = categories.findIndex((c) => c.toLowerCase() === catOf(q).toLowerCase());
  return k === -1 ? categories.length : k;
};
// Questions are kept in play order: by category, in list order, and within a category as arranged.
function regroup() {
  questions = questions.map((q, k) => ({ q, k }))
    .sort((a, b) => groupOf(a.q) - groupOf(b.q) || a.k - b.k)
    .map((x) => x.q);
}
function saveCategories() {
  return sb.from('quizzes').update({ categories, category_style: quiz.category_style || {} }).eq('id', quiz.id).then(({ error }) => {
    if (error) setSave('err', 'Kunne ikke lagre kategoriene: ' + errText(error));
  });
}
async function categoriesChanged() {
  await saveCategories();
  renderOverview();
  regroup();
  await renumber();
  renderCategories();
  const y = window.scrollY; renderList(); window.scrollTo(0, y);
}

function renderCategories() {
  const box = $('#catSettings');
  box.innerHTML = `
    <summary>
      <span class="fold-title"><h2>Kategorier.</h2>
        <span class="muted fold-sum">${categories.length ? `${categories.length} ${categories.length === 1 ? 'kategori' : 'kategorier'}: ${esc(categories.join(', '))}` : 'Ingen ennå. Åpne for å lage kategorier.'}</span></span>
      <svg class="chev" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 6l5 5 5-5"/></svg>
    </summary>
    <p class="opt-hint">Rekkefølgen her er rekkefølgen i quizen. Velg kategori på hvert spørsmål. Spørsmål uten kategori kommer til slutt.</p>
    ${categories.length ? `<ol class="cat-list">
      ${categories.map((c, k) => `
        <li>
         <div class="cat-main">
          <span class="cat-num">${k + 1}</span>
          <input type="text" data-catname="${k}" name="category-${k}" value="${esc(c)}" maxlength="40" aria-label="Navn på kategori ${k + 1}">
          <span class="muted cat-count">${questions.filter((q) => groupOf(q) === k).length} spørsmål</span>
          <button type="button" class="btn small icon" data-catmove="${k}" data-dir="-1" aria-label="Flytt opp" title="Flytt opp" ${k === 0 ? 'disabled' : ''}><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 10l5-5 5 5"/></svg></button>
          <button type="button" class="btn small icon" data-catmove="${k}" data-dir="1" aria-label="Flytt ned" title="Flytt ned" ${k === categories.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 6l5 5 5-5"/></svg></button>
          <button type="button" class="btn small icon danger" data-catdel="${k}" aria-label="Slett kategorien" title="Slett"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
         </div>
         ${(() => { const look = catLook(quiz, c); return `
         <div class="cat-look">
          <span class="cat-prev">${look.image ? `<img src="${esc(look.image)}" alt="">` : catIconSvg(look.icon)}</span>
          <select data-caticon="${k}" name="category-icon-${k}" aria-label="Ikon for ${esc(c)}">
            <option value="">Automatisk: ${CAT_ICONS[autoIcon(c)].name}</option>
            ${Object.entries(CAT_ICONS).map(([key, v]) => `<option value="${key}" ${look.chosen && key === look.icon ? 'selected' : ''}>${v.name}</option>`).join('')}
          </select>
          <label class="btn small upload-btn">${look.image ? 'Bytt bilde' : 'Eget bilde'}
            <input type="file" accept="image/*" name="category-image-${k}" data-catimg="${k}"></label>
          ${look.image ? `<button type="button" class="btn small" data-catnoimg="${k}">Fjern bilde</button>` : ''}
          <span class="muted" data-catup="${k}" role="status"></span>
         </div>`; })()}
        </li>`).join('')}
    </ol>` : ''}
    <div class="search-row">
      <input type="text" id="newCat" name="new_category" maxlength="40" placeholder="Ny kategori, f.eks. Historie" aria-label="Ny kategori">
      <button type="button" class="btn small" id="addCat">Legg til kategori</button>
    </div>
    <p class="error" id="catErr" role="alert"></p>`;

  const taken = (name, except = -1) => categories.some((c, k) => k !== except && c.toLowerCase() === name.toLowerCase());
  const add = async () => {
    const name = $('#newCat').value.trim();
    if (!name) return;
    if (taken(name)) { $('#catErr').textContent = `«${name}» finnes allerede.`; return; }
    categories.push(name);
    await categoriesChanged();
    $('#newCat').focus();
  };
  $('#addCat').addEventListener('click', add);
  $('#newCat').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

  $$('[data-catname]', box).forEach((inp) => inp.addEventListener('change', async () => {
    const k = Number(inp.dataset.catname), old = categories[k], name = inp.value.trim();
    if (!name || taken(name, k)) {
      $('#catErr').textContent = !name ? 'En kategori må ha et navn.' : `«${name}» finnes allerede.`;
      inp.value = old; return;
    }
    if (name === old) return;
    const affected = questions.filter((q) => catOf(q).toLowerCase() === old.toLowerCase());
    const style = { ...(quiz.category_style || {}) };
    if (style[styleKey(old)] && styleKey(old) !== styleKey(name)) { style[styleKey(name)] = style[styleKey(old)]; delete style[styleKey(old)]; quiz.category_style = style; }
    affected.forEach((q) => { q.category = name; });
    categories[k] = name;
    await Promise.all(affected.map(saveQuestion));
    await categoriesChanged();
  }));
  const setStyle = async (k, patch) => {
    const key = styleKey(categories[k]);
    const next = { ...(quiz.category_style || {}) };
    next[key] = { ...(next[key] || {}), ...patch };
    Object.keys(next[key]).forEach((p) => { if (next[key][p] == null || next[key][p] === '') delete next[key][p]; });
    if (!Object.keys(next[key]).length) delete next[key];
    quiz.category_style = next;
    await categoriesChanged();
  };
  $$('[data-caticon]', box).forEach((sel) => sel.addEventListener('change', () => setStyle(Number(sel.dataset.caticon), { icon: sel.value || null })));
  $$('[data-catimg]', box).forEach((inp) => inp.addEventListener('change', async () => {
    const file = inp.files?.[0];
    if (!file) return;
    const k = Number(inp.dataset.catimg), st = $(`[data-catup="${k}"]`, box);
    st.textContent = 'Laster opp …';
    try {
      const { blob, ext, type } = await shrinkImage(file, 1800);
      const path = `${quiz.id}/category-${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from('quiz-images').upload(path, blob, { contentType: type });
      if (error) throw error;
      await setStyle(k, { image: sb.storage.from('quiz-images').getPublicUrl(path).data.publicUrl });
    } catch (err) { st.textContent = 'Opplasting feilet: ' + errText(err); }
  }));
  $$('[data-catnoimg]', box).forEach((b) => b.addEventListener('click', () => setStyle(Number(b.dataset.catnoimg), { image: null })));
  $$('[data-catmove]', box).forEach((b) => b.addEventListener('click', async () => {
    const k = Number(b.dataset.catmove), j = k + Number(b.dataset.dir);
    if (j < 0 || j >= categories.length) return;
    await flushSaves();
    [categories[k], categories[j]] = [categories[j], categories[k]];
    await categoriesChanged();
  }));
  $$('[data-catdel]', box).forEach((b) => b.addEventListener('click', async () => {
    const k = Number(b.dataset.catdel), name = categories[k];
    const affected = questions.filter((q) => groupOf(q) === k);
    if (!confirm(affected.length
      ? `Slette kategorien «${name}»? De ${affected.length} spørsmålene i den blir liggende uten kategori.`
      : `Slette kategorien «${name}»?`)) return;
    affected.forEach((q) => { q.category = ''; });
    await Promise.all(affected.map(saveQuestion));
    categories.splice(k, 1);
    if (quiz.category_style?.[styleKey(name)]) { const st = { ...quiz.category_style }; delete st[styleKey(name)]; quiz.category_style = st; }
    await categoriesChanged();
  }));
}

function renderIntroSettings() {
  const box = $('#introSettings');
  box.innerHTML = `
    <h2>Startskjerm.</h2>
    <p class="opt-hint">Vises på storskjermen når dere trykker «Start quiz», før første kategori eller spørsmål.</p>
    <div class="field" style="margin-top:var(--space-md)">
      <label for="introText">Velkomsttekst (valgfritt)</label>
      <input type="text" id="introText" name="intro_text" maxlength="140" value="${esc(quiz.intro_text || '')}" placeholder="F.eks. Velkommen til årets julequiz!">
    </div>
    ${quiz.intro_image ? `<div class="img-preview ${isCutout(quiz.intro_image) ? 'cutout' : ''}"><img src="${esc(quiz.intro_image)}" alt=""></div>` : ''}
    <div class="img-actions">
      <label class="btn small upload-btn">${quiz.intro_image ? 'Bytt bakgrunnsbilde' : 'Legg til bakgrunnsbilde (valgfritt)'}
        <input type="file" name="intro_image" accept="image/*" id="introFile"></label>
      ${quiz.intro_image ? `<button type="button" class="btn small" id="introNoImg">Fjern bilde</button>` : ''}
      <span class="muted" id="introUp" role="status"></span>
    </div>
    <h3 class="sub-h">Bakgrunnsmusikk.</h3>
    <p class="opt-hint">Spilles på storskjermen og alle skjermvisninger mens folk svarer, og går litt raskere de siste sekundene. Stille på fasit, poengtavle og under musikkspørsmål.</p>
    <div class="field">
      <label for="bgPick">Musikk</label>
      <select id="bgPick" name="bg_music_pick">
        <option value="" ${!quiz.bg_music ? 'selected' : ''}>Ingen musikk</option>
        ${STD_MUSIC.map((m) => `<option value="${m.file}" ${quiz.bg_music === m.file ? 'selected' : ''}>${m.name}: ${m.note}</option>`).join('')}
        ${quiz.bg_music && !STD_MUSIC.some((m) => m.file === quiz.bg_music) ? '<option value="own" selected>Egen sang (lastet opp)</option>' : ''}
      </select>
    </div>
    ${quiz.bg_music ? `<audio controls preload="metadata" src="${esc(quiz.bg_music)}" id="bgPreview"></audio>
    <div class="field range-field">
      <label for="bgVol">Volum: <span id="bgVolNum">${quiz.bg_music_volume ?? 40}</span> %</label>
      <input type="range" id="bgVol" name="bg_music_volume" min="5" max="100" step="5" value="${quiz.bg_music_volume ?? 40}">
    </div>` : ''}
    <div class="img-actions">
      <label class="btn small upload-btn">Last opp egen sang
        <input type="file" name="bg_music" accept="audio/*" id="bgFile"></label>
      <span class="muted" id="bgUp" role="status"></span>
    </div>`;
  $('#bgPick').addEventListener('change', async (e) => {
    if (e.target.value === 'own') return;
    const v = e.target.value || null;
    const { error } = await sb.from('quizzes').update({ bg_music: v }).eq('id', quiz.id);
    if (error) return alert(errText(error));
    quiz.bg_music = v;
    renderIntroSettings();
  });
  $('#bgFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = $('#bgUp');
    if (file.size > 25 * 1024 * 1024) { st.textContent = 'Filen er for stor. Bruk en fil under 25 MB.'; return; }
    st.textContent = 'Laster opp …';
    try {
      const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
      const path = `${quiz.id}/bgmusic-${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from('quiz-images').upload(path, file, { contentType: file.type || 'audio/mpeg' });
      if (error) throw error;
      const url = sb.storage.from('quiz-images').getPublicUrl(path).data.publicUrl;
      const { error: e2 } = await sb.from('quizzes').update({ bg_music: url }).eq('id', quiz.id);
      if (e2) throw e2;
      quiz.bg_music = url;
      renderIntroSettings();
    } catch (err) { st.textContent = 'Opplasting feilet: ' + errText(err); }
  });
  $('#bgVol')?.addEventListener('input', (e) => {
    quiz.bg_music_volume = Number(e.target.value);
    $('#bgVolNum').textContent = quiz.bg_music_volume;
    const pv = $('#bgPreview'); if (pv) pv.volume = quiz.bg_music_volume / 100;
    queueSave('bgvol', () => sb.from('quizzes').update({ bg_music_volume: quiz.bg_music_volume }).eq('id', quiz.id));
  });
  { const pv = $('#bgPreview'); if (pv) pv.volume = (quiz.bg_music_volume ?? 40) / 100; }

  $('#introText').addEventListener('input', (e) => {
    quiz.intro_text = e.target.value;
    queueSave('intro', () => sb.from('quizzes').update({ intro_text: quiz.intro_text.trim() }).eq('id', quiz.id));
  });
  $('#introFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $('#introUp').textContent = 'Laster opp …';
    try {
      const { blob, ext, type } = await shrinkImage(file, 2200);
      const path = `${quiz.id}/intro-${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from('quiz-images').upload(path, blob, { contentType: type });
      if (error) throw error;
      const url = sb.storage.from('quiz-images').getPublicUrl(path).data.publicUrl;
      const { error: e2 } = await sb.from('quizzes').update({ intro_image: url }).eq('id', quiz.id);
      if (e2) throw e2;
      quiz.intro_image = url;
      renderIntroSettings();
    } catch (err) {
      $('#introUp').textContent = 'Opplasting feilet: ' + errText(err);
    }
  });
  $('#introNoImg')?.addEventListener('click', async () => {
    const { error } = await sb.from('quizzes').update({ intro_image: null }).eq('id', quiz.id);
    if (error) return alert(errText(error));
    quiz.intro_image = null;
    renderIntroSettings();
  });
}

function addBar(category, label) {
  const bar = document.createElement('div');
  bar.className = 'add-bar';
  bar.innerHTML = `<strong>${esc(label)}</strong>
    ${Object.entries(TYPE_LABELS).map(([t, l]) => `<button type="button" class="btn small" data-add="${t}">${l}</button>`).join('')}`;
  $$('[data-add]', bar).forEach((b) => b.addEventListener('click', () => addQuestion(b.dataset.add, category)));
  return bar;
}

function renderList() {
  const list = $('#qlist');
  list.innerHTML = '';
  if (!categories.length) {
    questions.forEach((q, i) => list.appendChild(renderCard(q, i)));
    if (!questions.length) list.innerHTML = `<div class="empty"><p>Ingen spørsmål ennå. Velg en type under.</p></div>`;
    list.appendChild(addBar('', 'Legg til:'));
  } else {
    const groups = [...categories.map((c, k) => ({ name: c, k })), { name: null, k: categories.length }];
    for (const g of groups) {
      const items = questions.filter((q) => groupOf(q) === g.k);
      if (g.name === null && !items.length) continue;
      const head = document.createElement('div');
      head.className = 'cat-divider';
      head.id = `group-${g.k}`;
      head.innerHTML = g.name === null
        ? `<h2>Uten kategori</h2><span class="muted">Kommer til slutt i quizen.</span>`
        : (() => { const look = catLook(quiz, g.name); return `<div class="cat-head"><span class="cat-prev">${look.image ? `<img src="${esc(look.image)}" alt="">` : catIconSvg(look.icon)}</span><div><h2>${esc(g.name)}</h2><span class="muted">Kategori ${g.k + 1}, ${items.length} spørsmål.</span></div></div>`; })();
      list.appendChild(head);
      items.forEach((q) => list.appendChild(renderCard(q, questions.indexOf(q))));
      if (g.name !== null) list.appendChild(addBar(g.name, `Legg til i ${g.name}:`));
    }
    if (!questions.length) list.insertAdjacentHTML('afterbegin', `<div class="empty"><p>Ingen spørsmål ennå. Legg til under kategoriene.</p></div>`);
  }
  $('#qCount').textContent = `${questions.length} spørsmål`;
  renderOverview();
}

// ---------------- floating overview: questions per category, and how many are unfinished
function renderOverview() {
  const box = $('#overview');
  if (!box) return;
  const groups = categories.length
    ? [...categories.map((c, k) => ({ name: c, k })), { name: null, k: categories.length }]
    : [{ name: null, k: 0 }];
  const rows = groups.map((g) => {
    const items = questions.filter((q) => groupOf(q) === g.k);
    return { ...g, count: items.length, missing: items.filter((q) => validate(q).length).length };
  }).filter((r) => r.name !== null || !categories.length || r.count);
  const missing = questions.filter((q) => validate(q).length).length;
  box.innerHTML = `
    <h2>Oversikt.</h2>
    <ol class="ov-list">
      ${rows.map((r) => `
        <li>
          <button type="button" class="ov-row" data-jump="${r.k}" ${categories.length ? '' : 'disabled'}>
            <span class="ov-name">${r.name === null ? (categories.length ? 'Uten kategori' : 'Alle spørsmål') : esc(r.name)}</span>
            <span class="ov-count">${r.count}</span>
          </button>
          ${r.missing ? `<span class="ov-missing">${r.missing} mangler noe</span>` : ''}
        </li>`).join('')}
    </ol>
    <div class="ov-total"><span>Totalt</span><span class="ov-count">${questions.length}</span></div>
    <p class="ov-state ${missing ? 'bad' : ''}">${!questions.length ? 'Ingen spørsmål ennå.' : missing ? `${missing} spørsmål er ikke ferdige.` : 'Alt er klart til å spilles.'}</p>`;
  $$('[data-jump]', box).forEach((b) => b.addEventListener('click', () => {
    $(`#group-${b.dataset.jump}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}

function renderCard(q, i) {
  const card = document.createElement('section');
  card.className = 'q-card';
  card.dataset.type = q.type;
  card.dataset.id = q.id;
  const grp = questions.filter((x) => groupOf(x) === groupOf(q));
  const times = TIMES.includes(q.time_limit) ? TIMES : [...TIMES, q.time_limit].sort((a, b) => a - b);
  const opts = q.type === 'tf' ? TF_LABELS : [0, 1, 2, 3].map((k) => (q.options || [])[k] || '');

  const optHtml = (q.type === 'pin' || q.type === 'map') ? '' : `
    <div class="opt-grid">
      ${opts.map((o, k) => `
        <label class="opt c${q.type === 'tf' ? k + 1 : k}">
          <input type="radio" name="correct-${q.id}" value="${k}" ${q.correct === k ? 'checked' : ''} aria-label="Riktig svar ${k + 1}">
          ${shapeSvg(q.type === 'tf' ? k + 1 : k)}
          ${q.type === 'tf'
            ? `<span class="tf-label">${o}</span>`
            : `<input type="text" data-opt="${k}" name="option-${k}" aria-label="${q.type === 'reveal' ? 'Navn' : 'Svar'} ${k + 1}" value="${esc(o)}" maxlength="80" placeholder="${q.type === 'reveal' ? 'Navn' : q.type === 'music' ? 'Sang eller artist' : 'Svar'} ${k + 1}${k > 1 ? ' (valgfritt)' : ''}">`}
        </label>`).join('')}
    </div>
    <p class="opt-hint">Kryss av for riktig svar.${q.type === 'reveal' ? ' Bildet dekkes av 6×6 ruter som forsvinner én og én. Jo tidligere riktig svar, jo flere poeng.' : ''}${q.type === 'music' ? ' Storskjermen spiller klippet mens spørsmålet pågår.' : ''}</p>`;

  const pinHint = q.type === 'pin'
    ? `<p class="opt-hint">Last opp et bilde, og klikk der det riktige stedet er. Spillerne trykker på bildet på mobilen. Jo nærmere, jo flere poeng.</p>` : '';

  const mapHtml = q.type !== 'map' ? '' : `
    <div class="map-tools">
      <div class="field">
        <label for="s-${q.id}">Finn stedet</label>
        <div class="search-row">
          <input type="search" id="s-${q.id}" data-place name="place" placeholder="F.eks. Nidarosdomen, Trondheim" autocomplete="off">
          <button type="button" class="btn small" data-search>Søk</button>
        </div>
        <ul class="place-hits" data-hits></ul>
      </div>
      <div class="map-box" data-map></div>
      <p class="opt-hint">Klikk i kartet for å sette riktig sted. Spillerne ser kartet uten stedsnavn.</p>
      <div class="img-actions">
        <button type="button" class="btn small" data-startview>Bruk dette utsnittet som start</button>
        <button type="button" class="btn small" data-showstart>Vis startutsnittet</button>
        <span class="muted" data-viewinfo role="status"></span>
      </div>
      <div class="field" style="margin-top:var(--space-md)">
        <label for="sc-${q.id}">Poengskala</label>
        <select id="sc-${q.id}" data-scale name="scale">
          ${Object.entries(SCALES).map(([k, v]) => `<option value="${k}" ${q.map_scale === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
    </div>`;

  const audioHtml = q.type !== 'music' ? '' : `
    <div class="audio-zone">
      <label>Lydklipp</label>
      ${q.audio_url ? `<audio controls preload="metadata" src="${esc(q.audio_url)}" data-audio></audio>` : ''}
      <div class="img-actions">
        <label class="btn small upload-btn">${q.audio_url ? 'Bytt lydklipp' : 'Last opp lydklipp'}
          <input type="file" name="audio" accept="audio/*" data-audiofile></label>
        ${q.audio_url ? `
          <label class="inline-field" for="as-${q.id}">Start ved
            <input type="number" id="as-${q.id}" data-astart name="audio_start" min="0" step="1" value="${Number(q.audio_start || 0)}"> sek</label>
          <button type="button" class="btn small" data-aplay>Prøv fra start</button>` : ''}
        <span class="muted" data-aup role="status"></span>
      </div>
      <p class="opt-hint">mp3, m4a eller wav, maks 15 MB. Spillerne hører bare det storskjermen spiller.</p>
    </div>`;

  card.innerHTML = `
    <div class="q-head">
      <span class="q-num">${i + 1}</span>
      <span class="badge">${TYPE_LABELS[q.type]}</span>
      <span class="spacer"></span>
      <select data-time name="time" aria-label="Tid">${times.map((t) => `<option value="${t}" ${t === q.time_limit ? 'selected' : ''}>${t} sek</option>`).join('')}</select>
      <button type="button" class="btn small icon" data-move="-1" aria-label="Flytt opp" title="Flytt opp" ${grp.indexOf(q) <= 0 ? 'disabled' : ''}><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 10l5-5 5 5"/></svg></button>
      <button type="button" class="btn small icon" data-move="1" aria-label="Flytt ned" title="Flytt ned" ${grp.indexOf(q) === grp.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 6l5 5 5-5"/></svg></button>
      <button type="button" class="btn small icon" data-dup aria-label="Lag en kopi av spørsmålet" title="Kopier"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="5.5" y="5.5" width="8" height="8"/><path d="M10.5 3V2.5h-8v8H3"/></svg></button>
      <button type="button" class="btn small icon danger" data-remove aria-label="Slett spørsmålet" title="Slett"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
    </div>
    <div class="q-fields">
      <div class="field"><label for="p-${q.id}">Spørsmål</label><input type="text" id="p-${q.id}" data-prompt name="prompt" value="${esc(q.prompt)}" maxlength="200" placeholder="Skriv spørsmålet …"></div>
      <div class="field"><label for="c-${q.id}">Kategori</label>
        <select id="c-${q.id}" data-category name="category" ${categories.length ? '' : 'disabled'}>
          <option value="">${categories.length ? 'Ingen kategori' : 'Lag kategorier øverst'}</option>
          ${categories.map((c, k) => `<option value="${esc(c)}" ${groupOf(q) === k ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select></div>
    </div>
    ${optHtml}${pinHint}${mapHtml}${audioHtml}
    <div class="img-zone" ${q.type === 'map' ? 'hidden' : ''}>
      ${q.image_url ? `
        <div class="img-preview ${q.type === 'pin' ? 'pick' : ''} ${isCutout(q.image_url) ? 'cutout' : ''}">
          <img src="${esc(q.image_url)}" alt="">
          ${q.type === 'pin' && q.target_x != null ? `<span class="target-mark" style="left:${q.target_x * 100}%;top:${q.target_y * 100}%"></span>` : ''}
        </div>` : ''}
      <div class="img-actions">
        <label class="btn small upload-btn">${q.image_url ? 'Bytt bilde' : (q.type === 'reveal' || q.type === 'pin' ? 'Last opp bilde' : q.type === 'music' ? 'Bilde av artisten (vises ved fasit, valgfritt)' : 'Legg til bilde (valgfritt)')}
          <input type="file" name="image" accept="image/*" data-file></label>
        ${q.image_url ? `<button type="button" class="btn small" data-noimg>Fjern bilde</button>` : ''}
        <span class="muted" data-upstate role="status"></span>
      </div>
    </div>
    <details class="info-fold" ${q.info_text || q.info_image ? 'open' : ''}>
      <summary><span>Mer info ved fasit (valgfritt)</span><svg class="chev" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 6l5 5 5-5"/></svg></summary>
      <p class="opt-hint">Vises på storskjermen sammen med riktig svar, der bildet er eller kunne vært. Teksten vises også på mobilene.</p>
      <div class="field">
        <label for="i-${q.id}">Tekst</label>
        <textarea id="i-${q.id}" data-info name="info_text" rows="2" maxlength="280" placeholder="F.eks. Treet har vært en gave fra Oslo hvert år siden 1947.">${esc(q.info_text || '')}</textarea>
      </div>
      ${q.info_image ? `<div class="img-preview ${isCutout(q.info_image) ? 'cutout' : ''}"><img src="${esc(q.info_image)}" alt=""></div>` : ''}
      <div class="img-actions">
        <label class="btn small upload-btn">${q.info_image ? 'Bytt bilde' : 'Legg til bilde'}
          <input type="file" name="info_image" accept="image/*" data-infofile></label>
        ${q.info_image ? `<button type="button" class="btn small" data-noinfoimg>Fjern bilde</button>` : ''}
        <span class="muted" data-infoup role="status"></span>
      </div>
    </details>
    <div class="warn" data-warn role="status"></div>`;

  const refreshWarn = () => {
    const issues = validate(q);
    $('[data-warn]', card).textContent = issues.length ? 'Mangler: ' + issues.join(', ') : '';
  };
  refreshWarn();
  const changed = () => { refreshWarn(); renderOverview(); queueSave(q.id, () => saveQuestion(q)); };

  $('[data-prompt]', card).addEventListener('input', (e) => { q.prompt = e.target.value; changed(); });
  $('[data-category]', card).addEventListener('change', async (e) => {
    q.category = e.target.value;
    await saveQuestion(q);
    regroup();
    await renumber();
    renderCategories();
    renderList();
    $(`.q-card[data-id="${q.id}"]`)?.scrollIntoView({ block: 'center' });
  });
  $('[data-time]', card).addEventListener('change', (e) => { q.time_limit = Number(e.target.value); changed(); });
  $$('[data-opt]', card).forEach((inp) => inp.addEventListener('input', () => {
    const o = [0, 1, 2, 3].map((k) => (q.options || [])[k] || '');
    o[Number(inp.dataset.opt)] = inp.value;
    q.options = o; changed();
  }));
  $$(`input[name="correct-${q.id}"]`, card).forEach((r) => r.addEventListener('change', () => { q.correct = Number(r.value); changed(); }));

  $$('[data-move]', card).forEach((b) => b.addEventListener('click', () => moveQuestion(q, Number(b.dataset.move))));
  $('[data-dup]', card).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    await flushSaves();
    const { data, error } = await sb.from('questions').insert({ ...copyOf(q), quiz_id: quiz.id, position: q.position + 1 }).select().single();
    if (error) { btn.disabled = false; return alert('Kunne ikke kopiere: ' + errText(error)); }
    questions.splice(questions.indexOf(q) + 1, 0, data);
    await renumber();
    renderCategories();
    renderList();
    const nc = $(`.q-card[data-id="${data.id}"]`);
    nc?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    nc?.classList.add('just-added');
  });
  $('[data-remove]', card).addEventListener('click', async () => {
    if (!confirm(`Slette spørsmål ${i + 1}?`)) return;
    const { error } = await sb.from('questions').delete().eq('id', q.id);
    if (error) return alert(errText(error));
    questions.splice(questions.indexOf(q), 1);
    await renumber();
    renderCategories();
    renderList();
  });

  $('[data-file]', card)?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = $('[data-upstate]', card);
    st.textContent = 'Laster opp …';
    try {
      const { blob, aspect, ext, type } = await shrinkImage(file);
      const path = `${quiz.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from('quiz-images').upload(path, blob, { contentType: type });
      if (error) throw error;
      q.image_url = sb.storage.from('quiz-images').getPublicUrl(path).data.publicUrl;
      q.image_aspect = aspect;
      q.target_x = null; q.target_y = null;
      await saveQuestion(q);
      card.replaceWith(renderCard(q, i));
    } catch (err) {
      st.textContent = 'Opplasting feilet: ' + errText(err);
    }
  });
  $('[data-noimg]', card)?.addEventListener('click', async () => {
    q.image_url = null; q.image_aspect = null; q.target_x = null; q.target_y = null;
    await saveQuestion(q);
    card.replaceWith(renderCard(q, i));
  });

  if (q.type === 'pin' && q.image_url) {
    const prev = $('.img-preview', card);
    prev.addEventListener('click', (e) => {
      const r = prev.getBoundingClientRect();
      q.target_x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      q.target_y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      let mark = $('.target-mark', prev);
      if (!mark) { mark = document.createElement('span'); mark.className = 'target-mark'; prev.appendChild(mark); }
      mark.style.left = `${q.target_x * 100}%`;
      mark.style.top = `${q.target_y * 100}%`;
      changed();
    });
  }
  $('[data-info]', card).addEventListener('input', (e) => { q.info_text = e.target.value; changed(); });
  $('[data-infofile]', card).addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = $('[data-infoup]', card);
    st.textContent = 'Laster opp …';
    try {
      const { blob, ext, type } = await shrinkImage(file);
      const path = `${quiz.id}/info-${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from('quiz-images').upload(path, blob, { contentType: type });
      if (error) throw error;
      q.info_image = sb.storage.from('quiz-images').getPublicUrl(path).data.publicUrl;
      await saveQuestion(q);
      card.replaceWith(renderCard(q, i));
    } catch (err) {
      st.textContent = 'Opplasting feilet: ' + errText(err);
    }
  });
  $('[data-noinfoimg]', card)?.addEventListener('click', async () => {
    q.info_image = null;
    await saveQuestion(q);
    card.replaceWith(renderCard(q, i));
  });
  if (q.type === 'map') setupMapEditor(card, q, changed);
  if (q.type === 'music') setupAudio(card, q, i, changed);
  return card;
}

// ---------------- music question: upload a clip and pick where it starts
function setupAudio(card, q, i, changed) {
  $('[data-audiofile]', card).addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const st = $('[data-aup]', card);
    if (file.size > 15 * 1024 * 1024) { st.textContent = 'Filen er for stor. Klipp den ned til under 15 MB.'; return; }
    st.textContent = 'Laster opp …';
    try {
      const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
      const path = `${quiz.id}/audio-${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from('quiz-images').upload(path, file, { contentType: file.type || 'audio/mpeg' });
      if (error) throw error;
      q.audio_url = sb.storage.from('quiz-images').getPublicUrl(path).data.publicUrl;
      q.audio_start = 0;
      await saveQuestion(q);
      card.replaceWith(renderCard(q, i));
    } catch (err) {
      st.textContent = 'Opplasting feilet: ' + errText(err);
    }
  });
  const player = $('[data-audio]', card);
  $('[data-astart]', card)?.addEventListener('input', (e) => {
    q.audio_start = Math.max(0, Number(e.target.value) || 0);
    changed();
  });
  $('[data-aplay]', card)?.addEventListener('click', () => {
    player.currentTime = Number(q.audio_start || 0);
    player.play();
  });
}

// ---------------- map question: search a place, click the right spot, pick the players' start view
async function setupMapEditor(card, q, changed) {
  const start = { lat: q.map_lat ?? DEFAULT_VIEW.lat, lng: q.map_lng ?? DEFAULT_VIEW.lng, zoom: q.map_zoom ?? DEFAULT_VIEW.zoom };
  let map;
  try { map = await makeMap($('[data-map]', card), { labels: true, interactive: true, view: start }); }
  catch (err) { $('[data-map]', card).innerHTML = `<p class="error" style="padding:var(--space-md)">${esc(errText(err))}</p>`; return; }
  let marker = q.target_lat != null ? window.L.marker([q.target_lat, q.target_lng], { icon: pinIcon() }).addTo(map) : null;
  if (marker) map.setView([q.target_lat, q.target_lng], Math.max(start.zoom, 6));
  const info = $('[data-viewinfo]', card);
  info.textContent = `Startutsnitt: zoomnivå ${start.zoom}`;

  const place = (lat, lng) => {
    q.target_lat = lat; q.target_lng = lng;
    if (marker) marker.setLatLng([lat, lng]);
    else marker = window.L.marker([lat, lng], { icon: pinIcon() }).addTo(map);
    changed();
  };
  map.on('click', (e) => { const p = e.latlng.wrap(); place(p.lat, p.lng); });

  $('[data-startview]', card).addEventListener('click', () => {
    const c = map.getCenter().wrap();
    q.map_lat = c.lat; q.map_lng = c.lng; q.map_zoom = Math.round(map.getZoom());
    info.textContent = `Startutsnitt lagret: zoomnivå ${q.map_zoom}`;
    changed();
  });
  $('[data-showstart]', card).addEventListener('click', () => {
    map.setView([q.map_lat ?? DEFAULT_VIEW.lat, q.map_lng ?? DEFAULT_VIEW.lng], q.map_zoom ?? DEFAULT_VIEW.zoom);
  });
  $('[data-scale]', card).addEventListener('change', (e) => { q.map_scale = e.target.value; changed(); });

  // Place search with OpenStreetMap's Nominatim, one request per click.
  const hits = $('[data-hits]', card);
  const search = async () => {
    const text = $('[data-place]', card).value.trim();
    if (!text) return;
    hits.innerHTML = '<li class="muted">Søker …</li>';
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=no&q=${encodeURIComponent(text)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`Søket svarte ${res.status}`);
      const list = await res.json();
      if (!list.length) { hits.innerHTML = '<li class="muted">Fant ingenting. Prøv et annet navn, eller klikk i kartet.</li>'; return; }
      hits.innerHTML = list.map((r, n) => `<li><button type="button" class="hit" data-n="${n}">${esc(r.display_name)}</button></li>`).join('');
      $$('.hit', hits).forEach((b) => b.addEventListener('click', () => {
        const r = list[Number(b.dataset.n)];
        const lat = Number(r.lat), lng = Number(r.lon);
        place(lat, lng);
        map.setView([lat, lng], 15);
        hits.innerHTML = '';
      }));
    } catch (err) {
      hits.innerHTML = `<li class="error">Søket feilet: ${esc(errText(err))}. Klikk i kartet i stedet.</li>`;
    }
  };
  $('[data-search]', card).addEventListener('click', search);
  $('[data-place]', card).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
}

async function addQuestion(type, category = '') {
  const defaults = {
    mc: { prompt: '', options: ['', '', '', ''], time_limit: 20 },
    tf: { prompt: '', options: [], time_limit: 15 },
    reveal: { prompt: 'Hvem er dette?', options: ['', '', '', ''], time_limit: 36 },
    pin: { prompt: 'Hvor er …?', options: [], time_limit: 30 },
    music: { prompt: 'Hvilken sang er dette?', options: ['', '', '', ''], time_limit: 20 },
    map: { prompt: 'Hvor ligger …?', options: [], time_limit: 45, map_lat: DEFAULT_VIEW.lat, map_lng: DEFAULT_VIEW.lng, map_zoom: DEFAULT_VIEW.zoom, map_scale: 'norge' },
  }[type];
  const { data, error } = await sb.from('questions')
    .insert({ quiz_id: quiz.id, type, position: questions.length, category, ...defaults }).select().single();
  if (error) return alert(errText(error));
  questions.push(data);
  regroup();
  await renumber();
  if (categories.length) renderCategories();
  renderList();
  const card = $(`.q-card[data-id="${data.id}"]`);
  card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => $('[data-prompt]', card)?.focus(), 350);
}

// Arrows move a question within its own category.
async function moveQuestion(q, dir) {
  const group = questions.filter((x) => groupOf(x) === groupOf(q));
  const k = group.indexOf(q), other = group[k + dir];
  if (!other) return;
  await flushSaves();
  const i = questions.indexOf(q), j = questions.indexOf(other);
  [questions[i], questions[j]] = [questions[j], questions[i]];
  renderList();
  await renumber();
}

// Free background music that ships with Kviss (original loops made for it, no rights needed).
const STD_MUSIC = [
  { file: 'music/nedtelling.mp3', name: 'Nedtelling', note: 'glad og energisk' },
  { file: 'music/kjelleren.mp3', name: 'Kjelleren', note: 'hoppende 8-bit' },
  { file: 'music/tikk-takk.mp3', name: 'Tikk-takk', note: 'spenning med klokke' },
];

// ---------------- copying
// A copy shares the pictures and sound files with the original; deleting a quiz never deletes files.
const strip = (row, skip) => Object.fromEntries(Object.entries(row).filter(([k]) => !skip.includes(k)));
const copyOf = (q) => strip(q, ['id', 'quiz_id', 'created_at']);

async function copyQuiz(id, btn) {
  btn.disabled = true;
  btn.textContent = 'Kopierer …';
  try {
    const [{ data: src, error }, { data: qs, error: e2 }] = await Promise.all([
      sb.from('quizzes').select('*').eq('id', id).single(),
      sb.from('questions').select('*').eq('quiz_id', id).order('position').order('created_at'),
    ]);
    if (error || e2) throw error || e2;
    const { data: copy, error: e3 } = await sb.from('quizzes')
      .insert({ ...strip(src, ['id', 'owner', 'created_at']), title: `${src.title} (kopi)` }).select().single();
    if (e3) throw e3;
    if (qs.length) {
      const { error: e4 } = await sb.from('questions').insert(qs.map((q) => ({ ...copyOf(q), quiz_id: copy.id })));
      if (e4) { await sb.from('quizzes').delete().eq('id', copy.id); throw e4; }
    }
    location.hash = `quiz=${copy.id}`;
  } catch (err) {
    alert('Kunne ikke kopiere quizen: ' + errText(err));
    btn.disabled = false;
    btn.textContent = 'Kopier';
  }
}

// Pick questions from another quiz and add them to this one, with their categories.
async function openImport() {
  await flushSaves();
  let dlg = $('#importDlg');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'importDlg'; dlg.className = 'import-dlg'; document.body.append(dlg); }
  dlg.innerHTML = `<form method="dialog" class="import-form">
      <h2>Hent spørsmål.</h2>
      <div class="field"><label for="importFrom">Fra quiz</label>
        <select id="importFrom" name="from"><option value="">Laster …</option></select></div>
      <div class="import-list" id="importList"><p class="muted">Velg en quiz.</p></div>
      <div class="import-foot">
        <button type="button" class="btn" id="importAll" disabled>Velg alle</button>
        <span class="grow"></span>
        <button type="submit" class="btn" value="cancel">Avbryt</button>
        <button type="button" class="btn primary" id="importGo" disabled>Legg til</button>
      </div>
      <p class="muted" id="importMsg" role="status"></p>
    </form>`;
  dlg.showModal();
  const { data: list, error } = await sb.from('quizzes').select('id,title,questions(count)').neq('id', quiz.id).order('created_at', { ascending: false });
  const sel = $('#importFrom', dlg);
  if (error) { sel.innerHTML = '<option value="">Kunne ikke hente quizene</option>'; return; }
  sel.innerHTML = list.length
    ? `<option value="">Velg quiz …</option>` + list.map((z) => `<option value="${z.id}">${esc(z.title)} (${z.questions?.[0]?.count ?? 0})</option>`).join('')
    : '<option value="">Du har ingen andre quizer</option>';
  let src = null, srcQs = [];
  const box = $('#importList', dlg), go = $('#importGo', dlg), all = $('#importAll', dlg);
  const picked = () => $$('input[data-qi]:checked', box).map((i) => srcQs[Number(i.dataset.qi)]);
  const update = () => {
    const n = picked().length;
    go.disabled = !n;
    go.textContent = n ? `Legg til ${n} spørsmål` : 'Legg til';
    all.textContent = n === srcQs.length && n ? 'Velg ingen' : 'Velg alle';
    $$('input[data-cat]', box).forEach((c) => {
      const items = $$(`input[data-qi][data-g="${c.dataset.cat}"]`, box);
      const on = items.filter((i) => i.checked).length;
      c.checked = on === items.length && on > 0; c.indeterminate = on > 0 && on < items.length;
    });
  };
  sel.addEventListener('change', async () => {
    box.innerHTML = '<div class="spinner" role="status" aria-label="Laster"></div>';
    const [{ data: z }, { data: qs, error: e2 }] = await Promise.all([
      sb.from('quizzes').select('*').eq('id', sel.value).single(),
      sb.from('questions').select('*').eq('quiz_id', sel.value).order('position').order('created_at'),
    ]);
    if (e2) { box.innerHTML = `<p class="error">${esc(errText(e2))}</p>`; return; }
    src = z; srcQs = qs || [];
    const groups = [];
    srcQs.forEach((q, k) => {
      const name = String(q.category || '').trim();
      let g = groups.find((x) => x.name.toLowerCase() === name.toLowerCase());
      if (!g) groups.push(g = { name, items: [] });
      g.items.push(k);
    });
    box.innerHTML = srcQs.length ? groups.map((g, gi) => `
      <fieldset class="import-group">
        <legend><label><input type="checkbox" data-cat="${gi}"> ${g.name ? esc(g.name) : 'Uten kategori'} <span class="muted">(${g.items.length})</span></label></legend>
        ${g.items.map((k) => `<label class="import-q"><input type="checkbox" data-qi="${k}" data-g="${gi}">
          <span class="import-type">${TYPE_LABELS[srcQs[k].type] || ''}</span>
          <span class="import-prompt">${esc(srcQs[k].prompt || '(uten tekst)')}</span></label>`).join('')}
      </fieldset>`).join('') : '<p class="muted">Denne quizen har ingen spørsmål.</p>';
    all.disabled = !srcQs.length;
    update();
  });
  box.addEventListener('change', (e) => {
    const c = e.target.closest('input[data-cat]');
    if (c) $$(`input[data-qi][data-g="${c.dataset.cat}"]`, box).forEach((i) => { i.checked = c.checked; });
    update();
  });
  all.addEventListener('click', () => {
    const on = picked().length !== srcQs.length;
    $$('input[data-qi]', box).forEach((i) => { i.checked = on; });
    update();
  });
  go.addEventListener('click', async () => {
    const rows = picked();
    if (!rows.length) return;
    go.disabled = true;
    $('#importMsg', dlg).textContent = 'Legger til …';
    const start = questions.length;
    const { data, error: e3 } = await sb.from('questions')
      .insert(rows.map((q, k) => ({ ...copyOf(q), quiz_id: quiz.id, position: start + k }))).select();
    if (e3) { go.disabled = false; $('#importMsg', dlg).textContent = 'Kunne ikke legge til: ' + errText(e3); return; }
    // Bring along categories this quiz does not have yet, in the other quiz's order, with their look.
    const srcCats = Array.isArray(src?.categories) ? src.categories : [];
    const style = { ...(quiz.category_style || {}) };
    for (const name of [...new Set(rows.map((q) => catOf(q)).filter(Boolean))]
      .sort((a, b) => srcCats.findIndex((c) => c.toLowerCase() === a.toLowerCase()) - srcCats.findIndex((c) => c.toLowerCase() === b.toLowerCase()))) {
      if (!categories.some((c) => c.toLowerCase() === name.toLowerCase())) {
        categories.push(name);
        const k = name.toLowerCase();
        if (src?.category_style?.[k] && !style[k]) style[k] = src.category_style[k];
      }
    }
    quiz.category_style = style;
    questions.push(...(data || []).sort((a, b) => a.position - b.position));
    dlg.close();
    await categoriesChanged();
    renderList();
    setSave('ok', `${rows.length} spørsmål lagt til fra «${src?.title || 'quizen'}».`);
  });
}

async function renumber() {
  const jobs = [];
  questions.forEach((q, k) => {
    if (q.position !== k) { q.position = k; jobs.push(sb.from('questions').update({ position: k }).eq('id', q.id)); }
  });
  const res = await Promise.all(jobs);
  const bad = res.find((r) => r.error);
  if (bad) setSave('err', 'Kunne ikke lagre rekkefølgen');
}

function saveQuestion(q) {
  return sb.from('questions').update({
    prompt: q.prompt, category: String(q.category || '').trim(), options: q.options || [],
    info_text: String(q.info_text || '').trim(), info_image: q.info_image || null, correct: q.correct, time_limit: q.time_limit,
    image_url: q.image_url, image_aspect: q.image_aspect, target_x: q.target_x, target_y: q.target_y,
    ...(q.type === 'music' ? { audio_url: q.audio_url, audio_start: Number(q.audio_start || 0) } : {}),
    ...(q.type === 'map' ? { target_lat: q.target_lat, target_lng: q.target_lng, map_lat: q.map_lat, map_lng: q.map_lng, map_zoom: q.map_zoom, map_scale: q.map_scale || 'norge' } : {}),
  }).eq('id', q.id);
}

// ---------------------------------------------------------------- autosave
const pending = new Map();
function setSave(cls, text) {
  const el = $('#saveState');
  if (!el) return;
  el.className = `save-state ${cls}`;
  el.textContent = text;
}
function queueSave(key, fn) {
  clearTimeout(pending.get(key)?.timer);
  const entry = { fn, timer: setTimeout(() => runSave(key), 600) };
  pending.set(key, entry);
  setSave('saving', 'Lagrer …');
}
async function runSave(key) {
  const entry = pending.get(key);
  if (!entry) return;
  pending.delete(key);
  const { error } = (await entry.fn()) || {};
  if (error) setSave('err', 'Lagring feilet: ' + errText(error));
  else if (!pending.size) setSave('', 'Lagret');
}
async function flushSaves() {
  const keys = [...pending.keys()];
  keys.forEach((k) => clearTimeout(pending.get(k).timer));
  await Promise.all(keys.map(runSave));
}
window.addEventListener('beforeunload', (e) => { if (pending.size) { e.preventDefault(); e.returnValue = ''; } });

// ---------------------------------------------------------------- images
async function shrinkImage(file, max = 1600) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const ctx = canvas.getContext('2d');
  // Keep a see-through background: if any pixel is not fully opaque, save as PNG.
  let transparent = false;
  if (!/jpe?g$/i.test(file.type)) {
    const px = ctx.getImageData(0, 0, w, h).data;
    for (let k = 3; k < px.length; k += 4) { if (px[k] < 250) { transparent = true; break; } }
  }
  const type = transparent ? 'image/png' : 'image/jpeg';
  const blob = await new Promise((res) => canvas.toBlob(res, type, 0.86));
  return { blob, aspect: w / h, type, ext: transparent ? 'png' : 'jpg' };
}

