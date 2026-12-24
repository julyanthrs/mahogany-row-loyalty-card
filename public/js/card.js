import { avatar } from './looks.js';
import { dressUp } from './dress.js';
import { $, $$, api, esc, toast, busy, hour, day, addDays, ago, dayList, times, plural, brand, prizeArt, rally, scene, stampHalves, pellets, passwordField, tel, dialog } from './ui.js';

let me;
let tab = 'card';
let bookDate;
let installEvent;
const pane = (n) => $(`section[data-tab=${n}]`);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function load() {
  try {
    me = await api('/api/me');
  } catch (e) {
    if (e.status === 401) return location.replace('/?login');
    throw e;
  }
  document.title = `${me.business_name} card`;
  bookDate ??= me.today.date;
}

// ---- Home ----
const promoText = (p) => `${times(p.multiplier)} stamps ${dayList(p.days)}, ${hour(p.start_hour)} to ${hour(p.end_hour)}`;
function phoneSetup() {
  const wrap = (body) => `<div class="slab setup"><img src="/art/bell.webp" alt=""><div>${body}</div></div>`;
  if (!standalone && isIos) return wrap('<h2>Keep this card on your phone</h2><p class="muted">In Safari, tap Share, then “Add to Home Screen”. Open it from there to turn on notifications.</p>');
  const install = !standalone && installEvent;
  const push = canPush && Notification.permission === 'default';
  if (!install && !push) return '';
  return wrap(`<h2>${install ? 'Keep this card on your phone' : 'Hear about open games'}</h2><p class="muted">Get stamps, open games and double-stamp days on your lock screen.</p>
    ${install ? '<button class="btn go small" data-do="install">Add to phone</button>' : ''}${push ? `<button class="btn small ${install ? '' : 'go'}" data-do="push">Turn on notifications</button>` : ''}`);
}
function prizeTiles() {
  const { card } = me;
  const tile = (label, note, ready) => `<li class="slab prize-tile ${ready ? 'ready' : ''}"><img src="${prizeArt(label)}" alt=""><b>${esc(label)}</b><span>${note}</span></li>`;
  return [...card.rewards.map((r) => tile(r.label, 'Yours! Show your QR code.', true)),
    ...me.rewards.filter((r) => r.at > card.pos).map((r) => tile(r.label, `${plural(r.at - card.pos, 'more stamp')}`))].join('');
}
let flipped = false;
function drawCard(fresh = 0) {
  const { card, promo } = me;
  const wasFlipped = flipped;
  flipped = false;
  const full = card.pos >= card.size;
  const tiles = prizeTiles();
  const next = me.bookings[0];
  pane('card').innerHTML = `
    <div class="top"><div><h1 class="script">Hi, ${esc(me.name.split(' ')[0])}!</h1><p class="muted">${full ? 'Card complete! Your next visit starts a new one.' : card.next ? `${plural(card.next.left, 'more stamp')} to ${esc(card.next.label.toLowerCase())}` : `${plural(card.size - card.pos, 'stamp')} left on this card`}</p></div>
      <button class="me" data-go="me" aria-label="Your profile">${avatar(me.look)}</button></div>
    ${promo ? `<p class="slab promo ${me.promo_live ? 'live' : ''}"><i aria-hidden="true"></i>${me.promo_live ? `${times(promo.multiplier)} stamps right now, until ${hour(promo.end_hour)}` : `${promoText(promo)}, until ${day(promo.end_date, { month: 'short', day: 'numeric' })}`}</p>` : ''}
    <div class="flip ${wasFlipped ? 'over' : ''}"><div>
      <article class="face front on-dark" aria-label="Stamp card"><div><header class="cardhead">${brand(me.business_name)}<span class="count">${card.pos} of ${card.size}</span></header>${stampHalves(me, card.pos, fresh, wasFlipped ? .75 : 0)}</div></article>
      <div class="face back" inert><div><img src="/api/me/qr.svg" alt="Your card’s QR code" width="236" height="236"><b>Show this at the counter</b><code>${esc(me.code)}</code></div></div></div></div>
    <button class="btn deep wide" data-do="flip">Show my QR code</button>
    ${tiles ? `<ul class="prizes" aria-label="Rewards">${tiles}</ul>` : ''}
    ${next ? `<button class="slab game" data-go="group" style="text-align:left"><span class="gamehead"><img src="/art/calendar.webp" alt=""><span><span class="muted">Your next game</span><b>${day(next.date)}, ${hour(next.hour)}</b><span class="muted">Court ${next.court}</span></span></span></button>` : ''}
    ${phoneSetup()}`;
  if (wasFlipped) { $('.flip').offsetWidth; $('.flip').classList.remove('over'); }
}
function flip() {
  flipped = !flipped;
  $('.flip').classList.toggle('over', flipped);
  $('.front').inert = flipped;
  $('.back').inert = !flipped;
  $('[data-do=flip]').textContent = flipped ? 'Back to my stamps' : 'Show my QR code';
  if (flipped) $('.back img').scrollIntoView({ block: 'center', behavior: 'smooth' });
  else $('.flip').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---- Book ----
let slots;
const PARTS = [['Morning', 0, 12], ['Afternoon', 12, 17], ['Evening', 17, 24]];
let week = 0; // which seven days are showing, counted from today
let part = null; // the part of the day they picked; until then, the first one with an open court
async function drawBook() {
  const date = bookDate;
  const s = await api(`/api/slots?date=${date}`);
  if (date !== bookDate) return; // they already tapped another day
  slots = s;
  paintBook();
}
function paintBook() {
  const s = slots;
  const step = (n, title, note = '') => `<header class="step"><i aria-hidden="true">${n}</i><h2>${title}</h2>${note}</header>`;

  const days = Array.from({ length: 7 }, (_, i) => addDays(s.now.date, week * 7 + i));
  const months = [...new Set([days[0], days[6]].map((d) => day(d, { month: 'long' })))].join(' – ');
  const mine = new Set(me.bookings.map((b) => b.date));
  const dayKey = (d) => `<button class="day" data-day="${d}" aria-pressed="${d === s.date}" aria-label="${day(d, { weekday: 'long', month: 'long', day: 'numeric' })}${mine.has(d) ? ', you have a game' : ''}" ${d > s.last_date ? 'disabled' : ''}><small>${d === s.now.date ? 'Today' : day(d, { weekday: 'short' })}</small><b>${day(d, { day: 'numeric' })}</b>${mine.has(d) ? '<img src="/art/ball-s.webp" alt="">' : ''}</button>`;
  const arrow = (to, label, path) => `<button class="arrow" data-week="${to}" aria-label="${label}" ${to < 0 || addDays(s.now.date, to * 7) > s.last_date ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg></button>`;

  const p = me.promo;
  const dow = new Date(`${s.date}T00:00:00Z`).getUTCDay() || 7;
  const promo = p && p.days.includes(dow) && s.date >= p.start_date && s.date <= p.end_date;
  const parts = PARTS.map(([name, a, b]) => {
    const times = [];
    for (let h = Math.max(a, s.open_hour); h < Math.min(b, s.close_hour); h++) {
      const past = s.date === s.now.date && h < s.now.hour;
      const at = s.taken.filter((t) => t.hour === h);
      times.push({ h, past, open: past ? 0 : s.courts - at.length, mine: at.some((t) => t.mine), extra: promo && h >= p.start_hour && h < p.end_hour });
    }
    return { name, times, open: times.filter((t) => t.open).length, past: times.every((t) => t.past) };
  }).filter((x) => x.times.length);
  const now = parts.find((x) => x.name === part) || parts.find((x) => x.open) || parts[0];
  const key = (t) => `<button class="key ${t.mine ? 'mine' : ''}" data-hour="${t.h}" ${t.open ? '' : 'disabled'}>${hour(t.h)}<small>${t.mine ? 'Yours' : t.open ? `${t.open} open` : t.past ? 'Passed' : 'Full'}</small>${t.open && t.extra ? `<span class="x2">${p.multiplier}×<span class="sr"> stamps</span></span>` : ''}</button>`;

  pane('book').innerHTML = `<div class="title top"><h1>Book a court</h1><img src="/art/calendar.webp" alt=""></div>
    <section class="slab book">${step(1, 'Pick a day')}
      <div class="month">${arrow(week - 1, 'Earlier days', 'M15 5l-7 7 7 7')}<b aria-live="polite">${months}</b>${arrow(week + 1, 'Later days', 'M9 5l7 7-7 7')}</div>
      <div class="week" role="group" aria-label="Day">${days.map(dayKey).join('')}</div></section>
    <section class="slab book">${step(2, 'Pick a time', `<span class="muted">${day(s.date)}</span>`)}
      ${now ? `<div class="seg parts" role="group" aria-label="Part of the day">${parts.map((x) => `<button data-part="${x.name}" class="${x.open ? '' : 'none'}" aria-pressed="${x === now}">${x.name}<small>${x.open ? plural(x.open, 'time') : x.past ? 'Passed' : 'Full'}</small></button>`).join('')}</div>
      <div class="keys">${now.times.map(key).join('')}</div>` : ''}${parts.some((x) => x.open) ? '' : '<p class="muted">Nothing left on this day. Pick another one.</p>'}</section>`;
}
// Redraws after a tap and keeps the keyboard where it was.
const repaint = (selector) => { paintBook(); $(selector, pane('book'))?.focus({ preventScroll: true }); };
function pickCourt(h) {
  const taken = new Set(slots.taken.filter((t) => t.hour === h).map((t) => t.court));
  const courts = Array.from({ length: slots.courts }, (_, i) => i + 1);
  const first = courts.find((c) => !taken.has(c));
  const date = slots.date;
  dialog(`<div class="gamehead chosen"><img src="/art/calendar.webp" alt=""><h2>${day(date, { weekday: 'long', month: 'short', day: 'numeric' })}<span>${hour(h)} to ${hour(h + 1)}</span></h2></div>
    <fieldset><legend class="step"><i aria-hidden="true">3</i><span>Pick a court</span></legend><div class="courts">${courts.map((c) => `<label><input type="radio" name="court" value="${c}" ${taken.has(c) ? 'disabled' : ''} ${c === first ? 'checked' : ''}><span class="mini"></span><span>Court ${c}${taken.has(c) ? '<small>Taken</small>' : ''}</span></label>`).join('')}</div></fieldset>
    <label class="switch"><span><b>Make it weekly</b><br><span class="muted">Same time for 4 weeks</span></span><input type="checkbox" role="switch" name="weekly"></label>
    <div class="confirm"><button type="submit" class="btn go wide">Confirm booking</button><p class="muted">Pay at the counter when you arrive.</p><button type="button" class="linkish" data-close>Back</button></div>`, async (f) => {
    try {
      const r = await api('/api/bookings', { court: Number(f.get('court')), date, hour: h, weekly: f.has('weekly') });
      toast(r.skipped.length ? `Booked ${plural(r.booked.length, 'game')}. Already taken: ${r.skipped.map((d) => day(d, { month: 'short', day: 'numeric' })).join(', ')}.` : r.booked.length > 1 ? `Booked ${r.booked.length} weekly games. They’re under Play.` : 'Booked! Your game is under Play.');
    } finally { await refresh(); }
  }, 'sheet');
}

// ---- Play ----
function myGames() {
  const head = (g, note) => `<div class="gamehead"><img src="/art/calendar.webp" alt=""><span><b>${day(g.date)}, ${hour(g.hour)}</b><span class="muted">${note}</span></span></div>`;
  const games = me.bookings.map((b) => {
    const left = b.looking ? b.looking.needed - b.looking.joined.length : 0;
    return `<div class="slab game">${head(b, `Court ${b.court}`)}
      ${b.looking ? `<p>${left ? `Looking for ${plural(left, 'player')}.` : 'Your group is complete.'}</p>` : ''}
      <div class="actions">${b.looking ? '' : `<button class="btn go small" data-find="${b.id}">Someone backed out</button>`}<button class="btn warn small" data-cancel="${b.id}">Cancel game</button></div></div>`;
  });
  const joined = me.joined.map((j) => `<div class="slab game">${head(j, `${j.court ? `Court ${j.court}, ` : ''}with ${esc(j.host)}`)}</div>`);
  return games.length + joined.length ? `<h2>Your games</h2>${games.join('')}${joined.join('')}` : '';
}
function findPlayer(id) {
  if (!me.regular) return toast(`The group opens after ${me.regular_after === 1 ? 'your first visit' : `${me.regular_after} visits`}.`, true);
  dialog(`<h2>Keep the game going</h2><p>We’ll ask the regulars to fill the spot. Your court stays booked.</p>
    <label class="field"><span>How many players do you need?</span><select name="needed">${Array.from({ length: me.players - 1 }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label>
    <button type="submit" class="btn go wide">Ask the group</button><button type="button" class="linkish" data-close>Back</button>`, async (f) => {
    await api(`/api/bookings/${id}/find-player`, { needed: Number(f.get('needed')) });
    await load();
    show('group');
    toast('Posted. We’ll tell you when someone joins.');
  }, 'sheet');
}
const seen = new Map(); // players already standing in each match, so only new ones drop in
function match(p, players) {
  const total = Math.max(players, p.needed + 1);
  const open = p.needed - p.joined.length;
  const here = Math.min(4, total) - Math.min(open, 4);
  const from = seen.has(p.id) ? seen.get(p.id) : 99;
  seen.set(p.id, here);
  const state = p.mine ? (open ? `<p>Waiting for ${plural(open, 'player')}</p><button class="linkish" data-remove="${p.id}">Remove post</button>` : '<p><b>Game on! You’re complete.</b></p>')
    : p.in ? `<p><b>You’re in${p.court ? `. Court ${p.court}` : ''}.</b></p><button class="linkish" data-leave="${p.id}">I can’t make it</button>`
      : open ? `<button class="btn go wide" data-join="${p.id}">Join now</button>` : '<p class="muted">Full</p>';
  return `<article class="slab dark match">${scene(total, open, from)}<div><span class="by">${esc(p.by)}, ${ago(p.at)}</span><h2>${esc(p.body)}</h2>${p.joined.length ? `<p class="muted">In: ${p.joined.map(esc).join(', ')}</p>` : ''}</div>${state}</article>`;
}
async function drawGroup() {
  const el = pane('group');
  const title = '<div class="title top"><h1>Join a match</h1><img src="/art/paddle.webp" alt=""></div>';
  if (!me.regular) {
    el.innerHTML = `${title}<div class="slab dark quietcourt">${scene(me.players, 0)}<h2>The players’ group is for regulars</h2><p class="muted">It opens after ${me.regular_after === 1 ? 'your first visit' : `${me.regular_after} visits`}. You have ${plural(me.card.visits, 'visit')}.</p></div>${myGames()}`;
    return;
  }
  const g = await api('/api/group');
  const draft = $('textarea', el)?.value || '';
  const matches = g.posts.filter((p) => p.kind !== 'promo' && p.kind !== 'message');
  const news = g.posts.filter((p) => p.kind === 'promo' || p.kind === 'message');
  el.innerHTML = `${title}
    ${matches.map((p) => match(p, g.players)).join('') || `<div class="slab dark quietcourt">${scene(0, 0)}<h2>No open games right now</h2><p class="muted">When someone backs out of yours, ask here for a replacement.</p></div>`}
    ${myGames()}
    <h2>From the group</h2>
    <form class="compose"><label class="sr" for="msg">Message to the group</label><textarea id="msg" maxlength="280" placeholder="Anyone up for a game this week?">${esc(draft)}</textarea><button class="btn">Post to the group</button></form>
    ${news.map((p) => (p.kind === 'promo'
    ? `<article class="slab news offer"><img src="/art/gift.webp" alt=""><div><span class="by">${esc(me.business_name)}, ${ago(p.at)}</span><p><b>${esc(p.body)}</b></p><button class="btn go small" data-go="book">Book a court</button></div></article>`
    : `<article class="slab news"><span class="me">${avatar(p.look)}</span><div><span class="by">${esc(p.by)}, ${ago(p.at)}</span><p>${esc(p.body)}</p>${p.mine ? `<button class="linkish" data-remove="${p.id}">Remove post</button>` : ''}</div></article>`)).join('')}
    ${me.messenger_url ? `<a class="btn" href="${esc(me.messenger_url)}" target="_blank" rel="noopener">Open our Messenger group</a>` : ''}`;
  $$('.match .scene:not(:has(.gap))', el).forEach((s) => rally(s));
}

// ---- Profile ----
let side = 'player';
function drawMe() {
  const seg = `<div class="seg" role="group" aria-label="Profile">${[['player', 'My player'], ['settings', 'Settings']].map(([k, v]) => `<button data-side="${k}" aria-pressed="${side === k}">${v}</button>`).join('')}</div>`;
  const row = (what, label, value) => `<li><span><small>${label}</small><b>${value}</b></span><button class="btn small" data-do="${what}" aria-label="Change ${label.toLowerCase()}">Change</button></li>`;
  pane('me').innerHTML = seg + (side === 'player'
    ? `<div class="statue">${avatar(me.look)}<h1 class="script">${esc(me.name)}</h1><p class="muted">${plural(me.card.visits, 'visit')} to ${esc(me.business_name)}</p></div>
      <button class="btn go wide" data-do="dress">Dress my player</button>
      ${phoneSetup()}
      ${me.history.length ? `<div class="slab"><h2>Your visits</h2><ul class="log">${me.history.map((v) => `<li><span>${new Date(v.at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span>${v.stamps > 5 ? `+${v.stamps}` : `<span class="sr">${plural(v.stamps, 'stamp')}</span>${'<img src="/art/ball-s.webp" alt="">'.repeat(v.stamps)}`}</li>`).join('')}</ul></div>` : ''}`
    : `<div class="slab"><h1 class="h2">Profile settings</h1><ul class="rows">${row('name', 'Name', esc(me.name))}${row('phone', 'Mobile number', esc(tel(me.phone)))}${row('password', 'Password', '<span aria-hidden="true">••••••••</span><span class="sr">Hidden</span>')}</ul></div>
      <button class="btn wide rosy" data-do="logout">Log out</button>
      <div class="slab danger"><h2>Danger zone</h2><p>Deleting your account removes your card, stamps and rewards for good.</p><button class="btn warn small" data-do="delete">Delete my account</button></div>`);
}
// Every settings form works the same: a mistake is explained in the form, success closes it.
function settingsForm(title, body, button, send) {
  const d = dialog(`<h2>${title}</h2>${body}<p class="error" role="alert"></p>
    <button type="submit" class="btn ${button.warn ? 'warn' : 'deep'} wide">${button.text}</button><button type="button" class="linkish" data-close>${button.back || 'Back'}</button>`, async (f) => {
    try { await send(f); } catch (e) { $('.error', d).textContent = e.message; return false; }
  }, 'sheet');
}
const username = () => `<input type="hidden" autocomplete="username" value="${esc(tel(me.phone))}">`;
// After a new number or password this phone gets a fresh log-in, so notifications have to be linked again.
const relink = () => { if (canPush && Notification.permission === 'granted') savePush().catch(() => {}); };
const changeName = () => settingsForm('Change name', `<label class="field"><span>Name</span><input name="name" autocomplete="name" maxlength="60" value="${esc(me.name)}"></label>`, { text: 'Save name' }, async (f) => {
  await api('/api/me/name', { name: f.get('name') });
  await refresh();
  toast('Name changed.');
});
const changePhone = () => settingsForm('Change number', `<p>You’ll log in with the new number. Your other phones will be logged out.</p>
  <label class="field"><span>New mobile number</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="0917 123 4567"></label>
  ${passwordField('current', 'Current password', 'current-password')}`, { text: 'Save number' }, async (f) => {
  await api('/api/me/phone', { phone: f.get('phone'), current: f.get('current') });
  relink();
  await refresh();
  toast('Number changed. Use it next time you log in.');
});
const changePassword = () => settingsForm('Change password', `${username()}
  ${passwordField('current', 'Current password', 'current-password')}
  ${passwordField('password', 'New password', 'new-password', 'At least 8 characters. Your other phones will be logged out.')}`, { text: 'Save password' }, async (f) => {
  await api('/api/me/password', { current: f.get('current'), password: f.get('password') });
  relink();
  toast('Password changed.');
});
const pushHere = async () => (canPush ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
function deleteAccount() {
  const losing = [me.card.pos && plural(me.card.pos, 'stamp'), me.card.rewards.length && plural(me.card.rewards.length, 'unused reward'), me.bookings.length && `${plural(me.bookings.length, 'upcoming game')} (the courts open up for others)`].filter(Boolean);
  settingsForm('Delete your account?', `<p>This can’t be undone. You’ll lose:</p><ul class="losing">${losing.map((l) => `<li>${l}</li>`).join('')}<li>Your player, visits and group posts</li></ul>
    ${username()}${passwordField('current', 'Your password', 'current-password')}`, { text: 'Delete forever', warn: true, back: 'Keep my account' }, async (f) => {
    await api('/api/me/delete', { current: f.get('current') });
    live.close();
    await (await pushHere())?.unsubscribe().catch(() => {});
    location.replace('/?deleted');
    await new Promise(() => {}); // stay as is until the page changes
  });
}
function logout() {
  dialog(`<h2>Log out?</h2><p>Your stamps stay safe. Log back in with ${esc(tel(me.phone))} and your password.</p>
    <div class="actions"><button type="button" class="btn" data-close>Stay</button><button type="submit" class="btn warn">Log out</button></div>`, async () => {
    const sub = await pushHere();
    await api('/api/logout', { endpoint: sub?.endpoint });
    await sub?.unsubscribe().catch(() => {});
    location.replace('/');
  });
}

// ---- Navigation and actions ----
const draw = { card: () => drawCard(), book: drawBook, group: drawGroup, me: drawMe };
async function show(name, push = true) {
  tab = draw[name] ? name : 'card';
  $$('section[data-tab]').forEach((s) => { s.hidden = s.dataset.tab !== tab; });
  $$('nav [data-go]').forEach((b) => (b.dataset.go === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('nav.tabs > div').style.setProperty('--i', Object.keys(draw).indexOf(tab));
  if (push) history.replaceState(null, '', `#${tab}`);
  scrollTo(0, 0);
  try { await draw[tab](); } catch (e) { toast(e.message, true); }
}
async function refresh() {
  await load();
  await draw[tab]();
}
async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted') { await draw[tab](); return toast('Notifications are off. You can allow them in your browser settings.', true); }
  await savePush();
  await draw[tab]();
  toast('Notifications are on.');
}
async function savePush() {
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(me.push_key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).some((b, i) => b !== key[i])) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api('/api/me/push', { subscription: sub.toJSON() });
}

const ACTIONS = { dress: () => dressUp(me.look, refresh), name: changeName, phone: changePhone, password: changePassword, delete: deleteAccount, logout };
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.closest('dialog')) return;
  const d = b.dataset;
  if (d.go) { side = 'player'; show(d.go); }
  else if (d.side) { side = d.side; drawMe(); $(`[data-side=${side}]`).focus({ preventScroll: true }); }
  else if (ACTIONS[d.do]) ACTIONS[d.do]();
  else if (d.day) { bookDate = d.day; busy(null, async () => { await drawBook(); $(`[data-day="${d.day}"]`)?.focus({ preventScroll: true }); }); }
  else if (d.week) { week = Number(d.week); repaint(`[aria-label="${b.getAttribute('aria-label')}"]`); }
  else if (d.part) { part = d.part; repaint(`[data-part=${part}]`); }
  else if (d.hour) pickCourt(Number(d.hour));
  else if (d.find) findPlayer(d.find);
  else if (d.cancel) {
    dialog('<h2>Cancel this game?</h2><p>The court opens up for others. If only one person backed out, you can ask the group for a replacement instead.</p><div class="actions"><button type="button" class="btn" data-close>Keep it</button><button type="submit" class="btn warn">Cancel game</button></div>',
      async () => { await api(`/api/bookings/${d.cancel}/cancel`, {}); await refresh(); toast('Game cancelled.'); });
  } else if (d.join) busy(b, async () => { try { await api(`/api/group/${d.join}/join`, {}); toast('You’re in! It’s under Your games.'); } finally { await refresh(); } });
  else if (d.leave) busy(b, async () => { await api(`/api/group/${d.leave}/leave`, {}); await refresh(); });
  else if (d.remove) busy(b, async () => { await api(`/api/group/${d.remove}/remove`, {}); await refresh(); });
  else if (d.do === 'flip') flip();
  else if (d.do === 'install') busy(b, async () => { installEvent.prompt(); await installEvent.userChoice; installEvent = null; await draw[tab](); });
  else if (d.do === 'push') busy(b, enablePush);
});
pane('group').addEventListener('submit', (e) => {
  e.preventDefault();
  const box = $('textarea', e.target);
  busy($('button', e.target), async () => { await api('/api/group', { body: box.value }); box.value = ''; await refresh(); });
});
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (me && tab === 'card') drawCard(); });
addEventListener('hashchange', () => show(location.hash.slice(1), false));

