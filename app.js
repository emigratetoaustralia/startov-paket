import { clean, empty, visible, isDone, phaseByDate, currentPhase, deadlines, calendar, addDays, daysBetween, localToday } from './plan.js';
import { openWithCode, openWithKey } from './vault.js';

const POST = 'https://www.patreon.com/posts/158550273';
const NEXT = 4; // tasks shown on the first screen
const VISA = {
  perm: ['Постоянна', 'Например 189, 190 или 186'],
  region: ['Регионална временна', '491 или 494'],
  work: ['Работна временна', '482'],
  other: ['Друга или още не знам', 'Ще видиш задачите за всички визи'],
};
const ONLY = { perm: 'постоянна виза', region: 'виза 491 или 494', work: 'виза 482' };

// ---------- Saved on this device after every change ----------
let canSave = true;
const load = (key) => { try { return localStorage.getItem(key); } catch { canSave = false; return null; } };
const save = (key, value) => { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { canSave = false; } };
const track = (path) => window.goatcounter?.count?.({ path, title: path, event: true }); // step and button names only, never answers or notes
const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };

let vault, content, state = empty(), confirming = false, message = '';
const opened = new Set();
const persist = () => save('ea-startov-state', JSON.stringify(state));
const ids = () => content.tasks.map((t) => t.id);
function restore() {
  const now = clean(parse(load('ea-startov-state')), ids());
  const old = now ? null : clean(parse(load('startov_paket_v1')), ids()); // progress from the first version
  state = now ?? old ?? empty();
  if (old) persist();
}

// ---------- Text helpers ----------
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const MONTHS = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];
const date = (iso, year = iso.slice(0, 4) !== localToday().slice(0, 4)) => { const [y, m, d] = iso.split('-').map(Number); return `${d}\u00a0${MONTHS[m - 1]}${year ? `\u00a0${y}` : ''}`; };
const days = (n) => `${n}\u00a0${n === 1 ? 'ден' : 'дни'}`;
const icon = (name, cls = '') => `<svg class="ea-icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${{
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  list: '<path d="m3 6 1.5 1.5L7 5M3 13l1.5 1.5L7 12M3 20l1.5 1.5L7 19M11 6h10M11 13h10M11 20h10"/>',
  calendar: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>',
  download: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  ext: '<path d="M7 17 17 7M8 7h9v9"/>',
}[name]}</svg>`;
const today = () => localToday();
const list = (phase) => visible(content.tasks, state).filter((t) => !phase || t.phase === phase);
const doneIn = (tasks) => tasks.filter((t) => isDone(state, t.id)).length;

// ---------- Pieces ----------
const progress = (done, of) => `<div class="ea-progress" id="progress"><div class="ea-progress__label"><span>${done} от ${of} задачи</span></div>
  <div class="ea-progress__track" role="progressbar" aria-label="Готови задачи" aria-valuemin="0" aria-valuemax="${of}" aria-valuenow="${done}"><div class="ea-progress__fill" data-width="${of ? (done / of) * 100 : 0}"></div></div></div>`;
const heading = (title, lead) => `<div class="ea-stack ea-stack--sm"><h1 class="ea-title" tabindex="-1">${title}</h1>${lead ? `<p class="ea-lead">${lead}</p>` : ''}</div>`;
const choice = (name, value, label, small, on) => `<label class="ea-choice"><input type="radio" name="${name}" value="${value}"${on ? ' checked' : ''}><span class="ea-choice__text">${label}${small ? `<small>${small}</small>` : ''}</span></label>`;
const link = (href, label) => `<a class="ea-link" href="${href}" target="_blank" rel="noopener">${label}${icon('ext')}</a>`;

