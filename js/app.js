import {
  sb, getUser, signIn, signUp, signOut, getProfile, saveProfile,
  fetchTopics, fetchQuestions, fetchDueReview, recordAttempt,
  myTopicRanking, myStats, countQuestions, attemptsSince,
} from './store.js';
import { registerServiceWorker, enablePush, scheduleLocalReminder } from './notifications.js';
import { BASE_PATH } from './config.js';

const $ = (sel) => document.querySelector(sel);
const app = $('#app');
let USER = null;

// ───────────────────────── PWA install ─────────────────────────
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  document.body.classList.add('can-install');
  if (USER) route(); // re-render so the install affordance appears
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  localStorage.setItem('installed', '1');
  if (USER) route();
});
const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = () => /iphone|ipad|ipod/i.test(ua) && !window.MSStream;
// Always offer install while the app isn't already installed/running standalone.
const canOfferInstall = () =>
  !isStandalone() && localStorage.getItem('installed') !== '1';

async function doInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (outcome === 'accepted') localStorage.setItem('installed', '1');
    route();
    return;
  }
  manualInstallSheet(); // native prompt unavailable → show how-to
}

// Platform-aware manual instructions when the browser won't fire a prompt.
function installSteps() {
  if (isIOS()) {
    const fx = /crios|fxios/i.test(ua);
    return ['📲 Install on iPhone / iPad',
      'Open this page in <strong>Safari</strong>' + (fx ? ' (not this browser — iOS only installs from Safari)' : '') + '.',
      'Tap the <strong>Share</strong> button (□↑).',
      'Tap <strong>“Add to Home Screen”</strong>, then <strong>Add</strong>.'];
  }
  if (/android/i.test(ua)) {
    return ['📲 Install on Android',
      'Open the browser <strong>⋮ menu</strong> (top-right).',
      'Tap <strong>“Install app”</strong> or <strong>“Add to Home screen”</strong>.',
      'Confirm — the icon lands on your home screen.'];
  }
  return ['📲 Install on your computer',
    'In Chrome or Edge, click the <strong>install icon</strong> (⊕ / monitor) at the right of the address bar.',
    'Or open the <strong>⋮ menu → “Install SI PSC Prep…”</strong>.',
    'Confirm to open it as its own app window.'];
}
function manualInstallSheet() {
  const [title, ...steps] = installSteps();
  const close = () => sheet.remove();
  const sheet = el('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === sheet) close(); } }, [
    el('div', { class: 'sheet' }, [
      el('h3', {}, title),
      el('p', { class: 'muted' }, 'Your browser didn’t offer a one-tap install, so add it manually:'),
      el('ol', {}, steps.map((s) => el('li', { html: s }))),
      el('button', { class: 'btn primary', onclick: close }, 'Got it'),
    ]),
  ]);
  document.body.appendChild(sheet);
}
const installControl = () =>
  canOfferInstall()
    ? el('button', { class: 'chip accent', onclick: doInstall }, ['📲', ' Install'])
    : null;

// ───────────────────────── helpers ─────────────────────────
const el = (tag, attrs = {}, children = []) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  (Array.isArray(children) ? children : [children]).forEach((c) => {
    if (c == null) return;
    n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  });
  return n;
};
const clear = () => { app.innerHTML = ''; };
const go = (hash) => { location.hash = hash; };
const pct = (x) => Math.round(x * 100) + '%';

// ───────────────────────── auth view ─────────────────────────
function authView() {
  clear();
  let mode = 'in';
  const email = el('input', { type: 'email', placeholder: 'Email', class: 'inp' });
  const pass = el('input', { type: 'password', placeholder: 'Password (min 6)', class: 'inp' });
  const msg = el('p', { class: 'muted' });
  const btn = el('button', { class: 'btn primary' }, 'Sign in');
  const toggle = el('a', { href: '#', class: 'link' }, 'New here? Create account');

  const submit = async () => {
    msg.textContent = '…';
    const fn = mode === 'in' ? signIn : signUp;
    const { error } = await fn(email.value.trim(), pass.value);
    if (error) { msg.textContent = error.message; return; }
    if (mode === 'up') { msg.textContent = 'Account created. Check email if confirmation is on, then sign in.'; return; }
    boot();
  };
  btn.addEventListener('click', submit);
  pass.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
  toggle.addEventListener('click', (e) => {
    e.preventDefault();
    mode = mode === 'in' ? 'up' : 'in';
    btn.textContent = mode === 'in' ? 'Sign in' : 'Create account';
    toggle.textContent = mode === 'in' ? 'New here? Create account' : 'Have an account? Sign in';
    msg.textContent = '';
  });

  app.appendChild(el('div', { class: 'card auth' }, [
    el('div', { class: 'brand' }, [el('span', { class: 'logo' }, '✓'), el('h1', {}, 'SI PSC Prep')]),
    el('p', { class: 'muted' }, 'Smart revision + predicted high-yield topics for Kerala PSC Sub Inspector.'),
    email, pass, btn,
    el('div', { style: 'margin-top:10px' }, toggle),
    msg,
  ]));
}

