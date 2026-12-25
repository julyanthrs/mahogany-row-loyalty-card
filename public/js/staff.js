import { avatar } from './looks.js';
import { group, dashboard, ownerClicks } from './owner.js';
import { settings, settingsClicks, unsaved, discard } from './settings.js';
import { $, $$, api, esc, toast, busy, hour, day, addDays, PARTS, arrow, calendar, dateButton, dateField, wireDates, fold, ago, times, plural, brand, prizeArt, stampHalves, pellets, tel, dialog } from './ui.js';

const app = $('#app');
export let session;
let tab;
let member;
let bookFor; // the player whose court is being picked on the Bookings page
let sheetDate;
let sheet; // the day of bookings on screen
let sheetPart; // on phones: which part of the day shows

const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const TABS = [
  ['counter', 'Counter', '<path d="M4 8.500V6a2 2 0 0 1 2-2h2.500M15.500 4H18a2 2 0 0 1 2 2v2.500M20 15.500V18a2 2 0 0 1-2 2h-2.500M8.500 20H6a2 2 0 0 1-2-2v-2.500"/><circle cx="12" cy="12" r="3.600"/>'],
  ['bookings', 'Bookings', '<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10.500h16M8.500 3v4M15.500 3v4"/>'],
  ['group', 'Group', '<path d="M20 11.500a7.500 7.500 0 0 1-11 6.600L4 19.500l1.400-4.600A7.500 7.500 0 1 1 20 11.500Z"/><path d="M9 11.500h.01M12.500 11.500h.01M16 11.500h.01"/>', true],
  ['dashboard', 'Reports', '<path d="M5 20v-6M12 20V5M19 20v-9"/>', true],
  ['settings', 'Settings', '<path d="M4 7.500h9M18.500 7.500H20M4 16.500h1.500M11 16.500h9"/><circle cx="15.800" cy="7.500" r="2.500"/><circle cx="8.200" cy="16.500" r="2.500"/>'],
];
const myTabs = () => TABS.filter((t) => !t[3] || session.role === 'owner');

