export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function api(url, body) {
  let res;
  try {
    res = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('No connection. Check your internet and try again.'), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { status: res.status, data });
  return data;
}

export const tel = (p) => (/^63\d{10}$/.test(p) ? `0${p.slice(2, 5)} ${p.slice(5, 8)} ${p.slice(8)}` : `+${p}`);

// A password box with a Show button. `kind` tells password managers what to fill in.
export const passwordField = (name, label, kind, hint = '') => `<div class="field"><label for="f-${name}">${label}</label><span class="secret"><input id="f-${name}" name="${name}" type="password" autocomplete="${kind}" autocapitalize="none" maxlength="200" ${hint ? `aria-describedby="h-${name}"` : ''}><button type="button" data-peek aria-label="Show ${label.toLowerCase()}">Show</button></span>${hint ? `<small id="h-${name}">${hint}</small>` : ''}</div>`;

let timer;
export function toast(msg, bad = false) {
  let t = $('#toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    t.popover = 'manual';
    document.body.append(t);
  }
  t.className = bad ? 'bad' : '';
  t.textContent = msg;
  if (t.matches(':popover-open')) t.hidePopover();
  t.showPopover(); // top layer, so it also shows over open dialogs
  clearTimeout(timer);
  timer = setTimeout(() => t.matches(':popover-open') && t.hidePopover(), 4200);
}

// Runs a click or submit once at a time and shows any error.
export async function busy(btn, fn) {
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  try { return await fn(); } catch (e) { toast(e.message, true); } finally { if (btn) btn.disabled = false; }
}

export const hour = (h) => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`;
const utc = (d) => new Date(`${d}T00:00:00Z`);
export const day = (d, o = { weekday: 'short', month: 'short', day: 'numeric' }) => utc(d).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
export const PARTS = [['Morning', 0, 12], ['Afternoon', 12, 17], ['Evening', 17, 24]];
export const arrow = (data, label, back, off = false) => `<button type="button" class="arrow" ${data} aria-label="${label}" ${off ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg></button>`;
export const addDays = (d, n) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60e3);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} hr ago`;
  return plural(Math.round(m / 1440), 'day') + ' ago';
}
const NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function dayList(days) {
  const run = days.every((d, i) => !i || d === days[i - 1] + 1);
  if (days.length === 7) return 'every day';
  return run && days.length > 2 ? `${NAMES[days[0] - 1]}–${NAMES[days.at(-1) - 1]}` : days.map((d) => NAMES[d - 1]).join(', ');
}
export const times = (n) => (n === 2 ? 'Double' : n === 3 ? 'Triple' : `${n}×`);

const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>';
// A drop-down that stays as they left it when the page redraws itself.
const folds = new Map();
document.addEventListener('toggle', (e) => { if (e.target.matches?.('.fold')) folds.set(e.target.dataset.fold, e.target.open); }, true);
export const fold = (id, title, note, body, cls = 'slab') => `<details class="fold ${cls}" data-fold="${id}" ${folds.get(id) ? 'open' : ''}><summary><h2>${title}</h2><span class="muted">${note}</span>${CHEVRON}</summary><div class="inside">${body}</div></details>`;

export const brand = (name) => `<span class="brand">${name === 'Mahogany Row' ? '<img src="/art/logo.webp" alt="Mahogany Row" width="1100" height="602">' : `<span class="script">${esc(name)}</span>`}</span>`;
const still = matchMedia('(prefers-reduced-motion: reduce)');

export const prizeArt = (label) => `/art/${/paddle|racket/i.test(label) ? 'paddle' : /court|hour|game|play/i.test(label) ? 'trophy' : 'gift'}.webp`;