// ───────────────────────── shell ─────────────────────────
function shell(active, body) {
  clear();
  const nav = (icon, label, hash, key) =>
    el('button', { class: 'tab' + (active === key ? ' on' : ''), onclick: () => go(hash) },
      [el('span', { class: 'tab-i' }, icon), el('span', { class: 'tab-l' }, label)]);
  app.appendChild(el('div', { class: 'wrap' }, [
    el('header', { class: 'topbar' }, [
      el('div', { class: 'brand sm' }, [el('span', { class: 'logo' }, '✓'), el('strong', {}, 'SI PSC Prep')]),
      el('div', { class: 'topbar-actions' }, [
        installControl(),
        el('button', { class: 'link', onclick: async () => { await signOut(); boot(); } }, 'Sign out'),
      ]),
    ]),
    body,
    el('nav', { class: 'tabbar' }, [
      nav('🏠', 'Home', '#/', 'home'),
      nav('📚', 'Practice', '#/practice', 'practice'),
      nav('🔮', 'Predict', '#/predict', 'predict'),
      nav('⚙️', 'Plan', '#/plan', 'plan'),
    ]),
  ]));
}

// ───────────────────────── home / dashboard ─────────────────────────
async function homeView() {
  const body = el('main', { class: 'view' }, el('p', { class: 'muted' }, 'Loading…'));
  shell('home', body);
  const [stats, profile, ranking] = await Promise.all([
    myStats(USER.id), getProfile().catch(() => null), myTopicRanking().catch(() => []),
  ]);
  const daysLeft = profile?.exam_date
    ? Math.ceil((new Date(profile.exam_date) - new Date()) / 86400000) : null;

  body.innerHTML = '';
  if (canOfferInstall() && sessionStorage.getItem('hideInstall') !== '1') {
    const banner = el('div', { class: 'install-banner', onclick: doInstall }, [
      el('span', { class: 'ib-ic' }, '📲'),
      el('div', {}, [
        el('strong', {}, 'Install the app'),
        el('div', { class: 'muted sm' }, 'Add to your home screen for offline practice & reminders.'),
      ]),
      el('span', { class: 'ib-x', onclick: (e) => { e.stopPropagation(); sessionStorage.setItem('hideInstall', '1'); banner.remove(); } }, '✕'),
    ]);
    body.append(banner);
  }
  body.append(
    el('div', { class: 'hero' }, [
      el('h2', {}, `Hi ${profile?.display_name || 'there'} 👋`),
      el('p', { class: 'muted sm', style: 'margin:0' },
        daysLeft != null ? `${daysLeft} days to your exam — let’s make them count.` : 'Set your exam date in Plan to unlock your daily target.'),
    ]),
    el('div', { class: 'grid' }, [
      stat('Accuracy', pct(stats.accuracy), 'all attempts'),
      stat('Answered', String(stats.total), 'questions'),
      stat('Due now', String(stats.due), 'to review'),
      stat('Exam in', daysLeft != null ? `${daysLeft}d` : '—', profile?.exam_date || 'set a date'),
    ]),
    el('div', { class: 'cta-row' }, [
      el('button', { class: 'btn primary big', onclick: () => go('#/quiz?mode=review') },
        stats.due > 0 ? `Review ${stats.due} due →` : 'Start a practice set →'),
    ]),
    el('h3', {}, '🔮 Study these next (highest yield)'),
    el('div', { class: 'list' },
      (ranking.slice(0, 4)).map((r) =>
        el('div', { class: 'row', onclick: () => go(`#/quiz?topic=${r.topic_id}`) }, [
          el('div', {}, [el('strong', {}, r.name),
            el('div', { class: 'muted sm' }, `mastery ${pct(Number(r.mastery))} · ${r.n_pyq} PYQ`)]),
          el('span', { class: 'score' }, Number(r.score).toFixed(2)),
        ]))
    ),
  );
}
const stat = (label, value, sub) =>
  el('div', { class: 'card stat' }, [
    el('div', { class: 'stat-v' }, value),
    el('div', { class: 'stat-l' }, label),
    el('div', { class: 'muted sm' }, sub),
  ]);