export async function start() {
  session = await api('/api/staff/session');
  if (!session.ready) return location.replace('/setup');
  stopCam();
  document.title = `${session.business_name} counter`;
  if (!session.role) return login();
  if (idleFor() > session.lock_minutes * 60e3 && session.lock_minutes) return lock();
  stillHere(true);
  const tabs = myTabs();
  app.innerHTML = `<div class="shell"><div class="bar slab dark">${brand(session.business_name)}<nav class="tabs" aria-label="Main"><div class="slab" style="--i:0;--tabs:${tabs.length}"><span class="roller" aria-hidden="true"><i></i></span>${tabs.map(([k, l, d]) => `<button data-tab="${k}">${icon(d)}${l}</button>`).join('')}</div></nav><div class="whoami"><span>${esc(session.who)}</span><button class="linkish out" data-do="logout">Log out</button></div></div><main id="view"></main></div>`;
  const want = location.hash.slice(1);
  await show(tabs.some((t) => t[0] === want) ? want : 'counter');
}
function login(note = '') {
  app.innerHTML = `<main class="gate on-dark">${brand(session.business_name)}<div class="slab box">${note ? `<p>${note}</p>` : ''}<form><label class="field"><span>Your PIN or owner password</span><input type="password" name="secret" autocomplete="current-password" required autofocus></label><button class="btn go wide">Log in</button></form></div></main>`;
  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    busy($('button', e.target), async () => { await api('/api/staff/login', { secret: e.target.secret.value, device: localStorage.getItem('device') || '' }); stillHere(true); await start(); });
  });
}
// With auto-lock on, a counter nobody has touched for a while asks for a PIN again.
const idleFor = () => Date.now() - Number(localStorage.getItem('staff-touch') || Date.now());
let touchedAt = 0;
function stillHere(now) {
  if (now !== true && Date.now() - touchedAt < 5e3) return;
  touchedAt = Date.now();
  localStorage.setItem('staff-touch', touchedAt);
}
for (const e of ['pointerdown', 'keydown']) addEventListener(e, stillHere, { passive: true });
async function lock() {
  discard();
  $$('dialog[open]').forEach((d) => d.close());
  stopCam();
  await api('/api/staff/logout', {}).catch(() => {});
  localStorage.removeItem('staff-touch');
  session.role = null;
  login('Locked because nobody was using it. Enter your PIN to carry on.');
}
const views = { counter, bookings, group, dashboard, settings };
export async function show(name) {
  if (unsaved() && tab === 'settings') {
    dialog('<h2>Leave without saving?</h2><p>Your changes in Settings haven’t been saved yet.</p><div class="actions"><button type="button" class="btn go" data-close>Keep editing</button><button type="submit" class="btn warn">Leave</button></div>', async () => { discard(); await show(name); });
    return;
  }
  const moved = tab !== name;
  tab = name;
  stopCam();
  history.replaceState(null, '', `#${name}`);
  $$('[data-tab]').forEach((b) => (b.dataset.tab === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('nav.tabs > div').style.setProperty('--i', myTabs().findIndex((t) => t[0] === name));
  await views[name]();
  if (moved) scrollTo(0, 0);
}
export const view = () => tab;

// ---- Counter ----
const SCAN = '<button class="btn go wide" data-do="scan"><img src="/art/ball-s.webp" alt="">Scan a card</button>';
let stream;
let scanning = 0;
function stopCam() {
  scanning++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}
async function counter() {
  member = null;
  $('#view').innerHTML = `<div class="counter"><div class="stack">
      <section class="slab box"><div id="cam">${SCAN}</div>
        <label class="field"><span>Or find a player</span><input type="search" id="q" autocomplete="off" placeholder="Name, number or code"></label>
        <ul class="people" id="found" aria-live="polite" hidden></ul></section>
      <button class="btn wide newcard" data-do="newcard"><img src="/art/newcard.webp" alt=""><span>Make a new card<small>For someone joining at the counter</small></span></button>
      <div id="recent"></div></div>
    <div class="stack"><div id="member" aria-live="polite"></div><div id="oncourt"></div></div></div>`;
  drawMember();
  let wait;
  $('#q').addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => find().catch((e) => toast(e.message, true)), 180); });
  await Promise.all([recent(), onCourt()]);
}
const personRow = (m, attrs = `data-open="${m.id}"`, end = `${m.pos}/${session.card_size}`) => `<li><button type="button" ${attrs}><span class="face-s">${avatar(m.look)}</span><span class="grow"><b>${esc(m.name)}</b><small>${esc(tel(m.phone))}</small></span><span class="num">${end}</span></button></li>`;
async function find() {
  const q = $('#q').value.trim();
  const list = $('#found');
  if (!q) { list.hidden = true; list.innerHTML = ''; return; }
  const rows = await api(`/api/staff/members?q=${encodeURIComponent(q)}`);
  if ($('#q')?.value.trim() !== q) return;
  list.hidden = false;
  list.innerHTML = rows.map((m) => personRow(m)).join('') || '<li class="muted">No card matches that.</li>';
}
async function recent() {
  const rows = await api('/api/staff/members');
  const el = $('#recent');
  if (el) el.innerHTML = fold('recent', 'Recent players', rows.length || 'None yet', rows.length ? `<ul class="people">${rows.map((m) => personRow(m)).join('')}</ul>` : '<p class="muted">Print the poster from Settings so customers can join.</p>', 'slab tinted');
}
// Every court this hour and the next one: who is on it, whether they came, and which are free.
let courtHour = 0; // phones show one hour at a time
async function onCourt() {
  const s = await api('/api/staff/bookings');
  if (tab !== 'counter' || !$('#oncourt')) return;
  sheet = s;
  drawCourts();
}
function drawCourts() {
  const s = sheet;
  const from = Math.max(s.now.hour, s.open_hour);
  const hours = [from, from + 1].filter((h) => h < s.close_hour);
  if (courtHour >= hours.length) courtHour = 0;
  const label = (h) => (h === s.now.hour ? 'Now' : h === from ? 'First up' : 'Next');
  const court = (c, h) => {
    const b = s.bookings.find((x) => x.court === c && x.hour === h);
    const no = `<span class="courtno"><span class="sr">Court </span>${c}</span>`;
    if (!b) return `<li class="spot open"><button data-free="${c}-${h}" aria-label="Court ${c} is open at ${hour(h)}. Book it">${no}<span class="grow">Open</span><span class="plus" aria-hidden="true">+</span></button></li>`;
    if (b.block) return `<li class="spot closed"><button data-booking="${b.id}">${no}<span class="grow"><b>Closed</b><small>${esc(b.name)}</small></span></button></li>`;
    return `<li class="spot ${b.member_id ? 'card' : 'guest'} ${b.arrived_at ? 'here' : ''}"><button class="person" ${b.member_id ? `data-open="${b.member_id}"` : `data-booking="${b.id}"`} aria-label="Court ${c}, ${esc(b.name)}, ${b.member_id ? 'open their card' : 'walk-in'}">${no}<span class="face-s">${b.look ? avatar(b.look) : '<img src="/art/ball-s.webp" alt="">'}</span><span class="grow"><b>${esc(b.name)}</b><small>${b.member_id ? 'Has a card' : 'Walk-in'}</small></span></button>
      <button class="tick" data-arrived="${b.id}" aria-pressed="${Boolean(b.arrived_at)}" aria-label="${esc(b.name)} ${b.arrived_at ? 'is here' : 'has arrived'}">${b.arrived_at ? `${CHECK}Here` : 'Arrived?'}</button></li>`;
  };
  const games = (h) => s.bookings.filter((b) => b.hour === h && !b.block);
  const count = (h) => { const g = games(h); return g.length ? `${g.filter((b) => b.arrived_at).length} of ${g.length} here` : 'No games'; };
  const block = (h, i) => `<div class="hourbox ${h === s.now.hour ? 'now' : ''} ${i === courtHour ? '' : 'offhour'}"><h3><span class="when">${label(h)}</span>${hour(h)}<small>${count(h)}</small></h3><ul>${span(1, s.courts + 1).map((c) => court(c, h)).join('')}</ul></div>`;
  const html = `<section class="slab box oncourt"><div class="ochead"><h2>On court</h2>${hours.length ? '<ul class="legend" aria-label="Colors"><li class="k-has">Has a card</li><li class="k-guest">Walk-in</li><li class="k-here">Here</li></ul>' : ''}</div>
    ${hours.length > 1 ? `<div class="seg parts" role="group" aria-label="Hour">${hours.map((h, i) => `<button data-courthour="${i}" aria-pressed="${i === courtHour}">${label(h)}, ${hour(h)}<small>${count(h)}</small></button>`).join('')}</div>` : ''}
    ${hours.length ? `<div class="hours">${hours.map(block).join('')}</div>` : '<p class="muted">That’s all for today.</p>'}</section>`;
  const el = $('#oncourt');
  if (el.dataset.was !== html) { el.innerHTML = html; el.dataset.was = html; }
}
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.500l5 5L19.500 7"/></svg>';
function drawMember(fresh = 0) {
  const el = $('#member');
  if (!el) return;
  el.hidden = !member;
  if (!member) { el.innerHTML = ''; return; }
  const m = member;
  const list = (rows) => `<ul>${rows.map(([a, b]) => `<li><span>${a}</span><b>${b}</b></li>`).join('')}</ul>`;
  const past = (at) => new Date(at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  el.innerHTML = `<div class="slab dark box member"><div class="who"><span class="face-s">${avatar(m.look)}</span><div><h2>${esc(m.name)}</h2><p class="muted">${esc(tel(m.phone))}<br>${m.last ? `Last visit ${ago(m.last.at)}` : 'No visits yet'}</p></div><button class="x" data-do="closecard" aria-label="Close this card">×</button></div>
    ${m.card.rewards.map((r) => `<div class="give"><img src="${prizeArt(r.label)}" alt=""><span>${esc(r.label)}</span><button class="btn small" data-redeem="${r.id}" data-label="${esc(r.label)}">Use reward</button></div>`).join('')}
    <div><p class="count"><b>${m.card.pos} of ${m.card.size}</b> ${m.card.next ? `${plural(m.card.next.left, 'more stamp')} to ${esc(m.card.next.label.toLowerCase())}` : 'Card complete'}</p><div class="stampcourt">${stampHalves(session, m.card.pos, fresh)}</div></div>
    <button class="btn go wide stampbtn" data-do="stamp"><img src="/art/ball-s.webp" alt="">${m.next_stamps > 1 ? `Add ${m.next_stamps} stamps (${times(m.next_stamps).toLowerCase()} time)` : 'Add stamp'}</button>
    ${m.can_undo ? '<button class="btn deep small" data-do="undo">Undo last stamp</button>' : ''}
    ${fold('games', 'Games and visits', plural(m.card.visits, 'visit'), `<h3>Coming up</h3>${m.games.length ? list(m.games.map((g) => [`${day(g.date)}, ${hour(g.hour)}`, `Court ${g.court}`])) : '<p class="muted">No games booked.</p>'}<h3>Last visits</h3>${m.history.length ? list(m.history.map((v) => [past(v.at), `+${v.stamps}`])) : '<p class="muted">None yet.</p>'}`, '')}
    <div class="tools"><button class="btn deep small" data-do="bookfor">Book a court</button>${session.can.edit ? '<button class="btn deep small" data-do="edit">Edit details</button>' : ''}${session.can.reset ? '<button class="btn deep small" data-do="reset">Forgot password</button>' : ''}${session.role === 'owner' ? '<button class="btn deep small out" data-do="delete">Delete card</button>' : ''}</div></div>`;
}
export async function openMember(url) {
  member = await api(url);
  if (tab !== 'counter') { const m = member; await show('counter'); member = m; }
  const one = matchMedia('(max-width: 700px)').matches;
  const list = $('[data-fold=recent]');
  if (one && list?.open) { list.classList.add('snap'); list.open = false; } // so the card isn't pushed down by the list
  if (one && $('#q').value) { $('#q').value = ''; find(); }
  drawMember();
  if (one) $('#member').scrollIntoView({ behavior: 'smooth' });
}
const setMember = (m) => { member = m; drawMember(); };
async function scan() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('The camera only works on a secure (https) address. Search by name instead.');
  const run = ++scanning;
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { throw new Error('The camera is blocked or missing. Allow it in the browser, or search by name.'); }
  if (run !== scanning || !$('#cam')) return s.getTracks().forEach((t) => t.stop());
  stream = s;
  $('#cam').innerHTML = '<div class="cam"><video playsinline muted></video></div><button class="btn wide" data-do="stopscan" style="margin-top:10px">Stop camera</button>';
  const v = $('#cam video');
  v.srcObject = s;
  await v.play();
  const c = document.createElement('canvas');
  const x = c.getContext('2d', { willReadFrequently: true });
  let last = '';
  let lastAt = 0;
  const tick = async () => {
    if (run !== scanning) return;
    if (v.videoWidth) {
      const k = Math.min(1, 640 / v.videoWidth);
      c.width = v.videoWidth * k; c.height = v.videoHeight * k;
      x.drawImage(v, 0, 0, c.width, c.height);
      const hit = window.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
      if (hit?.data && (hit.data !== last || Date.now() - lastAt > 4000)) {
        last = hit.data; lastAt = Date.now();
        try {
          if (!/^[A-Z2-9]{10}$/.test(hit.data)) throw new Error('That QR code isn’t one of our cards.');
          await openMember(`/api/staff/code/${hit.data}`);
          navigator.vibrate?.(60);
        } catch (e) { toast(e.message, true); }
      }
    }
    setTimeout(tick, 160);
  };
  tick();
}
const resetCam = () => { stopCam(); if ($('#cam')) $('#cam').innerHTML = SCAN; };
async function stamp(force) {
  try {
    const r = await api(`/api/staff/members/${member.id}/stamp`, { force });
    member = r.member;
    toast(r.result.earned.length ? `Reward earned: ${r.result.earned.join(' and ')}` : `${plural(r.result.stamps, 'stamp')} added`);
    drawMember(Math.min(r.result.stamps, member.card.pos));
    if (r.result.earned.length) setTimeout(() => $('.well.new') && pellets($('.well.new')), 700);
    await Promise.all([recent(), onCourt()]);
  } catch (e) {
    if (!(e.data?.cooldown && session.role === 'owner')) throw e;
    dialog(`<h2>Stamp again?</h2><p>${esc(e.message)}</p><div class="actions"><button type="button" class="btn" data-close>Leave it</button><button type="submit" class="btn go">Stamp anyway</button></div>`, () => stamp(true));
  }
}
const details = (m) => `<label class="field"><span>Name</span><input name="name" maxlength="60" autocomplete="off" value="${esc(m?.name)}" required ${m ? '' : 'autofocus'}></label><label class="field"><span>Mobile number</span><input name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="0917 123 4567" value="${m ? esc(tel(m.phone)) : ''}" required></label>`;
function newCard() {
  dialog(`<h2>Make a new card</h2>${details()}<label class="check"><input type="checkbox" name="consent" required><span>They agree that ${esc(session.business_name)} keeps their name, number and visits to run this card.</span></label>
    <div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Make card</button></div>`, async (f) => {
    const m = await api('/api/staff/members', { name: f.get('name'), phone: f.get('phone'), consent: f.has('consent') });
    await openMember(`/api/staff/members/${m.id}`);
    recent().catch(() => {});
    await showCode(m, `${esc(m.name)}’s card is ready`);
  });
}
async function showCode({ id, name }, title = `Scan with ${esc(name)}’s phone`) {
  const { qr } = await api(`/api/staff/members/${id}/reset`, {});
  dialog(`<h2>${title}</h2><img class="code" src="${qr}" alt="QR code to choose a password"><p class="muted">They scan this with their own phone and choose a password. It works once, for 15 minutes.</p><button type="button" class="btn go" data-close>Done</button>`);
}