await load();
await show(location.hash.slice(1) || 'card', !location.search);
if (new URLSearchParams(location.search).has('new')) { history.replaceState(null, '', '/card'); toast('Your card is ready. Show your QR code at the counter for your first stamp.'); }

const live = new EventSource('/api/me/live');
let dropped = false;
live.onerror = () => {
  dropped = true;
  if (live.readyState === EventSource.CLOSED) load().catch(() => {}); // logged out elsewhere: load() opens the log-in page
};
live.onopen = () => { if (dropped) { dropped = false; refresh().catch(() => {}); } };
live.onmessage = async (m) => {
  const ev = JSON.parse(m.data);
  try {
    if (ev.type === 'stamp') {
      await load();
      const back = flipped;
      if (tab !== 'card') await show('card');
      flipped = back;
      drawCard(Math.min(ev.stamps, me.card.pos));
      if (ev.earned.length) setTimeout(() => pellets($('.well.new:last-of-type, .well.new')), back ? 1500 : 800);
      navigator.vibrate?.(80);
      toast(ev.earned.length ? `You earned: ${ev.earned.join(' and ')}!` : ev.doubled ? `${ev.stamps} stamps added!` : 'Stamp added!');
    } else if (ev.type === 'redeemed') { await refresh(); toast(`${ev.label}: used. Enjoy!`); }
    else if (!$('dialog[open]') && !flipped) await refresh();
    else await load();
  } catch { /* the next event or reload catches up */ }
};
if ('serviceWorker' in navigator) {
  await navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (canPush && Notification.permission === 'granted') savePush().catch(() => {});
}