// ───────────────────────── practice (topic picker) ─────────────────────────
async function practiceView() {
  const body = el('main', { class: 'view' }, el('p', { class: 'muted' }, 'Loading topics…'));
  shell('practice', body);
  const topics = await fetchTopics();
  body.innerHTML = '';
  body.append(
    el('h2', {}, 'Practice'),
    el('button', { class: 'btn primary', onclick: () => go('#/quiz?mode=random') }, 'Mixed set (10) →'),
    el('h3', {}, 'By topic'),
    el('div', { class: 'list' }, topics.map((t) =>
      el('div', { class: 'row', onclick: () => go(`#/quiz?topic=${t.id}`) }, [
        el('strong', {}, t.name),
        el('span', { class: 'chev' }, '›'),
      ]))),
  );
}

// ───────────────────────── quiz engine ─────────────────────────
async function quizView(params) {
  const body = el('main', { class: 'view' }, el('p', { class: 'muted' }, 'Building your set…'));
  shell('practice', body);

  let questions;
  if (params.mode === 'review') questions = await fetchDueReview(USER.id, 15);
  if (!questions || !questions.length) {
    questions = await fetchQuestions({
      topicId: params.topic ? Number(params.topic) : null, limit: 10,
    });
  }
  if (!questions.length) {
    body.innerHTML = '';
    body.append(el('p', { class: 'muted' }, 'No questions yet. Import some on the Plan tab.'));
    return;
  }

  let i = 0, score = 0, started = Date.now();
  const render = () => {
    const q = questions[i];
    body.innerHTML = '';
    const progress = el('div', { class: 'progress' },
      el('span', { style: `width:${(i / questions.length) * 100}%` }));
    const opts = el('div', { class: 'opts' });
    let answered = false;
    q.options.forEach((opt, idx) => {
      const b = el('button', { class: 'opt' }, opt);
      b.addEventListener('click', async () => {
        if (answered) return;
        answered = true;
        const correct = idx === q.answer;
        if (correct) score++;
        [...opts.children].forEach((c, ci) => {
          c.classList.add('locked');
          if (ci === q.answer) c.classList.add('right');
          if (ci === idx && !correct) c.classList.add('wrong');
        });
        await recordAttempt(USER.id, q, correct, Date.now() - started).catch(() => {});
        next.style.display = 'block';
        aiBtn.style.display = 'block';
        if (q.explanation) expl.style.display = 'block';
      });
      opts.appendChild(b);
    });
    const expl = el('div', { class: 'expl', style: 'display:none' },
      [el('strong', {}, '💡 '), q.explanation || '']);
    const aiBtn = el('button', { class: 'btn', style: 'display:none' }, '🤖 Explain with AI');
    aiBtn.addEventListener('click', async () => {
      aiBtn.disabled = true; aiBtn.textContent = 'Thinking…';
      try {
        const { data, error } = await sb.functions.invoke('explain', {
          body: { question: q.question, options: q.options, answer: q.answer },
        });
        if (error) throw error;
        expl.innerHTML = '';
        expl.append(el('strong', {}, '🤖 '), data.text || 'No explanation.');
        expl.style.display = 'block';
        aiBtn.style.display = 'none';
      } catch {
        aiBtn.disabled = false; aiBtn.textContent = '🤖 AI explain unavailable (deploy the function)';
      }
    });
    const next = el('button', { class: 'btn primary', style: 'display:none',
      onclick: () => { i++; started = Date.now(); i < questions.length ? render() : done(); } },
      i + 1 < questions.length ? 'Next →' : 'Finish');

    body.append(
      progress,
      el('div', { class: 'muted sm' }, `Question ${i + 1} of ${questions.length}${q.lang === 'ml' ? ' · മലയാളം' : ''}`),
      el('div', { class: 'q' }, q.question),
      opts, expl, aiBtn, next,
    );
  };
  const done = () => {
    body.innerHTML = '';
    body.append(el('div', { class: 'card result' }, [
      el('div', { class: 'stat-v big' }, `${score}/${questions.length}`),
      el('p', {}, pct(score / questions.length) + ' correct'),
      el('button', { class: 'btn primary', onclick: () => go('#/') }, 'Back home'),
      el('button', { class: 'btn', onclick: () => { i = 0; score = 0; started = Date.now(); render(); } }, 'Retry'),
    ]));
  };
  render();
}