function details(t, print) {
  const note = state.notes[t.id] ?? '';
  return `<div class="ea-stack"><p>${t.why}</p><ul class="steps">${t.steps.map((s) => `<li>${s}</li>`).join('')}</ul>
    ${t.needs ? `<div class="ea-alert ea-alert--warn">${icon('alert')}<div>${t.needs}</div></div>` : ''}
    ${t.me ? `<div class="ea-alert"><div><strong>Лична бележка</strong><br>${t.me}</div></div>` : ''}
    ${t.app && !print ? `<a class="ea-btn ea-btn--secondary start" data-track="startov-to-${t.app[1].includes('budget') ? 'budget' : 'suburbs'}" href="${t.app[1]}" target="_blank" rel="noopener">${t.app[0]}${icon('ext')}</a>` : ''}
    ${t.src && !print ? `<div><p class="ea-note">Проверено на ${content.checked}</p><ul class="sources">${t.src.map((s) => `<li>${link(content.sources[s][1], content.sources[s][0])}</li>`).join('')}</ul></div>` : ''}
    ${print ? (note ? `<p><strong>Твоята бележка:</strong> ${esc(note)}</p>` : '') : `<div class="ea-field"><label class="ea-field__label" for="n-${t.id}">Твоята бележка</label>
      <textarea class="ea-input own" id="n-${t.id}" data-note="${t.id}" maxlength="5000" placeholder="Телефон, дата, име">${esc(note)}</textarea></div>
      <button class="ea-chip start" data-doing="${t.id}" aria-pressed="${state.items[t.id]?.s === 'doing'}">Започнах я</button>`}</div>`;
}
function task(t, print = false) {
  const open = print || opened.has(t.id), s = state.items[t.id]?.s;
  const badge = s === 'doing' ? '<span class="ea-badge ea-badge--warn">Започната</span>' : t.only && state.visa === 'other' ? `<span class="ea-badge">Само с ${t.only.map((v) => ONLY[v]).join(' или с ')}</span>` : '';
  return `<article class="ea-task${s === 'done' ? ' ea-task--done' : ''}" data-task="${t.id}"><label class="ea-task__check"><input type="checkbox" data-check="${t.id}" aria-label="${t.title}"${s === 'done' ? ' checked' : ''}>${icon('check')}</label>
    <div class="ea-task__body" data-open="${t.id}"><strong>${t.title}</strong><span class="ea-note">${t.note}</span>${badge}</div>
    ${print ? '' : `<button class="ea-header__btn" data-open="${t.id}" aria-expanded="${open}" aria-controls="m-${t.id}" aria-label="Подробности за: ${t.title}">${icon('down')}</button>`}
    <div class="ea-task__more" id="m-${t.id}"${open ? '' : ' hidden'}>${open ? details(t, print) : ''}</div></article>`;
}
function dateRows() {
  const rows = deadlines(state, today());
  return rows.length ? `<section class="ea-card"><h2 class="ea-h3">Твоите срокове</h2><dl class="ea-rows">${rows.map((r) => `<div class="ea-row"><dt>${r.label}<small>${r.late ? 'Датата мина. ' : ''}${r.small}</small></dt><dd>${date(r.date)}</dd></div>`).join('')}</dl>
    <p class="ea-note">Сроковете след задача се броят от деня, в който я отметнеш.</p></section>` : '';
}
const phaseDates = (p) => (state.arrival ? `${date(addDays(state.arrival, p.from))} - ${date(addDays(state.arrival, p.to))}` : p.when);

// ---------- Screens. Each returns { html, bar, back, ready } ----------
const step = (i) => `<div class="ea-progress"><div class="ea-progress__label"><span>Въпрос ${i} от 3</span></div><div class="ea-progress__track" role="progressbar" aria-label="Напредък" aria-valuemin="0" aria-valuemax="3" aria-valuenow="${i}"><div class="ea-progress__fill" data-width="${(i / 3) * 100}"></div></div></div>`;
const next = (label, { back = true, off = false } = {}) => `<div class="ea-bar">${back ? '<button class="ea-btn ea-btn--secondary" data-do="back">Назад</button>' : ''}<button class="ea-btn ea-btn--primary" data-do="next"${off ? ' disabled' : ''}>${label}</button></div>`;
const STEPS = ['data', 'viza', 'deca'];

