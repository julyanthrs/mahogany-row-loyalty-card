// The owner's pages: the players' group and reports.
import { avatar } from './looks.js';
import { session, show, view } from './staff.js';
import { $, api, esc, toast, busy, hour, day, addDays, dateField, wireDates, fold, ago, dayList, times, plural, dialog } from './ui.js';

export const seg = (name, list, now, label) => `<div class="seg parts" role="group" aria-label="${label}">${list.map(([k, title, note]) => `<button type="button" data-${name}="${k}" aria-pressed="${k === now}">${title}${note ? `<small>${note}</small>` : ''}</button>`).join('')}</div>`;

// ---- Group ----
let room; // what the group looks like now
let groupCat = 'offers';
const covered = ({ quiet, promos }) => quiet && promos.some((p) => p.start_hour < quiet.end_hour && p.end_hour > quiet.start_hour && p.days.some((d) => quiet.days.includes(d)));
export async function group() {
  room = await api('/api/owner/group');
  if (view() !== 'group') return;
  const games = room.posts.filter((p) => p.kind === 'player').sort((a, b) => a.date.localeCompare(b.date) || a.hour - b.hour);
  const notes = room.posts.filter((p) => p.kind === 'message' || p.kind === 'news');
  const none = (title, text) => `<div class="slab box none"><img src="/art/paddle.webp" alt=""><h2>${title}</h2><p class="muted">${text}</p></div>`;
  const pages = {
    offers: () => `<section class="slab dark tip"><div><h2>${room.quiet && !covered(room) ? `Weekdays ${hour(room.quiet.start_hour)} to ${hour(room.quiet.end_hour)} are quiet` : 'Give players a reason to come'}</h2><p class="muted">Extra stamps at the hours you pick. Everyone in the group gets the message.</p></div><button class="btn go" data-do="promo">New offer</button></section>
      ${room.promos.length ? `<section class="slab box"><h2>Running now</h2><ul class="promos">${room.promos.map((p) => `<li><img src="/art/gift.webp" alt=""><span><b>${times(p.multiplier)} stamps</b><br>${dayList(p.days)}, ${hour(p.start_hour)} to ${hour(p.end_hour)}<br><span class="muted">${day(p.start_date, { month: 'short', day: 'numeric' })} to ${day(p.end_date, { month: 'short', day: 'numeric' })}</span></span><button class="btn small" data-endpromo="${p.id}">End now</button></li>`).join('')}</ul></section>` : none('No offers running', 'Post one and it shows here until it ends.')}`,
    games: () => (games.length ? `<div class="cards">${games.map((p) => `<article class="slab news"><span class="me">${avatar(p.look)}</span><div><b>${day(p.date)}, ${hour(p.hour)}${p.court ? `, Court ${p.court}` : ''}</b><p>${esc(p.by)} ${p.needed > p.joined.length ? `needs ${p.needed - p.joined.length} more` : 'has a full game'}</p>${p.joined.length ? `<span class="by">In: ${p.joined.map(esc).join(', ')}</span>` : ''}<button class="linkish" data-takedown="${p.id}">Take down</button></div></article>`).join('')}</div>` : none('No open games', 'When a player asks for a replacement, their game shows here.')),
    messages: () => `<form class="slab box" id="news"><label class="field"><span>Write to the group as ${esc(session.business_name)}</span><textarea name="body" maxlength="280" required placeholder="The courts have new nets. Come and try them!"></textarea></label><button class="btn go">Post to ${plural(room.regulars, 'regular')}</button></form>
      <div class="cards">${notes.map((p) => `<article class="slab news"><span class="me">${p.look ? avatar(p.look) : '<img src="/art/bell.webp" alt="">'}</span><div><span class="by">${p.by ? esc(p.by) : esc(session.business_name)}, ${ago(p.at)}</span><p>${esc(p.body)}</p><button class="linkish" data-takedown="${p.id}">Take down</button></div></article>`).join('')}</div>${notes.length ? '' : none('No messages yet', 'What players and you write shows here for two weeks.')}`,
  };
  const draft = $('#news textarea')?.value;
  $('#view').innerHTML = `<div class="stack page"><h1>Players’ group</h1>${seg('groupcat', [['offers', 'Offers', room.promos.length ? `${room.promos.length} running` : 'None now'], ['games', 'Games', games.length ? `${games.length} posted` : 'None now'], ['messages', 'Messages', notes.length ? plural(notes.length, 'post') : 'None yet']], groupCat, 'Show')}${pages[groupCat]()}</div>`;
  if (draft && $('#news')) $('#news textarea').value = draft;
  $('#news')?.addEventListener('submit', (e) => {
    e.preventDefault();
    busy($('button', e.target), async () => { const r = await api('/api/owner/news', { body: e.target.body.value }); e.target.reset(); await group(); toast(`Posted to ${plural(r.sent_to, 'regular')}.`); });
  });
}
function promoDialog({ quiet, today, regulars }) {
  const q = quiet || { days: [1, 2, 3, 4, 5], start_hour: session.open_hour, end_hour: Math.min(session.close_hour, Math.max(12, session.open_hour + 1)) };
  const opts = (a, b, sel) => Array.from({ length: b - a + 1 }, (_, i) => a + i).map((h) => `<option value="${h}" ${h === sel ? 'selected' : ''}>${hour(h)}</option>`).join('');
  const read = (f) => ({ days: f.getAll('day').map(Number), start_hour: +f.get('start_hour'), end_hour: +f.get('end_hour'), multiplier: +f.get('multiplier'), start_date: f.get('start_date'), end_date: f.get('end_date') });
  const write = (p) => (p.days.length && p.end_date ? `Up for a game? ${times(p.multiplier)} stamps ${dayList(p.days)}, ${hour(p.start_hour)} to ${hour(p.end_hour)}, until ${day(p.end_date, { month: 'short', day: 'numeric' })}.` : '');
  const d = dialog(`<h2>Offer extra stamps</h2><fieldset><legend>Days</legend><div class="daypick">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => `<label><input type="checkbox" name="day" value="${i + 1}" ${q.days.includes(i + 1) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>
    <div class="two pair"><label class="field"><span>From</span><select name="start_hour">${opts(session.open_hour, session.close_hour - 1, q.start_hour)}</select></label><label class="field"><span>To</span><select name="end_hour">${opts(session.open_hour + 1, session.close_hour, q.end_hour)}</select></label>
    ${dateField('start_date', 'Starts', today)}${dateField('end_date', 'Ends', addDays(today, 7))}</div>
    <label class="field"><span>Stamps per visit</span><select name="multiplier"><option value="2">2 (double)</option><option value="3">3 (triple)</option></select></label>
    <label class="field"><span>Message to the group</span><textarea name="message" maxlength="280" required></textarea></label>
    <div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn go">Post to ${plural(regulars, 'regular')}</button></div>`,
  async (f) => { const r = await api('/api/owner/promos', { ...read(f), message: f.get('message') }); groupCat = 'offers'; await show('group'); toast(`Offer posted to ${plural(r.sent_to, 'regular')}.`); });
  const form = $('form', d);
  wireDates(form, today);
  let auto = form.message.value = write(read(new FormData(form)));
  form.addEventListener('input', (e) => { if (e.target.name === 'message') return; const next = write(read(new FormData(form))); if (form.message.value === auto) form.message.value = next; auto = next; });
}


// ---- Reports ----
let dash;
let week;
let reportCat = 'courts';
const pct = (v) => Math.round(v * 100);
export async function dashboard() {
  dash = await api(`/api/owner/dashboard${week ? `?week=${week}` : ''}`);
  if (view() !== 'dashboard') return;
  week = dash.week;
  $('#view').innerHTML = `<div class="stack page"><h1>Reports</h1>${seg('reportcat', [['courts', 'Courts'], ['players', 'Players']], reportCat, 'Show')}${reportCat === 'courts' ? courtReport() : playerReport()}</div>`;
}
function courtReport() {
  const { chart, quiet } = dash;
  const first = quiet && chart.findIndex((r) => r.start === quiet.start_hour);
  const count = quiet && chart.filter((r) => r.start >= quiet.start_hour && r.end <= quiet.end_hour).length;
  const cells = chart.map((r, i) => `<span class="t" style="grid-area:${i + 2}/1">${hour(r.start)}</span>${r.days.map((v, d) => `<span class="cell ${v >= .12 ? 'up' : ''} ${v > .4 ? 'hot' : ''}" style="--v:${v};--p:${v > .4 ? 45 + (v - .4) * 90 : v * 55};grid-area:${i + 2}/${d + 2}" title="${day(addDays(week, d))}, ${hour(r.start)} to ${hour(r.end)}: ${pct(v)}% booked">${pct(v)}</span>`).join('')}`).join('');
  return `<section class="slab dark finding"><div>
      <h2>${quiet ? `Weekdays ${hour(quiet.start_hour)} to ${hour(quiet.end_hour)} sit ${pct(1 - quiet.full)}% empty` : 'No quiet hours stand out yet'}</h2>
      <p>${quiet ? (covered(dash) ? 'A double-stamp offer is already running for these hours.' : 'That’s the average over the last 4 weeks. Give regulars a reason to come then.') : 'Once a few weeks of bookings are in, your emptiest weekday hours show up here.'}</p>
      <button class="btn ${covered(dash) ? '' : 'go'}" data-do="promo">${covered(dash) ? 'Add another offer' : 'Offer double stamps'}</button></div>
    <div><div class="weeknav"><button class="btn deep" data-week="-7" aria-label="Previous week">←</button><b>${week === thisWeek() ? 'This week' : `Week of ${day(week, { month: 'short', day: 'numeric' })}`}, % booked</b><button class="btn deep" data-week="7" aria-label="Next week">→</button></div>
      <div class="heat">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => `<span style="grid-area:1/${i + 2}">${n}</span>`).join('')}${cells}${quiet ? `<i class="ring" style="grid-area:${first + 2}/2/span ${count}/span 5"></i>` : ''}</div></div></section>`;
}
function playerReport() {
  const { stats: st, top, away } = dash;
  const figure = (n, label) => `<div class="slab"><b>${n}</b><span>${label}</span></div>`;
  const row = (m, note, end) => `<li><button data-open="${m.id}"><span class="face-s">${avatar(m.look)}</span><span class="grow"><b>${esc(m.name)}</b><small>${note}</small></span><span class="num">${end}</span></button></li>`;
  return `<div class="figures">${figure(st.members, 'cards given out')}${figure(st.visits_7d, 'visits in 7 days')}${figure(st.weekly_regulars, 'weekly regulars')}${figure(`${st.active_30d ? pct(st.returned_30d / st.active_30d) : 0}%`, 'came back within 30 days')}${figure(st.rewards_waiting, 'rewards not used yet')}${figure(st.games_saved_30d, 'games saved in 30 days')}</div>
    <div class="halves">${fold('top', 'Top players', 'Last 30 days', top.length ? `<ul class="people">${top.map((m, i) => row(m, plural(m.visits, 'visit'), `#${i + 1}`)).join('')}</ul>` : '<p class="muted">No visits in the last 30 days.</p>')}
    ${fold('away', 'Worth a message', away.length || 'None', away.length ? `<p class="muted">Used to come often, but not in the last 2 weeks.</p><ul class="people">${away.map((m) => row(m, `${plural(m.visits, 'visit')}, last ${ago(m.last)}`, 'Open')).join('')}</ul>` : '<p class="muted">All your regulars came in the last 2 weeks.</p>')}</div>
    <section class="slab export"><div><h2>Player list</h2><p class="muted">Names, numbers and visits, for Excel or Google Sheets.</p></div><a class="btn small" href="/api/owner/players.csv" download>Download</a></section>`;
}
const thisWeek = () => addDays(dash.today, 1 - (new Date(`${dash.today}T00:00:00Z`).getUTCDay() || 7));

export function ownerClicks(b) {
  const d = b.dataset;
  const again = (draw, name) => busy(null, async () => { await draw(); $(`[data-${name}="${d[name]}"]`)?.focus({ preventScroll: true }); });
  if (d.groupcat) { groupCat = d.groupcat; again(group, 'groupcat'); }
  else if (d.reportcat) { reportCat = d.reportcat; again(dashboard, 'reportcat'); }
  else if (d.week) { week = addDays(week, Number(d.week)); again(dashboard, 'week'); }
  else if (d.do === 'promo') promoDialog(view() === 'group' ? room : dash);
  else if (d.endpromo) dialog('<h2>End this offer?</h2><p>Visits go back to one stamp each. Stamps already given stay.</p><div class="actions"><button type="button" class="btn" data-close>Keep it</button><button type="submit" class="btn rosy">End offer</button></div>', async () => { await api(`/api/owner/promos/${d.endpromo}/end`, {}); await group(); toast('Offer ended.'); });
  else if (d.takedown) dialog('<h2>Take this post down?</h2><p>Players won’t see it any more. A booked court stays booked.</p><div class="actions"><button type="button" class="btn" data-close>Keep it</button><button type="submit" class="btn rosy">Take down</button></div>', async () => { await api(`/api/group/${d.takedown}/remove`, {}); await group(); toast('Taken down.'); });
}
