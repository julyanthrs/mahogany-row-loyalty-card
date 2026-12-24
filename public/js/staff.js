import { avatar } from './looks.js';
import { $, $$, api, esc, toast, busy, hour, day, addDays, PARTS, arrow, ago, dayList, times, plural, brand, prizeArt, stampHalves, pellets, tel, dialog } from './ui.js';

const app = $('#app');
let session;
let tab;
let member;
let sheetDate;
let sheet; // the day of bookings on screen
let sheetPart; // on phones: which part of the day shows
let week;

async function start() {
  session = await api('/api/staff/session');
  if (!session.ready) return location.replace('/setup');
  stopCam();
  document.title = `${session.business_name} counter`;
  if (!session.role) return login();
  const tabs = [['counter', 'Counter'], ['bookings', 'Bookings'], ...(session.role === 'owner' ? [['dashboard', 'Dashboard'], ['settings', 'Settings']] : [])];
  app.innerHTML = `<div class="shell"><div class="bar slab dark">${brand(session.business_name)}<nav aria-label="Main">${tabs.map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join('')}</nav><button class="linkish out" data-do="logout">Log out</button></div><main id="view"></main></div>`;
  const want = location.hash.slice(1);
  await show(tabs.some((t) => t[0] === want) ? want : 'counter');
}
function login() {
  app.innerHTML = `<main class="gate on-dark">${brand(session.business_name)}<div class="slab box"><form><label class="field"><span>Staff PIN or owner password</span><input type="password" name="secret" autocomplete="current-password" required autofocus></label><button class="btn go wide">Log in</button></form></div></main>`;
  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    busy($('button', e.target), async () => { await api('/api/staff/login', { secret: e.target.secret.value }); await start(); });
  });
}
const views = { counter, bookings, dashboard, settings };
async function show(name) {
  tab = name;
  stopCam();
  history.replaceState(null, '', `#${name}`);
  $$('[data-tab]').forEach((b) => (b.dataset.tab === name ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  await views[name]();
}

// ---- Counter ----
const SCAN = '<button class="btn go wide" data-do="scan"><img src="/art/ball-s.webp" alt="">Scan a card</button>';
let stream;
let scanning = 0;
function stopCam() {
  scanning++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}
function counter() {
  member = null;
  $('#view').innerHTML = `<div class="counter"><div class="slab box"><div id="cam">${SCAN}</div>
    <label class="field"><span>Or find by name, number or code</span><input type="search" id="q" autocomplete="off"></label>
    <div><h2 id="listname">Recent</h2><ul class="people" id="people"></ul></div></div><div id="member" aria-live="polite"></div></div>`;
  drawMember();
  let wait;
  $('#q').addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(() => find().catch((e) => toast(e.message, true)), 180); });
  return find();
}
async function find() {
  const q = $('#q').value.trim();
  const rows = await api(`/api/staff/members?q=${encodeURIComponent(q)}`);
  if ($('#q')?.value.trim() !== q) return;
  $('#listname').textContent = q ? 'Results' : 'Recent';
  $('#people').innerHTML = rows.map((m) => `<li><button data-open="${m.id}"><span class="face-s">${avatar(m.look)}</span><span><b>${esc(m.name)}</b><small>${esc(tel(m.phone))}</small></span><span class="num">${m.pos}/${session.card_size}</span></button></li>`).join('')
    || `<li class="muted">${q ? 'No card matches that.' : 'No cards yet. Print the poster in Settings so customers can join.'}</li>`;
}
function drawMember(fresh = 0) {
  const el = $('#member');
  if (!el) return;
  if (!member) { el.innerHTML = '<div class="slab dark box empty"><img src="/art/player1.webp" alt=""><h2>No card open</h2><p class="muted">Scan a customer’s QR code or pick a name.</p></div>'; return; }
  const m = member;
  el.innerHTML = `<div class="slab dark box member"><div class="who"><span class="face-s">${avatar(m.look)}</span><div><h2>${esc(m.name)}</h2><p class="muted">${esc(tel(m.phone))}, ${plural(m.card.visits, 'visit')}${m.last ? `, last stamped ${ago(m.last.at)}` : ''}</p></div><span class="num">${m.card.pos} of ${m.card.size}</span></div>
    ${m.card.rewards.map((r) => `<div class="give"><img src="${prizeArt(r.label)}" alt=""><span>${esc(r.label)}</span><button class="btn small" data-redeem="${r.id}" data-label="${esc(r.label)}">Use reward</button></div>`).join('')}
    <div class="stampcourt">${stampHalves(session, m.card.pos, fresh)}</div>
    <button class="btn go wide stampbtn" data-do="stamp"><img src="/art/ball-s.webp" alt="">${m.next_stamps > 1 ? `Add ${m.next_stamps} stamps (${times(m.next_stamps).toLowerCase()} time)` : 'Add stamp'}</button>
    <div class="links">${m.can_undo ? '<button class="linkish" data-do="undo">Undo last stamp</button>' : ''}<button class="linkish" data-do="reset">Forgot password</button>${session.role === 'owner' ? '<button class="linkish" data-do="delete">Delete card</button>' : ''}</div></div>`;
}
async function openMember(url) {
  member = await api(url);
  drawMember();
  if (innerWidth <= 900) $('#member').scrollIntoView({ behavior: 'smooth' });
}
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
    await find();
  } catch (e) {
    if (!(e.data?.cooldown && session.role === 'owner')) throw e;
    dialog(`<h2>Stamp again?</h2><p>${esc(e.message)}</p><div class="actions"><button type="button" class="btn" data-close>Leave it</button><button type="submit" class="btn go">Stamp anyway</button></div>`, () => stamp(true));
  }
}