// ---- Bookings ----
const redraw = () => (tab === 'counter' ? onCourt() : bookings()); // these pop-ups open from both pages
async function bookings() {
  const want = sheetDate;
  const s = await api(`/api/staff/bookings${want ? `?date=${want}` : ''}`);
  if (want !== sheetDate || tab !== 'bookings') return; // they already moved on
  sheet = s;
  sheetDate = s.date;
  const today = s.date === s.now.date;
  const slots = s.courts * (s.close_hour - s.open_hour);
  const gone = (h) => s.date < s.now.date || (today && h < s.now.hour);
  const at = new Map(s.bookings.map((b) => [`${b.court}-${b.hour}`, b]));
  const games = s.bookings.filter((b) => !b.block);
  const courts = Array.from({ length: s.courts }, (_, i) => i + 1);
  const cell = (c, h, past) => {
    const b = at.get(`${c}-${h}`);
    if (!b) return `<td><button class="free" data-free="${c}-${h}" ${past ? 'disabled' : ''} aria-label="${past ? `Court ${c}, ${hour(h)}, not used` : `Book court ${c}, ${hour(h)}`}">${past ? '' : '+'}</button></td>`;
    if (b.block) return `<td><button class="shut ${past ? 'past' : ''}" data-booking="${b.id}" aria-label="Court ${c}, ${hour(h)}, closed: ${esc(b.name)}"><b>Closed</b><span>${esc(b.name)}</span></button></td>`;
    const [first, ...rest] = b.name.split(' ');
    return `<td><button class="has ${b.member_id ? '' : 'guest'} ${past ? 'past' : ''} ${b.arrived_at ? 'here' : ''}" data-booking="${b.id}" aria-label="${esc(b.name)}, court ${c}, ${hour(h)}${b.member_id ? '' : ', walk-in'}${b.arrived_at ? ', arrived' : ''}"><span class="face-s">${b.look ? avatar(b.look) : '<img src="/art/ball-s.webp" alt="">'}</span><span class="who-in"><b>${esc(first)}</b> <span class="last">${esc(rest.join(' '))}</span>${rest.length ? `<span class="initial">${esc(rest.at(-1)[0])}.</span>` : ''}</span></button></td>`;
  };
  const parts = PARTS.map(([name, a, z]) => ({ name, from: Math.max(a, s.open_hour), to: Math.min(z, s.close_hour) })).filter((p) => p.from < p.to)
    .map((p) => ({ ...p, booked: games.filter((b) => b.hour >= p.from && b.hour < p.to).length, all: s.courts * (p.to - p.from) }));
  const showing = parts.find((p) => p.name === sheetPart) || (today && parts.find((p) => s.now.hour < p.to)) || parts[0];
  const body = (p) => `<tbody data-in="${p.name}" class="${p === showing ? '' : 'offpart'}"><tr class="part"><th scope="colgroup" colspan="${s.courts + 1}"><span>${p.name}<small>${p.booked} of ${p.all} booked</small></span></th></tr>${Array.from({ length: p.to - p.from }, (_, i) => {
    const h = p.from + i;
    return `<tr class="${today && h === s.now.hour ? 'now' : ''} ${courts.some((c) => at.has(`${c}-${h}`)) ? '' : 'lean'}"><th scope="row"><span>${hour(h)}</span></th>${courts.map((c) => cell(c, h, gone(h))).join('')}</tr>`;
  }).join('')}</tbody>`;
  const dayKey = ({ date: d, booked }) => `<button class="day" data-goto="${d}" aria-pressed="${d === s.date}" aria-label="${day(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${booked} of ${slots} booked"><small>${d === s.now.date ? 'Today' : day(d, { weekday: 'short' })}</small><b>${day(d, { day: 'numeric' })}</b><span class="full" style="--f:${Math.min(100, Math.round(booked / slots * 100))}%"></span></button>`;
  const open = Array.from({ length: s.close_hour - s.open_hour }, (_, i) => s.open_hour + i).filter((h) => !gone(h)).reduce((n, h) => n + courts.filter((c) => !at.has(`${c}-${h}`)).length, 0);
  const left = $('.table')?.scrollLeft || 0;
  $('#view').innerHTML = `<div class="stack">${bookFor ? `<section class="slab picking"><span class="face-s">${avatar(bookFor.look)}</span><p><b>Booking for ${esc(bookFor.name)}</b><br>Tap an open time.</p><button class="btn small" data-do="stopfor">Stop</button></section>` : ''}
    <section class="slab daybar">
      <div class="month">${arrow('data-shift="-7"', 'Previous week', true)}<h1>${day(s.date, { weekday: 'long', month: 'long', day: 'numeric' })}</h1>${arrow('data-shift="7"', 'Next week', false)}</div>
      <div class="jump"><button class="btn small" data-goto="${s.now.date}" ${today ? 'disabled' : ''}>Today</button>${dateButton(s.date, 'Go to a date', 'data-do="calendar"')}</div>
      <div class="week" role="group" aria-label="Day">${s.week.map(dayKey).join('')}</div></section>
    <section class="slab sheetbox"><div class="tally"><p><span><b>${games.length}</b>booked</span><span><b>${open}</b>${today ? 'still open' : 'open'}</span></p>${s.date >= s.now.date && session.can.close ? '<button class="btn small" data-do="close">Close courts</button>' : ''}
      <ul aria-label="Colors"><li class="k-has">Has a card</li><li class="k-guest">Walk-in</li><li class="k-free">Open</li>${s.bookings.some((b) => b.block) ? '<li class="k-shut">Closed</li>' : ''}</ul></div>
      <div class="seg parts" role="group" aria-label="Part of the day">${parts.map((p) => `<button data-sheetpart="${p.name}" aria-pressed="${p === showing}">${p.name}<small>${p.booked} booked</small></button>`).join('')}</div>
      <div class="table"><table class="sheet" style="--n:${s.courts}"><thead><tr><td></td>${courts.map((c) => `<th scope="col">Court ${c}</th>`).join('')}</tr></thead>${parts.map(body).join('')}</table></div></section></div>`;
  $('.table').scrollLeft = left;
}
function goTo(date, focus) {
  sheetDate = date;
  sheetPart = undefined;
  busy(null, async () => { await bookings(); if (focus) $(focus)?.focus({ preventScroll: true }); });
}
const LONG = { weekday: 'long', month: 'long', day: 'numeric' };
const whenLine = (c, h) => `<p class="muted">${day(sheet.date, LONG)}<br>${hour(h)} to ${hour(h + 1)}, Court ${c}</p>`;
const hourOptions = (list, sel) => list.map((h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${hour(h)}</option>`).join('');
const span = (a, b) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

// Books for someone with a card, or for any name typed in.
function newBooking(c, h) {
  const { date, bookings: taken, close_hour: end } = sheet;
  let max = 1;
  while (max < 6 && h + max < end && !taken.some((b) => b.court === c && b.hour === h + max)) max++;
  let who = bookFor;
  const d = dialog(`<div><h2>Book court ${c}</h2><p class="muted">${day(date, LONG)}, ${hour(h)}</p></div><div class="field" id="pick"></div>
    ${max > 1 ? `<label class="field"><span>How long?</span><select name="hours">${span(1, max + 1).map((n) => `<option value="${n}">${plural(n, 'hour')}, until ${hour(h + n)}</option>`).join('')}</select></label>` : ''}
    <div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Book court ${c}</button></div>${session.can.close ? '<button type="button" class="linkish" data-shut>Close this court instead</button>' : ''}`,
  async (f) => {
    let done;
    try {
      await api('/api/staff/bookings', { court: c, hour: h, date, hours: Number(f.get('hours') || 1), ...(who ? { member_id: who.id } : { name: f.get('name') }) });
      done = `Booked for ${who ? who.name : f.get('name')}.`;
      bookFor = null;
    } finally { await redraw(); }
    toast(done);
  });
  const box = $('#pick', d);
  const draw = () => {
    box.innerHTML = who ? `<span>Player</span><div class="chosenone"><span class="face-s">${avatar(who.look)}</span><b>${esc(who.name)}</b><button type="button" class="linkish" data-other>Change</button></div>`
      : '<label for="who">Name</label><input id="who" name="name" maxlength="60" autocomplete="off" placeholder="Name or mobile number" required><ul class="people" hidden></ul><small>Pick a player to use their card, or type any name for a walk-in.</small>';
    if (!who) $('#who', d).focus();
  };
  let wait;
  box.addEventListener('input', () => {
    clearTimeout(wait);
    wait = setTimeout(async () => {
      const q = $('#who', d)?.value.trim();
      const rows = q?.length > 1 ? (await api(`/api/staff/members?q=${encodeURIComponent(q)}`).catch(() => [])).slice(0, 4) : [];
      const list = $('.people', box);
      if (!list || $('#who', d).value.trim() !== (q ?? '')) return;
      list.hidden = !rows.length;
      list.innerHTML = rows.map((m) => personRow(m, `data-pick="${m.id}"`, 'Pick')).join('');
      $$('[data-pick]', list).forEach((b, i) => b.addEventListener('click', () => { who = rows[i]; draw(); }));
    }, 160);
  });
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-other]')) { who = null; draw(); }
    if (e.target.closest('[data-shut]')) { d.close(); closeCourts([c], h); }
  });
  draw();
}
function closeCourts(courts = [], from) {
  const s = sheet;
  const first = s.date === s.now.date ? Math.min(Math.max(s.now.hour, s.open_hour), s.close_hour - 1) : s.open_hour;
  const start = from ?? first;
  const d = dialog(`<div><h2>Close courts</h2><p class="muted">For repairs, events or holidays. Games already booked stay.</p></div>${dateField('date', 'Day', s.date)}
    <fieldset><legend>Courts</legend><div class="daypick courtpick">${span(1, s.courts + 1).map((c) => `<label><input type="checkbox" name="court" value="${c}" ${!courts.length || courts.includes(c) ? 'checked' : ''}><span>${c}</span></label>`).join('')}</div></fieldset>
    <div class="two pair"><label class="field"><span>From</span><select name="from">${hourOptions(span(s.open_hour, s.close_hour), start)}</select></label><label class="field"><span>To</span><select name="to">${hourOptions(span(s.open_hour + 1, s.close_hour + 1), from === undefined ? s.close_hour : from + 1)}</select></label></div>
    <label class="field"><span>Reason</span><input name="reason" maxlength="40" autocomplete="off" placeholder="Repairs" required></label>
    <div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn rosy">Close courts</button></div>`, async (f) => {
    const date = f.get('date');
    const r = await api('/api/staff/blocks', { date, courts: f.getAll('court').map(Number), from: Number(f.get('from')), to: Number(f.get('to')), reason: f.get('reason') });
    sheetDate = date;
    await redraw();
    toast(r.booked ? `Closed. ${plural(r.booked, 'booked game')} in that time ${r.booked === 1 ? 'is' : 'are'} still on.` : 'Closed. Customers can’t book that time.');
  });
  wireDates($('form', d), s.now.date);
}
function bookingMenu(id) {
  const b = sheet.bookings.find((x) => x.id === id);
  const past = sheet.date < sheet.now.date || (sheet.date === sheet.now.date && b.hour < sheet.now.hour);
  if (b.block) {
    const all = sheet.bookings.filter((x) => x.block === b.block).length;
    const open = (only) => async () => { await api(`/api/staff/blocks/${b.block}/open`, only ? { id } : {}); await redraw(); toast('Open for booking again.'); };
    const d = dialog(`<div><h2>Closed: ${esc(b.name)}</h2>${whenLine(b.court, b.hour)}</div>${past || !session.can.close ? '' : `<button type="submit" class="btn go">Open this hour again</button>${all > 1 ? `<button type="button" class="btn" data-all>Open all ${all} hours closed with it</button>` : ''}`}<button type="button" class="linkish" data-close>Back</button>`, open(true));
    $('[data-all]', d)?.addEventListener('click', (e) => busy(e.target, async () => { await open(false)(); d.close(); }));
    return;
  }
  const d = dialog(`<div class="who"><span class="face-s">${b.look ? avatar(b.look) : '<img src="/art/ball-s.webp" alt="">'}</span><div><h2>${esc(b.name)}</h2><p class="muted">${b.phone ? `<a href="tel:+${esc(b.phone)}">${esc(tel(b.phone))}</a>` : 'Walk-in'}</p></div></div>${whenLine(b.court, b.hour)}
    <div class="choices">${sheet.date <= sheet.now.date ? `<button type="button" class="btn ${b.arrived_at ? '' : 'go'}" data-menu="here">${b.arrived_at ? 'Not here yet' : 'Arrived'}</button>` : ''}${b.member_id ? '<button type="button" class="btn deep" data-menu="card">Open card</button>' : ''}${past || !session.can.cancel ? '' : '<button type="button" class="btn" data-menu="move">Move game</button><button type="button" class="btn rosy" data-menu="cancel">Cancel booking</button>'}</div><button type="button" class="linkish" data-close>Back</button>`);
  const acts = {
    here: async () => { await api(`/api/staff/bookings/${id}/arrived`, { here: !b.arrived_at }); await redraw(); },
    card: () => openMember(`/api/staff/members/${b.member_id}`),
    move: () => moveGame(b),
    cancel: () => { dialog(`<h2>Cancel this booking?</h2><p>${esc(b.name)}, ${day(sheet.date)}, ${hour(b.hour)}, Court ${b.court}.${b.member_id ? ' We’ll let them know.' : ''}</p><div class="actions"><button type="button" class="btn" data-close>Keep it</button><button type="submit" class="btn rosy">Cancel booking</button></div>`,
      async () => { await api(`/api/staff/bookings/${id}/cancel`, {}); await redraw(); toast('Booking cancelled.'); }); },
  };
  d.addEventListener('click', (e) => { const k = e.target.closest('[data-menu]')?.dataset.menu; if (k) busy(null, async () => { d.close(); await acts[k](); }); });
}
// Only times and courts that are really open can be picked.
function moveGame(b) {
  const now = sheet.now;
  const d = dialog(`<div><h2>Move ${esc(b.name)}’s game</h2><p class="muted">Now ${day(sheet.date)}, ${hour(b.hour)}, Court ${b.court}</p></div>${dateField('date', 'New day', sheet.date)}
    <div class="two pair"><label class="field"><span>Time</span><select name="hour" required></select></label><label class="field"><span>Court</span><select name="court" required></select></label></div><p class="error" role="alert"></p>
    <div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Move game</button></div>`, async (f) => {
    await api(`/api/staff/bookings/${b.id}/move`, { date: f.get('date'), hour: Number(f.get('hour')), court: Number(f.get('court')) });
    sheetDate = f.get('date');
    sheetPart = undefined;
    await redraw();
    toast(b.member_id ? 'Game moved. We let them know.' : 'Game moved.');
  });
  const form = $('form', d);
  let s;
  const free = (h) => span(1, s.courts + 1).filter((c) => !s.bookings.some((x) => x.court === c && x.hour === h));
  const courts = () => { const h = Number(form.hour.value); form.court.innerHTML = form.hour.value ? free(h).map((c) => `<option value="${c}" ${c === b.court ? 'selected' : ''}>Court ${c}</option>`).join('') : ''; };
  const load = async () => {
    const date = form.date.value;
    const got = await api(`/api/staff/bookings?date=${date}`);
    if (form.date.value !== date) return;
    s = got;
    const hours = span(s.open_hour, s.close_hour).filter((h) => (date > now.date || h >= now.hour) && free(h).length);
    form.hour.innerHTML = hourOptions(hours, hours.find((h) => h >= b.hour) ?? hours.at(-1));
    $('.error', d).textContent = hours.length ? '' : 'Nothing open on that day.';
    $('[type=submit]', d).disabled = !hours.length;
    courts();
  };
  wireDates(form, now.date);
  form.addEventListener('input', (e) => (e.target.name === 'date' ? busy(null, load) : e.target.name === 'hour' && courts()));
  busy(null, load);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !b.isConnected || b.closest('dialog')) return;
  const d = b.dataset;
  const act = {
    logout: async () => { discard(); await api('/api/staff/logout', {}); await start(); },
    scan, stopscan: resetCam, stamp: () => stamp(false), newcard: newCard,
    closecard: () => { setMember(null); scrollTo({ top: 0, behavior: 'smooth' }); },
    undo: async () => { setMember((await api(`/api/staff/members/${member.id}/undo`, {})).member); await recent(); toast('Last stamp undone.'); },
    edit: () => { const { id } = member; dialog(`<h2>Edit details</h2><p>They log in with this number, so check it with them first.</p>${details(member)}<div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Save</button></div>`,
      async (f) => { setMember((await api(`/api/staff/members/${id}/edit`, { name: f.get('name'), phone: f.get('phone') })).member); await Promise.all([recent(), onCourt()]); toast('Saved.'); }); },
    bookfor: async () => { bookFor = { id: member.id, name: member.name, look: member.look }; await show('bookings'); },
    stopfor: async () => { bookFor = null; await bookings(); },
    reset: () => { const m = member; dialog(`<h2>New password for ${esc(m.name)}?</h2><p>Check that it’s really them first. Ask for their number (${esc(tel(m.phone))}) and call it, or look at an ID.</p><div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Show the code</button></div>`, () => showCode(m)); },
    delete: () => { const { id, name } = member; dialog(`<h2>Delete ${esc(name)}’s card?</h2><p>Their stamps, rewards, bookings and posts go too. This can’t be undone.</p><div class="actions"><button type="button" class="btn" data-close>Keep it</button><button type="submit" class="btn warn">Delete card</button></div>`,
      async () => { await api(`/api/staff/members/${id}/delete`, {}); await counter(); toast('Card deleted.'); }); },
    calendar: () => { calendar(sheet.date, sheet.now.date, (x) => goTo(x, '.jump .datebtn')); },
    close: () => closeCourts(),
  }[d.do];
  if (act) busy(b, act);
  else if (d.tab) busy(null, () => show(d.tab));
  else if (d.open) busy(b, () => openMember(`/api/staff/members/${d.open}`));
  else if (d.arrived) busy(b, async () => { await api(`/api/staff/bookings/${d.arrived}/arrived`, { here: b.getAttribute('aria-pressed') !== 'true' }); await onCourt(); $(`[data-arrived="${d.arrived}"]`)?.focus({ preventScroll: true }); });
  else if (d.redeem) dialog(`<h2>Use this reward?</h2><p>${esc(member.name)}: ${esc(d.label)}</p><div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Use reward</button></div>`,
    async () => { setMember((await api(`/api/staff/rewards/${d.redeem}/redeem`, {})).member); toast(`${d.label}: used`); });
  else if (d.shift) goTo(addDays(sheetDate, Number(d.shift)), `[data-shift="${d.shift}"]`);
  else if (d.goto) goTo(d.goto, `.day[data-goto="${d.goto}"]`);
  else if (d.sheetpart) {
    sheetPart = d.sheetpart;
    $$('[data-sheetpart]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $$('[data-in]').forEach((x) => x.classList.toggle('offpart', x.dataset.in !== sheetPart));
  }
  else if (d.free) newBooking(...d.free.split('-').map(Number));
  else if (d.booking) bookingMenu(Number(d.booking));
  else if (d.courthour) { courtHour = Number(d.courthour); drawCourts(); $(`[data-courthour="${courtHour}"]`)?.focus({ preventScroll: true }); }
  else if (!settingsClicks(b)) ownerClicks(b);
});
// The counter screen stays open all day, so it keeps itself up to date.
async function keepUp() {
  if (document.hidden || $('dialog[open]') || !session?.role) return;
  try {
    if (tab === 'counter') await onCourt();
    else if (tab === 'bookings' && !$('#view').contains(document.activeElement)) await bookings();
  } catch (e) { if (e.status === 401) { discard(); await start(); } }
}
setInterval(keepUp, 60e3);
setInterval(() => { if (session?.role && session.lock_minutes && idleFor() > session.lock_minutes * 60e3) lock(); }, 10e3);
document.addEventListener('visibilitychange', keepUp);
addEventListener('beforeunload', (e) => { if (unsaved()) e.preventDefault(); });
start().catch((e) => { app.innerHTML = `<p class="shell error" style="padding-top:40px">${esc(e.message)}</p>`; });