// ───────────────────────── predict view ─────────────────────────
async function predictView() {
  const body = el('main', { class: 'view' }, el('p', { class: 'muted' }, 'Scoring topics…'));
  shell('predict', body);
  const ranking = await myTopicRanking();
  const max = Math.max(...ranking.map((r) => Number(r.score)), 1);
  body.innerHTML = '';
  body.append(
    el('h2', {}, '🔮 Upcoming-exam focus'),
    el('p', { class: 'muted' }, 'Ranked by likelihood-to-appear × your weakness. Tap to drill.'),
    el('div', { class: 'list' }, ranking.map((r) => {
      const w = (Number(r.score) / max) * 100;
      return el('div', { class: 'row col', onclick: () => go(`#/quiz?topic=${r.topic_id}`) }, [
        el('div', { class: 'row-head' }, [
          el('strong', {}, r.name),
          el('span', { class: 'score' }, Number(r.score).toFixed(2)),
        ]),
        el('div', { class: 'bar' }, el('span', { style: `width:${w}%` })),
        el('div', { class: 'muted sm' }, `mastery ${pct(Number(r.mastery))} · ${r.n_pyq} past-year · ${r.n_questions} total`),
      ]);
    })),
  );
}

// ───────────────────────── plan / settings / import ─────────────────────────
// How many times the whole bank should be covered before the exam
// (≈ one learning pass + one revision pass).
const COVERAGE_PASSES = 2;
const localMidnightISO = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