// ---- Bookings ----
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
  const courts = Array.from({ length: s.courts }, (_, i) => i + 1);
  const cell = (c, h, past) => {
    const b = at.get(`${c}-${h}`);
    if (!b) return `<td><button class="free" data-free="${c}-${h}" ${past ? 'disabled' : ''} aria-label="${past ? `Court ${c}, ${hour(h)}, not used` : `Book court ${c}, ${hour(h)}`}">${past ? '' : '+'}</button></td>`;
    const [first, ...rest] = b.name.split(' ');
    return `<td><button class="has ${b.member_id ? '' : 'guest'} ${past ? 'past' : ''}" data-booking="${b.id}" aria-label="${esc(b.name)}, court ${c}, ${hour(h)}${b.member_id ? '' : ', walk-in'}"><span class="face-s">${b.look ? avatar(b.look) : '<img src="/art/ball-s.webp" alt="">'}</span><span class="who-in"><b>${esc(first)}</b> <span class="last">${esc(rest.join(' '))}</span>${rest.length ? `<span class="initial">${esc(rest.at(-1)[0])}.</span>` : ''}</span></button></td>`;
  };
  const parts = PARTS.map(([name, a, z]) => ({ name, from: Math.max(a, s.open_hour), to: Math.min(z, s.close_hour) })).filter((p) => p.from < p.to)
    .map((p) => ({ ...p, booked: s.bookings.filter((b) => b.hour >= p.from && b.hour < p.to).length, all: s.courts * (p.to - p.from) }));
  const showing = parts.find((p) => p.name === sheetPart) || (today && parts.find((p) => s.now.hour < p.to)) || parts[0];
  const body = (p) => `<tbody data-in="${p.name}" class="${p === showing ? '' : 'offpart'}"><tr class="part"><th scope="colgroup" colspan="${s.courts + 1}"><span>${p.name}<small>${p.booked} of ${p.all} booked</small></span></th></tr>${Array.from({ length: p.to - p.from }, (_, i) => {
    const h = p.from + i;
    return `<tr class="${today && h === s.now.hour ? 'now' : ''} ${courts.some((c) => at.has(`${c}-${h}`)) ? '' : 'lean'}"><th scope="row"><span>${hour(h)}</span></th>${courts.map((c) => cell(c, h, gone(h))).join('')}</tr>`;
  }).join('')}</tbody>`;
  const dayKey = ({ date: d, booked }) => `<button class="day" data-goto="${d}" aria-pressed="${d === s.date}" aria-label="${day(d, { weekday: 'long', month: 'long', day: 'numeric' })}, ${booked} of ${slots} booked"><small>${d === s.now.date ? 'Today' : day(d, { weekday: 'short' })}</small><b>${day(d, { day: 'numeric' })}</b><span class="full" style="--f:${Math.min(100, Math.round(booked / slots * 100))}%"></span></button>`;
  const open = Array.from({ length: s.close_hour - s.open_hour }, (_, i) => s.open_hour + i).filter((h) => !gone(h)).reduce((n, h) => n + courts.filter((c) => !at.has(`${c}-${h}`)).length, 0);
  const left = $('.table')?.scrollLeft || 0;
  $('#view').innerHTML = `<div class="stack"><section class="slab daybar">
      <div class="month">${arrow('data-shift="-7"', 'Previous week', true)}<h1>${day(s.date, { weekday: 'long', month: 'long', day: 'numeric' })}</h1>${arrow('data-shift="7"', 'Next week', false)}</div>
      <div class="jump"><button class="btn small" data-goto="${s.now.date}" ${today ? 'disabled' : ''}>Today</button><input type="date" value="${s.date}" aria-label="Go to a date"></div>
      <div class="week" role="group" aria-label="Day">${s.week.map(dayKey).join('')}</div></section>
    <section class="slab sheetbox"><div class="tally"><p><b>${s.bookings.length}</b> booked<b>${open}</b> ${today ? 'still open' : 'open'}</p><ul aria-label="Colors"><li class="k-has">Has a card</li><li class="k-guest">Walk-in</li><li class="k-free">Open</li></ul></div>
      <div class="seg parts" role="group" aria-label="Part of the day">${parts.map((p) => `<button data-sheetpart="${p.name}" aria-pressed="${p === showing}">${p.name}<small>${p.booked} booked</small></button>`).join('')}</div>
      <div class="table"><table class="sheet" style="--n:${s.courts}"><thead><tr><td></td>${courts.map((c) => `<th scope="col">Court ${c}</th>`).join('')}</tr></thead>${parts.map(body).join('')}</table></div></section></div>`;
  $('.table').scrollLeft = left;
  $('.jump input').addEventListener('change', (e) => { if (e.target.value) goTo(e.target.value); });
}
function goTo(date, focus) {
  sheetDate = date;
  sheetPart = undefined;
  busy(null, async () => { await bookings(); if (focus) $(focus)?.focus({ preventScroll: true }); });
}
const whenLine = (c, h) => `<p class="muted">${day(sheet.date, { weekday: 'long', month: 'long', day: 'numeric' })}<br>${hour(h)} to ${hour(h + 1)}, Court ${c}</p>`;
function walkIn(c, h) {
  const date = sheet.date;
  dialog(`<div><h2>Book a walk-in</h2>${whenLine(c, h)}</div><label class="field"><span>Name</span><input name="name" maxlength="60" autocomplete="off" required autofocus></label><div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Book court ${c}</button></div>`,
    async (f) => { try { await api('/api/staff/bookings', { court: c, hour: h, date, name: f.get('name') }); toast('Booked.'); } finally { await bookings(); } });
}
function bookingMenu(id) {
  const b = sheet.bookings.find((x) => x.id === id);
  const past = sheet.date < sheet.now.date || (sheet.date === sheet.now.date && b.hour < sheet.now.hour);
  dialog(`<div class="who"><span class="face-s">${b.look ? avatar(b.look) : '<img src="/art/ball-s.webp" alt="">'}</span><div><h2>${esc(b.name)}</h2><p class="muted">${b.phone ? `<a href="tel:+${esc(b.phone)}">${esc(tel(b.phone))}</a>` : 'Walk-in'}</p></div></div>${whenLine(b.court, b.hour)}
    <div class="actions">${b.member_id ? '<button type="button" class="btn deep" data-card>Open card</button>' : ''}${past ? '' : '<button type="submit" class="btn rosy">Cancel booking</button>'}</div><button type="button" class="linkish" data-close>Back</button>`,
  async () => { await api(`/api/staff/bookings/${b.id}/cancel`, {}); await bookings(); toast('Booking cancelled.'); })
    .querySelector('[data-card]')?.addEventListener('click', (e) => { e.target.closest('dialog').close(); busy(null, async () => { await show('counter'); await openMember(`/api/staff/members/${b.member_id}`); }); });
}