// Where players stand and how the ball flies, in % of the picture. Printed by art/shoot.cjs with the renders.
const SPOTS = [[23, 55.3], [32, 67.1], [65.7, 40.3], [76.2, 49.7]];
const COURT = [[29.9, 43.9, 30.6, 57.4], [34.8, 36.2, 35.6, 56.1], [39.8, 30.3, 40.4, 54.8], [44.8, 26.3, 45.1, 53.5], [49.8, 24.2, 49.8, 52.2], [54.6, 24.1, 54.3, 51], [59.4, 25.7, 58.8, 49.8], [63.9, 29.1, 63.2, 48.6], [68.1, 34.1, 67.5, 47.5]];
const HERO = [[29.4, 46.2, 30, 58.1], [34.4, 39.5, 35.1, 57.1], [39.5, 34.5, 40.1, 56], [44.7, 31.1, 45, 55], [49.8, 29.4, 49.8, 54], [54.8, 29.3, 54.5, 53.1], [59.7, 30.9, 59.1, 52.1], [64.3, 34, 63.7, 51.2], [68.7, 38.4, 68.1, 50.3]];
export function rally(el, hero = false) {
  const path = hero ? HERO : COURT;
  const add = (cls) => { const i = document.createElement('i'); i.className = `rally ${cls}`; el.append(i); return i; };
  const shade = add('sh');
  const ball = add('');
  const trip = [...path, ...path.slice(0, -1).reverse()];
  const frames = (x, y, extra) => trip.map((p, i) => ({ ...extra(p, i), transform: `translate(${p[x]}cqw,${p[y]}cqh) ${extra(p, i).transform || ''}` }));
  const time = { duration: 2300, iterations: still.matches ? 1 : Infinity };
  const runs = [ball.animate(frames(0, 1, (p, i) => ({ transform: `rotate(${i * 50}deg)` })), time), shade.animate(frames(2, 3, (p) => ({ opacity: 1.25 - (p[3] - p[1]) / 34 })), time)];
  if (still.matches) runs.forEach((a) => { a.pause(); a.currentTime = 560; });
}
// A court with `total` places (0 for a bare court), the last `open` of them empty. Players from index `from` on drop in.
export function scene(total, open, from = 99) {
  const use = !total ? [] : total <= 2 ? [0, 3] : total === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  const gaps = Math.min(open, use.length);
  const list = use.map((s, i) => ({ s, i, gap: i >= use.length - gaps, pos: `--x:${SPOTS[s][0]}%;--y:${SPOTS[s][1]}%` }));
  return `<div class="scene" aria-hidden="true"><img src="/art/court.webp" alt="">${list.filter((p) => p.gap).map((p) => `<span class="gap" style="${p.pos}"></span>`).join('')}${
    list.filter((p) => !p.gap).sort((a, b) => SPOTS[a.s][1] - SPOTS[b.s][1]).map((p) => `<img class="pl ${p.i >= from ? 'drop' : ''}" src="/art/p${p.s + 1}.webp" alt="" style="${p.pos}">`).join('')}</div>`;
}

export function stampHalves(info, pos, fresh = 0, wait = 0) {
  const prizes = new Map(info.rewards.map((r) => [r.at, r]));
  const top = Math.ceil(info.card_size / 2);
  const cols = top <= 6 ? Math.max(3, top) : top <= 8 ? 4 : 5;
  let k = 0;
  const well = (n) => {
    const on = n <= pos;
    const isNew = on && n > pos - fresh;
    const prize = prizes.get(n);
    const art = prize ? prizeArt(prize.label) : '/art/ball-s.webp';
    return `<li class="well ${prize ? 'prize' : ''} ${isNew ? 'new' : ''}" ${isNew ? `style="--d:${(wait + .1 + k++ * .3).toFixed(2)}s"` : ''}>${on || prize ? `<img src="${art}" alt="" class="${on ? '' : 'ghost'}">` : ''}<span class="sr">Stamp ${n}${on ? ', collected' : ''}${prize ? `, ${esc(prize.label)}` : ''}</span></li>`;
  };
  const run = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => well(a + i)).join('');
  return `<div style="--n:${cols}"><ul class="half far">${run(1, top)}</ul><div class="net" aria-hidden="true"></div><ul class="half near">${run(top + 1, info.card_size)}</ul></div>`;
}

export function pellets(from) {
  if (still.matches) return;
  const box = from.getBoundingClientRect();
  for (let i = 0; i < 34; i++) {
    const p = document.createElement('i');
    const size = 9 + Math.random() * 13;
    p.className = 'pellet';
    p.style.cssText = `left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px;width:${size}px;height:${size}px;background:${['#bdd743', '#f3e4d5', '#6d8f63', '#9a5a3c'][i % 4]}`;
    document.body.append(p);
    const a = Math.random() * Math.PI * 2;
    const r = 70 + Math.random() * 170;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r - 120;
    p.animate([{ transform: 'scale(.2)' }, { transform: `translate(${x}px,${y}px) scale(1.1)`, easing: 'cubic-bezier(.5,0,.9,.6)', offset: .4 }, { transform: `translate(${x * 1.25}px,${innerHeight}px) rotate(300deg)` }], { duration: 1500 + Math.random() * 700, easing: 'cubic-bezier(.1,.8,.4,1)' }).finished.then(() => p.remove(), () => p.remove());
  }
}