const screens = {
  data: () => ({
    html: `<div class="ea-stack ea-stack--lg">${step(1)}${heading('Кога кацаш в Пърт?', 'По тази дата подреждаме задачите и сроковете.')}
      <div class="ea-field"><label class="ea-field__label" for="arrival">Дата на пристигане</label><input class="ea-input" id="arrival" type="date" min="2020-01-01" max="2040-12-31" value="${state.arrival ?? ''}"></div>
      <p class="ea-note">Ако още нямаш билет, продължи без дата и я добави по-късно.</p></div>`,
    bar: next(state.arrival ? 'Продължи' : 'Продължи без дата', { back: false }),
  }),
  viza: () => ({
    html: `<div class="ea-stack ea-stack--lg">${step(2)}${heading('С каква виза идваш?', 'От нея зависят Medicare, шофьорската книжка и таксите за училище.')}
      <div class="ea-stack" role="radiogroup" aria-label="Виза">${Object.entries(VISA).map(([id, [l, s]]) => choice('visa', id, l, s, state.visa === id)).join('')}</div></div>`,
    bar: next('Продължи', { off: !state.visa }),
  }),
  deca: () => ({
    html: `<div class="ea-stack ea-stack--lg">${step(3)}${heading('Идваш ли с деца?', 'Ако да, добавяме записването на училище.')}
      <div class="ea-stack" role="radiogroup" aria-label="Деца">${choice('kids', 'yes', 'Да', '', state.kids === true)}${choice('kids', 'no', 'Не', '', state.kids === false)}</div></div>`,
    bar: next('Виж задачите', { off: state.kids === null }),
  }),

  dnes() {
    const all = list(), done = doneIn(all), i = currentPhase(content.phases, content.tasks, state, today()), p = content.phases[i];
    const open = list(i + 1).filter((t) => !isDone(state, t.id));
    const earlier = all.filter((t) => t.phase < i + 1 && !isDone(state, t.id));
    const n = state.arrival ? daysBetween(state.arrival, today()) : null;
    const name = state.name ? `, ${esc(state.name)}` : '';
    const title = n === null ? `Първите 30 дни в Пърт` : n < 0 ? `${n === -1 ? 'Остава' : 'Остават'} ${days(-n)} до Пърт${name}` : n < 30 ? `Ден ${n + 1} от 30${name}` : `Първите 30 дни минаха${name}`;
    return {
      html: `<div class="ea-stack ea-stack--lg">${progress(done, all.length)}${heading(title, done === all.length ? 'Всички задачи са готови. Браво!' : p.lead)}
        ${open.length ? `<section class="ea-stack"><h2 class="ea-h2">Какво следва</h2><div class="tasks">${open.slice(0, NEXT).map((t) => task(t)).join('')}</div>
          <a class="ea-btn ea-btn--primary start" href="#faza/${i + 1}">${open.length > NEXT ? `Виж всички ${list(i + 1).length} задачи` : 'Виж цялата фаза'}</a></section>` : ''}
        ${earlier.length ? `<div class="ea-alert ea-alert--warn">${icon('alert')}<div>${earlier.length === 1 ? 'Остава 1 задача' : `Остават ${earlier.length} задачи`} от по-ранните фази. <a class="ea-link" href="#faza/${earlier[0].phase}">Виж ${earlier.length === 1 ? 'я' : 'ги'}</a></div></div>` : ''}
        <div id="dates">${dateRows()}</div>
        <section class="ea-card"><h2 class="ea-h3">Всички фази</h2><div class="ea-rows">${content.phases.map((x, k) => { const l = list(k + 1), d = doneIn(l); return `<a class="ea-row phase" href="#faza/${k + 1}"><span><strong>${x.title}</strong><span class="ea-note">${phaseDates(x)}</span></span><span>${d === l.length ? `<span class="ea-badge ea-badge--good">${icon('check')}Готова</span>` : `<span class="ea-num">${d} от ${l.length}</span>`}${icon('right')}</span></a>`; }).join('')}</div></section>
        ${canSave ? '' : `<div class="ea-alert ea-alert--warn">${icon('alert')}<div>Този браузър не пази отметките. Свали ги във файл от „Моите данни“.</div></div>`}
        <a class="ea-btn ea-btn--secondary start" href="#moite">Моите данни</a>
        <p class="ea-note">Това не е имиграционен съвет. За въпроси относно виза се консултирай с регистриран миграционен агент.</p></div>`,
    };
  },

  faza(arg) {
    const i = Number(arg) - 1, p = content.phases[i];
    if (!p) return null;
    const tasks = list(i + 1);
    return {
      back: '#dnes',
      html: `<div class="ea-stack ea-stack--lg">${progress(doneIn(tasks), tasks.length)}<div class="ea-stack ea-stack--sm"><p class="ea-note">Фаза ${i + 1}. ${phaseDates(p)}</p>${heading(p.title, p.lead)}</div>
        <div class="tasks">${tasks.map((t) => task(t)).join('')}</div>
        ${i + 1 < content.phases.length ? `<a class="ea-btn ea-btn--secondary start" href="#faza/${i + 2}">Следваща фаза: ${content.phases[i + 1].title}</a>` : ''}</div>`,
    };
  },

  moite: () => ({
    back: '#dnes',
    html: `<div class="ea-stack ea-stack--lg">${heading('Моите данни', canSave ? 'Всичко се пази само на това устройство.' : 'Този браузър не пази данните. Свали ги във файл, преди да затвориш страницата.')}
      <section class="ea-card ea-stack"><div class="ea-field"><label class="ea-field__label" for="name">Как да ти казвам? (по желание)</label><input class="ea-input" id="name" maxlength="30" autocomplete="given-name" value="${esc(state.name)}"></div>
        <dl class="ea-rows">${[['Пристигане', state.arrival ? date(state.arrival, true) : 'Без дата'], ['Виза', VISA[state.visa]?.[0] ?? 'Няма отговор'], ['Деца', state.kids === null ? 'Няма отговор' : state.kids ? 'Да' : 'Не']].map(([a, b]) => `<div class="ea-row"><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
        <a class="ea-btn ea-btn--secondary start" href="#data">Промени отговорите</a></section>
      <section class="ea-card ea-stack"><h2 class="ea-h3">Резервно копие</h2><p>Свали файл с отметките и бележките, преди да смениш телефона или да изчистиш браузъра.</p>
        <div class="actions"><button class="ea-btn ea-btn--primary" data-do="export">Свали копие</button><button class="ea-btn ea-btn--secondary" data-do="import">Зареди копие</button></div>
        <input type="file" id="file" accept=".json,application/json" hidden><p role="status" id="message">${message}</p></section>
      <section class="ea-card ea-stack"><h2 class="ea-h3">Календар и печат</h2><p>Добави фазите и сроковете в календара си или отпечатай целия списък.</p>
        <div class="actions"><button class="ea-btn ea-btn--secondary" data-do="calendar"${state.arrival ? '' : ' disabled'}>Свали календар</button><a class="ea-btn ea-btn--secondary" href="#pechat">Отвори за печат</a></div>
        ${state.arrival ? '' : '<p class="ea-note">За календара първо добави дата на пристигане.</p>'}</section>
      <section class="ea-card terms"><h2 class="ea-h3">Условия</h2>${content.terms.map((t) => `<p class="ea-note">${t}</p>`).join('')}<p><a class="ea-link" href="manual.pdf" target="_blank" rel="noopener">Ръководство за приложението (PDF)</a></p></section>
      ${confirming ? `<div class="ea-alert ea-alert--warn" id="confirm" tabindex="-1">${icon('alert')}<div class="ea-stack"><p><strong>Да изтрия ли всички отметки и бележки?</strong> Това не може да се върне.</p><div class="actions"><button class="ea-btn ea-btn--secondary" data-do="erase">Изтрий всичко</button><button class="ea-btn ea-btn--secondary" data-do="keep">Запази ги</button></div></div></div>`
        : '<button class="ea-btn ea-btn--quiet start outdent" data-do="reset">Започни отначало</button>'}</div>`,
  }),

  pechat: () => ({
    back: '#moite',
    html: `<div class="ea-stack ea-stack--lg">${heading('Първите 30 дни в Пърт', `Фактите са проверени на ${content.checked}.`)}<button class="ea-btn ea-btn--primary start noprint" data-do="print">Отпечатай или запази като PDF</button>
      ${content.phases.map((p, i) => `<section class="ea-stack"><h2 class="ea-h2">Фаза ${i + 1}. ${p.title}</h2><p class="ea-note">${phaseDates(p)}</p><div class="tasks">${list(i + 1).map((t) => task(t, true)).join('')}</div></section>`).join('')}
      ${content.terms.map((t) => `<p class="ea-note">${t}</p>`).join('')}</div>`,
  }),
};

const INSIDE = [
  ['list', 'Задачите, подредени по фази'],
  ['calendar', 'Твоите срокове според датата на пристигане'],
  ['ext', 'Връзки към източниците, за да провериш сам'],
  ['download', 'Сваляне в календара и версия за печат'],
];
const gate = () => ({
  html: `<form class="ea-stack ea-stack--lg" id="gate" novalidate>${heading('Първите 30 дни в Пърт', 'Какво да свършиш преди полета и след кацането, в реда, в който има смисъл.')}
    <section class="ea-card inside"><h2 class="ea-h3">Какво има вътре</h2><ul>${INSIDE.map(([i, t]) => `<li>${icon(i)}<span>${t}</span></li>`).join('')}</ul></section>
    <div class="ea-field"><label class="ea-field__label" for="code">Код за достъп</label><input class="ea-input" id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="code-error"><p class="ea-field__error" id="code-error" role="alert"></p></div>
    <div class="ea-field"><label class="ea-choice agree"><input type="checkbox" id="agree" aria-describedby="agree-error"><span class="ea-choice__text">Прочетох и приемам условията</span></label><p class="ea-field__error" id="agree-error" role="alert"></p>
      <p class="ea-note">Помощен инструмент, не имиграционен, правен, данъчен, финансов или медицински съвет.</p>
      <details class="full"><summary>Виж пълните условия</summary><div class="ea-card terms">${vault.terms.map((t) => `<p class="ea-note">${t}</p>`).join('')}</div></details></div>
    <button class="ea-btn ea-btn--primary ea-btn--full">Отключи</button>
    <div class="ea-stack ea-stack--sm"><p class="ea-note">Нямаш код? Получаваш го с ниво Мигрант, заедно с другото приложение и подробните статии, или като купиш само това приложение в Patreon.</p>
      <a class="ea-btn ea-btn--secondary ea-btn--full" data-track="startov-get-code" href="${POST}" target="_blank" rel="noopener">Вземи кода от Patreon${icon('ext')}</a></div></form>`,
});

// ---------- Moving between screens. The address holds the screen, so the phone's Back works ----------
const main = document.getElementById('main'), barEl = document.getElementById('bar'), back = document.getElementById('back');
const go = (to) => { location.hash = to; };
let current = null;
const scrolls = {};
const paintWidths = () => { for (const el of main.querySelectorAll('[data-width]')) el.style.width = `${el.dataset.width}%`; };

function render() {
  const raw = location.hash.slice(1);
  let [name, arg] = raw.split('/');
  if (content && !Object.hasOwn(screens, name)) name = 'dnes';
  if (content && !state.setup && name !== 'moite' && !(STEPS.includes(name) && (name !== 'deca' || state.visa))) return location.replace('#data');
  const screen = content ? screens[name](arg) : gate();
  if (!screen) return location.replace('#dnes');
  const at = content ? `${name}/${arg ?? ''}` : 'gate', moved = current && current.at !== at;
  if (moved) { message = ''; confirming = false; }
  current = { at, name, back: screen.back };
  main.innerHTML = screen.html;
  barEl.innerHTML = screen.bar ?? '';
  back.hidden = !screen.back;
  paintWidths();
  if (moved) { main.querySelector('h1')?.focus({ preventScroll: true }); scrollTo(0, name === 'dnes' ? scrolls[at] ?? 0 : 0); }
}
addEventListener('scroll', () => { if (current) scrolls[current.at] = scrollY; }, { passive: true });

function repaint(id) { // one task, the progress bar and the dates; focus stays in place
  const t = content.tasks.find((x) => x.id === id), el = main.querySelector(`[data-task="${id}"]`);
  const focused = el.contains(document.activeElement) ? ['check', 'doing', 'open'].map((k) => (document.activeElement.dataset[k] ? `${document.activeElement.tagName}[data-${k}]` : '')).find(Boolean) : null;
  el.outerHTML = task(t);
  if (focused) main.querySelector(`[data-task="${id}"] ${focused}`)?.focus({ preventScroll: true });
  const tasks = current.name === 'faza' ? list(t.phase) : list();
  document.getElementById('progress').outerHTML = progress(doneIn(tasks), tasks.length);
  const dates = document.getElementById('dates');
  if (dates) dates.innerHTML = dateRows();
  paintWidths();
}

function download(name, type, text) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const actions = {
  next() {
    const i = STEPS.indexOf(current.name);
    track(`startov-${current.name}`);
    if (STEPS[i + 1]) return go(STEPS[i + 1]);
    state.setup = true; persist(); go('dnes');
  },
  back: () => go(STEPS[STEPS.indexOf(current.name) - 1]),
  export: () => download(`startov-paket-${today()}.json`, 'application/json', JSON.stringify(state, null, 2)),
  import: () => document.getElementById('file').click(),
  calendar: () => download('startov-paket.ics', 'text/calendar', calendar(content.phases, state, today(), new Date().toISOString().replace(/[-:]|\.\d+/g, ''))),
  print: () => print(),
  reset() { confirming = true; render(); document.getElementById('confirm').focus(); },
  keep() { confirming = false; render(); main.querySelector('[data-do=reset]').focus(); },
  erase() { confirming = false; state = empty(); opened.clear(); persist(); go('data'); },
};
document.addEventListener('click', (e) => {
  const out = e.target.closest('a[data-track]');
  if (out) return track(out.dataset.track);
  const el = e.target.closest('[data-do],[data-open],[data-doing]');
  if (!el) return;
  if (el.dataset.do) return actions[el.dataset.do]();
  if (el.dataset.open) {
    const id = el.dataset.open;
    if (current.name === 'pechat') return;
    opened.has(id) ? opened.delete(id) : opened.add(id);
    return repaint(id);
  }
  const id = el.dataset.doing;
  if (state.items[id]?.s === 'doing') delete state.items[id]; else state.items[id] = { s: 'doing', d: null };
  persist(); repaint(id);
});
back.addEventListener('click', () => go(current.back));

main.addEventListener('input', (e) => {
  const { id, value, dataset } = e.target;
  if (id === 'name') state.name = value.trim();
  else if (dataset.note) { if (value.trim()) state.notes[dataset.note] = value; else delete state.notes[dataset.note]; } else return;
  persist();
});
main.addEventListener('change', (e) => {
  const { id, name, value, checked, dataset } = e.target;
  if (dataset.check) {
    if (current.name === 'pechat') { e.target.checked = !checked; return; }
    if (checked) state.items[dataset.check] = { s: 'done', d: today() }; else delete state.items[dataset.check];
    persist(); return repaint(dataset.check);
  }
  if (id === 'file') return readCopy(e.target.files[0]);
  if (id === 'arrival') { state.arrival = value || null; barEl.innerHTML = screens.data().bar; } else if (name === 'visa') state.visa = value;
  else if (name === 'kids') state.kids = value === 'yes';
  else return;
  persist();
  const button = barEl.querySelector('[data-do=next]');
  if (button) button.disabled = false;
});
async function readCopy(file) {
  if (!file) return;
  const found = clean(parse(await file.text().catch(() => '')), ids());
  if (found) { if (!found.setup) Object.assign(found, { visa: found.visa ?? state.visa, kids: found.kids ?? state.kids }); found.setup = found.visa !== null && found.kids !== null; state = found; persist(); }
  message = found ? 'Копието е заредено.' : 'Файлът не е копие от Стартов пакет. Избери файла, който свали от приложението.';
  render();
}

main.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('code'), agree = document.getElementById('agree'), button = e.target.querySelector('button');
  const fail = (el, t) => { document.getElementById(`${el.id}-error`).textContent = t; el.setAttribute('aria-invalid', String(!!t)); if (t) el.focus(); };
  fail(code, ''); fail(agree, '');
  if (!code.value.trim()) return fail(code, 'Въведи кода от Patreon.');
  if (!agree.checked) return fail(agree, 'Приеми условията, за да продължиш.');
  button.disabled = true;
  const result = await openWithCode(vault, code.value).catch(() => undefined);
  button.disabled = false;
  if (result === undefined) return fail(code, 'Този браузър не може да отвори приложението. Опитай с друг.');
  if (!result) { track('startov-code-wrong'); return fail(code, 'Кодът не е верен. Провери го в Patreon, може да е сменен.'); }
  content = result.places;
  save('ea-startov-key', result.key); track('startov-unlocked');
  restore(); render(); scrollTo(0, 0);
  main.querySelector('h1')?.focus();
});

// ---------- Theme ----------
const themeButton = document.getElementById('theme');
function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  themeButton.innerHTML = icon(dark ? 'sun' : 'moon');
  themeButton.setAttribute('aria-label', dark ? 'Светла тема' : 'Тъмна тема');
}
themeButton.addEventListener('click', () => {
  const to = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = to; save('ea-theme', to); paintTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  if (!load('ea-theme')) { document.documentElement.dataset.theme = e.matches ? 'dark' : 'light'; paintTheme(); }
});

// ---------- Start ----------
paintTheme();
try {
  vault = await fetch('content.json').then((r) => { if (!r.ok) throw new Error('content'); return r.json(); });
  const key = load('ea-startov-key');
  if (key) { content = await openWithKey(vault, key); if (content) restore(); else save('ea-startov-key', null); }
  addEventListener('hashchange', render);
  // Left open overnight, the day count and dates move on when the person comes back.
  let seen = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && seen !== today()) { seen = today(); if (content && current.name === 'dnes') render(); } });
  render();
} catch {
  main.innerHTML = '<div class="ea-empty"><h1 class="ea-h2">Приложението не се зареди</h1><p class="ea-lead">Провери интернета си и опитай пак.</p><a class="ea-btn ea-btn--primary" href="./">Опитай пак</a></div>';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