// ---- Dashboard ----
let dash;
async function dashboard() {
  dash = await api(`/api/owner/dashboard${week ? `?week=${week}` : ''}`);
  const { chart, quiet, stats: st, promos } = dash;
  week = dash.week;
  const first = quiet && chart.findIndex((r) => r.start === quiet.start_hour);
  const count = quiet && chart.filter((r) => r.start >= quiet.start_hour && r.end <= quiet.end_hour).length;
  const covered = quiet && promos.some((p) => p.start_hour < quiet.end_hour && p.end_hour > quiet.start_hour && p.days.some((d) => quiet.days.includes(d)));
  const pct = (v) => Math.round(v * 100);
  const cells = chart.map((r, i) => `<span class="t" style="grid-area:${i + 2}/1">${hour(r.start)}</span>${r.days.map((v, d) => `<span class="cell ${v >= .12 ? 'up' : ''} ${v > .4 ? 'hot' : ''}" style="--v:${v};--p:${v > .4 ? 45 + (v - .4) * 90 : v * 55};grid-area:${i + 2}/${d + 2}" title="${day(addDays(week, d))}, ${hour(r.start)} to ${hour(r.end)}: ${pct(v)}% booked">${pct(v)}</span>`).join('')}`).join('');
  $('#view').innerHTML = `<div class="stack"><section class="slab dark finding"><div>
      <h1>${quiet ? `Weekdays ${hour(quiet.start_hour)} to ${hour(quiet.end_hour)} sit ${pct(1 - quiet.full)}% empty` : 'No quiet hours stand out yet'}</h1>
      <p>${quiet ? (covered ? 'A double-stamp offer is already running for these hours.' : 'That’s the average over the last 4 weeks. Give regulars a reason to come then.') : 'Once a few weeks of bookings are in, your emptiest weekday hours show up here.'}</p>
      <button class="btn ${covered ? '' : 'go'}" data-do="promo">${covered ? 'Add another offer' : 'Offer double stamps'}</button></div>
    <div><div class="weeknav"><button class="btn deep" data-week="-7" aria-label="Previous week">←</button><b>${week === thisWeek() ? 'This week' : `Week of ${day(week, { month: 'short', day: 'numeric' })}`}, % booked</b><button class="btn deep" data-week="7" aria-label="Next week">→</button></div>
      <div class="heat">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => `<span style="grid-area:1/${i + 2}">${n}</span>`).join('')}${cells}${quiet ? `<i class="ring" style="grid-area:${first + 2}/2/span ${count}/span 5"></i>` : ''}</div></div></section>
    <div class="figures"><div class="slab"><b>${st.members}</b><span>cards given out</span></div><div class="slab"><b>${st.visits_7d}</b><span>visits in 7 days</span></div><div class="slab"><b>${st.active_30d ? pct(st.returned_30d / st.active_30d) : 0}%</b><span>came back within 30 days</span></div><div class="slab"><b>${st.weekly_regulars}</b><span>weekly regulars</span></div><div class="slab"><b>${st.games_saved_30d}</b><span>games saved by the group in 30 days</span></div><div class="slab"><b>${st.rewards_waiting}</b><span>rewards not yet used</span></div></div>
    ${promos.length ? `<section class="slab box"><h2>Offers running</h2><ul class="promos">${promos.map((p) => `<li><img src="/art/gift.webp" alt=""><span><b>${times(p.multiplier)} stamps</b> ${dayList(p.days)}, ${hour(p.start_hour)} to ${hour(p.end_hour)}<br><span class="muted">${day(p.start_date)} to ${day(p.end_date)}</span></span><button class="btn small" data-endpromo="${p.id}">End now</button></li>`).join('')}</ul></section>` : ''}</div>`;
}
const thisWeek = () => addDays(dash.today, 1 - (new Date(`${dash.today}T00:00:00Z`).getUTCDay() || 7));
function promoDialog() {
  const q = dash.quiet || { days: [1, 2, 3, 4, 5], start_hour: session.open_hour, end_hour: Math.min(session.close_hour, Math.max(12, session.open_hour + 1)) };
  const opts = (a, b, sel) => Array.from({ length: b - a + 1 }, (_, i) => a + i).map((h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${hour(h)}</option>`).join('');
  const read = (f) => ({ days: f.getAll('day').map(Number), start_hour: +f.get('start_hour'), end_hour: +f.get('end_hour'), multiplier: +f.get('multiplier'), start_date: f.get('start_date'), end_date: f.get('end_date') });
  const write = (p) => (p.days.length && p.end_date ? `Up for a game? ${times(p.multiplier)} stamps ${dayList(p.days)}, ${hour(p.start_hour)} to ${hour(p.end_hour)}, until ${day(p.end_date, { month: 'short', day: 'numeric' })}.` : '');
  const d = dialog(`<h2>Offer extra stamps</h2><fieldset><legend>Days</legend><div class="daypick">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => `<label><input type="checkbox" name="day" value="${i + 1}" ${q.days.includes(i + 1) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>
    <div class="two pair"><label class="field"><span>From</span><select name="start_hour">${opts(session.open_hour, session.close_hour - 1, q.start_hour)}</select></label><label class="field"><span>To</span><select name="end_hour">${opts(session.open_hour + 1, session.close_hour, q.end_hour)}</select></label>
    <label class="field"><span>Starts</span><input type="date" name="start_date" value="${dash.today}" required></label><label class="field"><span>Ends</span><input type="date" name="end_date" value="${addDays(dash.today, 7)}" required></label></div>
    <label class="field"><span>Stamps per visit</span><select name="multiplier"><option value="2">2 (double)</option><option value="3">3 (triple)</option></select></label>
    <label class="field"><span>Message to the group</span><textarea name="message" maxlength="280" required></textarea></label>
    <div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Post to ${plural(dash.regulars, 'regular')}</button></div>`,
  async (f) => { const r = await api('/api/owner/promos', { ...read(f), message: f.get('message') }); await dashboard(); toast(`Offer posted to ${plural(r.sent_to, 'regular')}.`); });
  const form = $('form', d);
  let auto = form.message.value = write(read(new FormData(form)));
  form.addEventListener('input', (e) => { if (e.target.name === 'message') return; const next = write(read(new FormData(form))); if (form.message.value === auto) form.message.value = next; auto = next; });
}

// ---- Settings ----
const rewardRow = (r = { at: '', label: '' }) => `<div class="reward-row"><label class="field"><span>Stamp</span><input type="number" name="r_at" min="1" max="20" value="${r.at}" required></label><label class="field"><span>Reward</span><input name="r_label" maxlength="50" value="${esc(r.label)}" required></label><button type="button" data-do="droprow" aria-label="Remove reward">×</button></div>`;
async function settings() {
  const s = await api('/api/owner/settings');
  const num = (k, label, min, max, help = '') => `<label class="field"><span>${label}</span><input type="number" name="${k}" min="${min}" max="${max}" value="${s[k]}" required>${help ? `<small>${help}</small>` : ''}</label>`;
  const hrs = (k, label, a, b) => `<label class="field"><span>${label}</span><select name="${k}">${Array.from({ length: b - a + 1 }, (_, i) => a + i).map((h) => `<option value="${h}" ${h === s[k] ? 'selected' : ''}>${h === 24 ? 'Midnight' : hour(h)}</option>`).join('')}</select></label>`;
  $('#view').innerHTML = `<form class="stack" id="settings" style="max-width:720px"><div class="daynav"><h1>Settings</h1><a class="btn small" href="/poster">Print counter poster</a></div>
    <section class="slab box"><h2>Card and rewards</h2><label class="field"><span>Business name</span><input name="business_name" maxlength="40" value="${esc(s.business_name)}" required></label><div class="two nums">${num('card_size', 'Stamps per card', 3, 20)}${num('cooldown_hours', 'Hours between stamps', 0, 72, 'Stops one visit from being stamped twice.')}</div>
      <div class="stack" style="gap:10px" id="rewards">${s.rewards.map(rewardRow).join('')}</div><button type="button" class="btn small" data-do="addrow" style="justify-self:start">Add a reward</button></section>
    <section class="slab box"><h2>Courts and hours</h2><div class="two nums">${num('courts', 'Courts', 1, 20)}${num('players', 'Players per game', 2, 12)}${hrs('open_hour', 'Opens', 0, 23)}${hrs('close_hour', 'Closes', 1, 24)}${num('max_upcoming', 'Games one person can hold', 1, 50)}<label class="field"><span>Time zone</span><input name="timezone" value="${esc(s.timezone)}" required></label></div></section>
    <section class="slab box"><h2>Players’ group</h2><div class="two">${num('regular_after', 'Visits before joining', 0, 50)}<label class="field"><span>Messenger group link (optional)</span><input name="messenger_url" type="url" value="${esc(s.messenger_url)}" placeholder="https://m.me/j/…"></label></div></section>
    <section class="slab box"><h2>Web address and log-ins</h2><label class="field"><span>Web address customers use</span><input name="public_url" type="url" value="${esc(s.public_url)}" placeholder="https://card.yourbusiness.com"><small>Goes into the poster’s QR code. Now: ${esc(s.origin)}</small></label>
      <div class="two"><label class="field"><span>New owner password</span><input name="password" type="password" minlength="10" autocomplete="new-password"><small>Leave blank to keep it.</small></label><label class="field"><span>New staff PIN</span><input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off"><small>Leave blank to keep it.</small></label></div></section>
    <div class="savebar"><button class="btn go">Save settings</button></div></form>`;
  $('#settings').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = Object.fromEntries(['business_name', 'timezone', 'messenger_url', 'public_url', 'password', 'pin'].map((k) => [k, f.get(k)]));
    for (const k of ['card_size', 'cooldown_hours', 'courts', 'players', 'open_hour', 'close_hour', 'max_upcoming', 'regular_after']) body[k] = Number(f.get(k));
    const labels = f.getAll('r_label');
    body.rewards = f.getAll('r_at').map((a, i) => ({ at: Number(a), label: labels[i] }));
    busy($('button.go', e.target), async () => { await api('/api/owner/settings', body); await start(); toast('Settings saved.'); });
  });
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.closest('dialog')) return;
  const d = b.dataset;
  const act = {
    logout: async () => { await api('/api/staff/logout', {}); await start(); },
    scan, stopscan: resetCam, stamp: () => stamp(false),
    undo: async () => { member = (await api(`/api/staff/members/${member.id}/undo`, {})).member; drawMember(); await find(); toast('Last stamp undone.'); },
    reset: () => { const { id, name, phone } = member; dialog(`<h2>New password for ${esc(name)}?</h2><p>Check that it’s really them first. Ask for their number (${esc(tel(phone))}) and call it, or look at an ID.</p><div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Show the code</button></div>`,
      async () => { const { qr } = await api(`/api/staff/members/${id}/reset`, {}); dialog(`<h2>Scan with ${esc(name)}’s phone</h2><img src="${qr}" alt="QR code to choose a new password" style="width:100%"><p class="muted">It works once, for 15 minutes. They pick the new password on their own phone.</p><button type="button" class="btn go" data-close>Done</button>`); }); },
    delete: () => { const { id, name } = member; dialog(`<h2>Delete ${esc(name)}’s card?</h2><p>Their stamps, rewards, bookings and posts go too. This can’t be undone.</p><div class="actions"><button type="button" class="btn" data-close>Keep it</button><button type="submit" class="btn warn">Delete card</button></div>`,
      async () => { await api(`/api/staff/members/${id}/delete`, {}); await counter(); toast('Card deleted.'); }); },
    promo: promoDialog,
    addrow: () => $('#rewards').insertAdjacentHTML('beforeend', rewardRow()),
    droprow: () => b.closest('.reward-row').remove(),
  }[d.do];
  if (act) busy(b, act);
  else if (d.tab) busy(null, () => show(d.tab));
  else if (d.open) busy(b, () => openMember(`/api/staff/members/${d.open}`));
  else if (d.redeem) dialog(`<h2>Use this reward?</h2><p>${esc(member.name)}: ${esc(d.label)}</p><div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Use reward</button></div>`,
    async () => { member = (await api(`/api/staff/rewards/${d.redeem}/redeem`, {})).member; drawMember(); toast(`${d.label}: used`); });
  else if (d.shift) goTo(addDays(sheetDate, Number(d.shift)), `[data-shift="${d.shift}"]`);
  else if (d.goto) goTo(d.goto, `.day[data-goto="${d.goto}"]`);
  else if (d.sheetpart) {
    sheetPart = d.sheetpart;
    $$('[data-sheetpart]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $$('[data-in]').forEach((x) => x.classList.toggle('offpart', x.dataset.in !== sheetPart));
  }
  else if (d.free) walkIn(...d.free.split('-').map(Number));
  else if (d.booking) bookingMenu(Number(d.booking));
  else if (d.week) { week = addDays(week, Number(d.week)); busy(null, dashboard); }
  else if (d.endpromo) busy(b, async () => { await api(`/api/owner/promos/${d.endpromo}/end`, {}); await dashboard(); toast('Offer ended.'); });
});
start().catch((e) => { app.innerHTML = `<p class="shell error" style="padding-top:40px">${esc(e.message)}</p>`; });