// A month that pops up. Tapping a day closes it and passes the day on.
export function calendar(value, today, done, { title = 'Go to a date', min = '', max = '9999' } = {}) {
  let month = value.slice(0, 8) + '01';
  const d = dialog(`<div class="month">${arrow('data-turn="-1"', 'Previous month', true)}<h2 aria-live="polite"></h2>${arrow('data-turn="1"', 'Next month', false)}</div>
    <div class="names" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n) => `<span>${n}</span>`).join('')}</div><div class="grid" role="group"></div>
    <div class="actions"><button type="button" class="btn small" data-bye>Close</button><button type="button" class="btn go small" data-date="${today}" ${today < min || today > max ? 'disabled' : ''}>Today</button></div>`, null, 'cal');
  d.setAttribute('aria-label', title);
  const bye = () => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return d.close(); d.classList.add('bye'); setTimeout(() => d.close(), 190); };
  const draw = (way = '') => {
    const lead = (utc(month).getUTCDay() + 6) % 7;
    const last = addDays(turn(month, 1), -1);
    const cells = Math.ceil((lead + Number(last.slice(8))) / 7) * 7;
    $('h2', d).textContent = day(month, { month: 'long', year: 'numeric' });
    const grid = $('.grid', d);
    grid.className = 'grid';
    grid.innerHTML = Array.from({ length: cells }, (_, i) => addDays(month, i - lead)).map((x) => `<button type="button" data-date="${x}" class="${x.slice(0, 7) === month.slice(0, 7) ? '' : 'out'} ${x === today ? 'now' : ''}" aria-pressed="${x === value}" aria-label="${day(x, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}${x === today ? ', today' : ''}" ${x < min || x > max ? 'disabled' : ''}>${Number(x.slice(8))}</button>`).join('');
    if (way) { void grid.offsetWidth; grid.classList.add(way); }
  };
  const turn = (m, n) => { const x = utc(m); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
  const flip = (n) => { month = turn(month, n); draw(n > 0 ? 'later' : 'earlier'); };
  d.addEventListener('cancel', (e) => { e.preventDefault(); bye(); });
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.turn) flip(Number(b.dataset.turn));
    else if (b.dataset.date) { bye(); done(b.dataset.date); } else if ('bye' in b.dataset) bye();
  });
  d.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step || !e.target.closest('.grid')) return;
    e.preventDefault();
    const to = addDays(e.target.dataset.date, step);
    if (to < min || to > max) return;
    if (to.slice(0, 7) !== month.slice(0, 7)) flip(to > month ? 1 : -1);
    $(`.grid [data-date="${to}"]`, d).focus();
  });
  let x0; // swipe sideways to change month
  $('.grid', d).addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  $('.grid', d).addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) flip(dx < 0 ? 1 : -1); }, { passive: true });
  draw();
  $(`.grid [data-date="${value}"]`, d)?.focus();
  return d;
}
export const dateButton = (value, label, attrs = '') => `<button type="button" class="datebtn" ${attrs} aria-label="${label}, ${day(value, { month: 'long', day: 'numeric', year: 'numeric' })}"><span>${day(value, { month: 'short', day: 'numeric', year: 'numeric' })}</span><img src="/art/calendar.webp" alt=""></button>`;

// A date inside a form: a hidden box plus the button that opens the pop-up calendar.
export const dateField = (name, label, value) => `<div class="field"><span>${label}</span><input type="hidden" name="${name}" value="${value}">${dateButton(value, label, `data-datefor="${name}" data-label="${label}"`)}</div>`;
export function wireDates(form, today, min = today) {
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-datefor]');
    if (!b) return;
    const box = form.elements[b.dataset.datefor];
    calendar(box.value, today, (to) => {
      box.value = to;
      b.outerHTML = dateButton(to, b.dataset.label, `data-datefor="${box.name}" data-label="${b.dataset.label}"`);
      $(`[data-datefor=${box.name}]`, form).focus();
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }, { title: b.dataset.label, min });
  });
}