async function planView() {
  const body = el('main', { class: 'view' }, el('p', { class: 'muted' }, 'Loading…'));
  shell('plan', body);
  const [profile, total, doneToday] = await Promise.all([
    getProfile(), countQuestions(), attemptsSince(USER.id, localMidnightISO()),
  ]);

  const examDate = el('input', { type: 'date', class: 'inp', value: profile?.exam_date || '' });
  const minutes = el('input', { type: 'number', class: 'inp', min: '10', step: '5', value: profile?.daily_minutes || 60 });
  const r1 = el('input', { type: 'time', class: 'inp', value: (profile?.reminder_times?.[0]) || '07:00' });
  const r2 = el('input', { type: 'time', class: 'inp', value: (profile?.reminder_times?.[1]) || '19:00' });
  const name = el('input', { type: 'text', class: 'inp', value: profile?.display_name || '', placeholder: 'Your name' });
  const msg = el('p', { class: 'muted' });

  // ---- daily-target calculator ----
  const computeTarget = () => {
    if (!examDate.value) return null;
    const exam = new Date(examDate.value + 'T00:00:00');
    const daysLeft = Math.max(1, Math.ceil((exam - new Date()) / 86400000));
    return { daysLeft, target: Math.ceil((total * COVERAGE_PASSES) / daysLeft) };
  };
  const reminderBody = () => {
    const t = computeTarget();
    if (!t) return undefined;
    const left = Math.max(0, t.target - doneToday);
    return left > 0
      ? `Target ${t.target} questions today — ${left} to go. ${t.daysLeft} days to the exam.`
      : `Today's target of ${t.target} is done ✓ Keep the streak — ${t.daysLeft} days to go!`;
  };
  const targetBox = el('div', { class: 'card target' });
  const renderTarget = () => {
    targetBox.innerHTML = '';
    const t = computeTarget();
    if (!t) {
      targetBox.append(el('p', { class: 'muted' }, '🎯 Set your exam date below to get a daily question target.'));
      return;
    }
    const p = t.target ? Math.min(1, doneToday / t.target) : 0;
    const bar = el('div', { style: 'height:12px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden;margin:8px 0' },
      el('div', { style: `height:100%;width:${Math.round(p * 100)}%;background:${doneToday >= t.target ? '#34d399' : '#60a5fa'};transition:width .3s` }));
    targetBox.append(
      el('h3', {}, '🎯 Daily target'),
      el('p', { style: 'font-size:1.6rem;margin:2px 0' }, [el('strong', {}, String(t.target)), ' questions / day']),
      el('p', { class: 'muted sm' }, `${total} questions × ${COVERAGE_PASSES} passes ÷ ${t.daysLeft} days left`),
      bar,
      el('p', { class: 'muted sm' }, `Today: ${doneToday} / ${t.target} answered` + (doneToday >= t.target ? '  ✓ done!' : '')),
    );
  };
  examDate.addEventListener('change', renderTarget);

  const save = async () => {
    msg.textContent = 'Saving…';
    const reminder_times = [r1.value, r2.value].filter(Boolean);
    const { error } = await saveProfile({
      id: USER.id, display_name: name.value, exam_date: examDate.value || null,
      daily_minutes: Number(minutes.value), reminder_times,
    });
    msg.textContent = error ? error.message : 'Saved ✓';
    if (!error) { scheduleLocalReminder(reminder_times, reminderBody()); renderTarget(); }
  };

  const pushBtn = el('button', { class: 'btn', onclick: async () => {
    const res = await enablePush(USER.id);
    msg.textContent = res.ok ? 'Push reminders enabled ✓' : res.reason;
  } }, '🔔 Enable push reminders');

  const testBtn = el('button', { class: 'btn', onclick: async () => {
    if (!('Notification' in window)) { msg.textContent = 'Notifications not supported here.'; return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { msg.textContent = 'Allow notifications to get reminders.'; return; }
    const reg = await navigator.serviceWorker.ready;
    reg.showNotification('PSC Revision Time ⏰', {
      body: reminderBody() || 'Reminders are on. Keep the streak!',
      icon: BASE_PATH + 'icons/icon-192.png', tag: 'psc-revision',
    });
    msg.textContent = 'Test reminder sent ✓';
  } }, '🔔 Test a reminder now');

  body.innerHTML = '';
  body.append(
    el('h2', {}, 'Your plan'),
    targetBox,
    field('Display name', name),
    field('Target exam date', examDate),
    field('Daily study (minutes)', minutes),
    el('div', { class: 'two' }, [field('Reminder 1', r1), field('Reminder 2', r2)]),
    el('button', { class: 'btn primary', onclick: save }, 'Save plan'),
    testBtn, pushBtn, msg,
    el('hr'),
    importBlock(),
  );
  renderTarget();
}
const field = (label, input) =>
  el('label', { class: 'field' }, [el('span', { class: 'muted sm' }, label), input]);

// Bulk import questions (JSON array in the same shape as data/questions.json).
function importBlock() {
  const ta = el('textarea', { class: 'inp mono', rows: '6',
    placeholder: '[ {"topic":"Kerala History","q":"…","options":["a","b","c","d"],"answer":0,"explanation":"…","difficulty":2,"year":2022,"source":"pyq"} ]' });
  const msg = el('p', { class: 'muted' });
  const run = async () => {
    let rows;
    try { rows = JSON.parse(ta.value); } catch { msg.textContent = 'Invalid JSON'; return; }
    if (!Array.isArray(rows)) { msg.textContent = 'Expected a JSON array'; return; }
    msg.textContent = `Importing ${rows.length}…`;
    const topics = await fetchTopics();
    const byName = Object.fromEntries(topics.map((t) => [t.name.toLowerCase(), t.id]));
    const payload = [];
    for (const r of rows) {
      let tid = byName[(r.topic || '').toLowerCase()];
      if (!tid) {
        const { data } = await sb.from('topics').insert({ name: r.topic }).select().single();
        tid = data.id; byName[r.topic.toLowerCase()] = tid;
      }
      payload.push({ topic_id: tid, question: r.q || r.question, options: r.options,
        answer: r.answer, explanation: r.explanation || null,
        difficulty: r.difficulty || 2, year: r.year ?? null, source: r.source || 'pyq' });
    }
    const { error } = await sb.from('questions').insert(payload);
    msg.textContent = error ? error.message : `Imported ${payload.length} ✓`;
  };
  return el('div', {}, [
    el('h3', {}, '⬆️ Import questions (JSON)'),
    el('p', { class: 'muted sm' }, 'Paste real past-year questions here. Unknown topics are created automatically.'),
    ta, el('button', { class: 'btn', onclick: run }, 'Import'), msg,
  ]);
}

// ───────────────────────── router ─────────────────────────
function parse(hash) {
  const [path, query] = hash.replace(/^#/, '').split('?');
  const params = Object.fromEntries(new URLSearchParams(query || ''));
  return { path: path || '/', params };
}
async function route() {
  if (!USER) return authView();
  const { path, params } = parse(location.hash);
  try {
    if (path === '/' ) return homeView();
    if (path === '/practice') return practiceView();
    if (path === '/quiz') return quizView(params);
    if (path === '/predict') return predictView();
    if (path === '/plan') return planView();
    go('#/');
  } catch (e) {
    shell('home', el('main', { class: 'view' }, [
      el('p', {}, '⚠️ ' + (e.message || e)),
      el('p', { class: 'muted sm' }, 'If this says a table/function is missing, run schema.sql + seed.sql in Supabase.'),
    ]));
  }
}

async function boot() {
  USER = await getUser();
  route();
}

window.addEventListener('hashchange', route);
sb.auth.onAuthStateChange((_e, session) => { USER = session?.user ?? null; });
registerServiceWorker();
boot();