// Every drop-down gets a clay list. The real <select> stays behind it, so forms and code keep using it as usual.
function clayList(sel) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pick';
  btn.innerHTML = `<span></span>${CHEVRON}`;
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.setAttribute('aria-expanded', 'false');
  const name = sel.closest('label')?.querySelector('span')?.textContent || sel.getAttribute('aria-label') || '';
  sel.before(btn);
  sel.classList.add('sr');
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  const sync = () => {
    const text = sel.selectedOptions[0]?.textContent ?? 'None open';
    btn.firstChild.textContent = text;
    btn.setAttribute('aria-label', `${name}: ${text}`);
    btn.disabled = sel.disabled || !sel.options.length;
  };
  sync();
  new MutationObserver(sync).observe(sel, { childList: true, attributes: true, attributeFilter: ['disabled'] });
  sel.addEventListener('change', sync);
  sel.addEventListener('focus', () => btn.focus());
  sel.form?.addEventListener('reset', () => setTimeout(sync));
  let list;
  let wasOpen = false; // a tap on the box closes an open list by itself, so it mustn't open it again
  const open = () => {
    const pop = list = document.createElement('div');
    pop.className = 'options';
    pop.popover = 'auto';
    pop.setAttribute('role', 'listbox');
    pop.setAttribute('aria-label', name);
    pop.innerHTML = [...sel.options].map((o, i) => `<button type="button" role="option" tabindex="-1" data-n="${i}" aria-selected="${o.selected}" ${o.disabled ? 'disabled' : ''}>${esc(o.textContent)}</button>`).join('');
    (sel.closest('dialog') || document.body).append(pop);
    const place = () => {
      const b = btn.getBoundingClientRect();
      const under = innerHeight - b.bottom - 20;
      const over = b.top - 20;
      const up = under < Math.min(pop.scrollHeight + 4, 250) && over > under;
      pop.classList.toggle('up', up);
      pop.style.cssText = `min-width:${b.width}px;max-height:${Math.min(334, up ? over : under)}px;${up ? `bottom:${innerHeight - b.top + 8}px` : `top:${b.bottom + 8}px`}`;
      pop.style.left = `${Math.max(12, Math.min(b.left, innerWidth - pop.offsetWidth - 12))}px`;
    };
    const follow = (e) => { if (!pop.contains(e.target)) place(); };
    const pick = (o) => {
      const changed = sel.selectedIndex !== Number(o.dataset.n);
      sel.selectedIndex = Number(o.dataset.n);
      pop.hidePopover();
      btn.focus({ preventScroll: true });
      if (changed) for (const t of ['input', 'change']) sel.dispatchEvent(new Event(t, { bubbles: true }));
    };
    pop.addEventListener('click', (e) => { e.stopPropagation(); const o = e.target.closest('[data-n]'); if (o) pick(o); });
    let typed = '';
    let typedAt = 0;
    pop.addEventListener('keydown', (e) => {
      const all = $$('[data-n]:not(:disabled)', pop);
      const at = all.indexOf(document.activeElement);
      let to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1, PageDown: at + 5, PageUp: at - 5 }[e.key];
      if (e.key === 'Tab') { pop.hidePopover(); btn.focus(); return; }
      if (to === undefined && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey) {
        typed = e.timeStamp - typedAt > 800 ? e.key.toLowerCase() : typed + e.key.toLowerCase();
        typedAt = e.timeStamp;
        const hit = all.findIndex((o) => o.textContent.toLowerCase().startsWith(typed));
        if (hit >= 0) to = hit;
      }
      if (to === undefined) return;
      e.preventDefault();
      all[Math.max(0, Math.min(all.length - 1, to))].focus();
    });
    pop.addEventListener('toggle', (e) => {
      if (e.newState === 'open') return;
      btn.setAttribute('aria-expanded', 'false');
      removeEventListener('scroll', follow, true);
      removeEventListener('resize', place);
      if (list === pop) list = null;
      setTimeout(() => pop.remove(), 220);
    });
    pop.showPopover();
    place();
    btn.setAttribute('aria-expanded', 'true');
    addEventListener('scroll', follow, true);
    addEventListener('resize', place);
    const on = $('[aria-selected=true]', pop) || $('[data-n]', pop);
    pop.scrollTop = on.offsetTop - pop.clientHeight / 2 + on.offsetHeight / 2;
    on.focus({ preventScroll: true });
  };
  btn.addEventListener('pointerdown', () => { wasOpen = Boolean(list?.matches(':popover-open')); });
  btn.addEventListener('click', () => { if (!wasOpen) open(); wasOpen = false; });
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } });
}
const dress = (el) => { for (const s of el.matches?.('select') ? [el] : el.querySelectorAll?.('select') ?? []) if (!s.classList.contains('sr')) clayList(s); };
new MutationObserver((all) => { for (const m of all) m.addedNodes.forEach(dress); }).observe(document.documentElement, { childList: true, subtree: true });

export function dialog(html, onSubmit, cls = '') {
  const d = document.createElement('dialog');
  d.className = cls;
  d.innerHTML = `<form method="dialog">${html}</form>`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close();
    const peek = e.target.closest('[data-peek]');
    if (peek) {
      const box = peek.previousElementSibling;
      const hidden = box.type === 'password';
      box.type = hidden ? 'text' : 'password';
      peek.textContent = hidden ? 'Hide' : 'Show';
      peek.setAttribute('aria-label', peek.getAttribute('aria-label').replace(/^\w+/, peek.textContent));
    }
  });
  $('form', d).addEventListener('submit', (e) => {
    e.preventDefault();
    busy($('[type=submit]', d), async () => {
      if ((await onSubmit?.(new FormData(e.target), d)) !== false) d.close();
    });
  });
  d.showModal();
  return d;
}
