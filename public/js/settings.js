// Settings. The owner gets every page; staff get their own PIN and devices.
import { avatar, firstLook } from './looks.js';
import { session, start, view } from './staff.js';
import { $, $$, api, esc, toast, busy, hour, ago, plural, dialog } from './ui.js';

const PAGES = [
  ['card', 'Card', 'newcard', 'Stamps and rewards'],
  ['courts', 'Courts', 'calendar', 'Hours and booking'],
  ['players', 'Players', 'bell', 'Notice, group, poster'],
  ['team', 'Team', 'player1', 'People and their PINs'],
  ['security', 'Security', 'key', 'Codes and devices'],
  ['activity', 'Activity', 'clipboard', 'Who did what'],
];
const CAN = [
  ['cancel', 'Move and cancel games', 'They can always add new bookings.'],
  ['close', 'Close courts', 'For repairs, events or holidays.'],
  ['edit', 'Change a player’s name or number', 'Players log in with their number.'],
  ['reset', 'Help with forgotten passwords', 'Shows a code the player scans.'],
];
const LOCKS = [[0, 'Never'], [5, 'After 5 minutes'], [15, 'After 15 minutes'], [30, 'After 30 minutes'], [60, 'After 1 hour'], [120, 'After 2 hours']];

let page = 'card';
let dirty = false;
let team = [];
let devices = [];
let who = ''; // whose activity is showing
export const unsaved = () => dirty;
export const discard = () => { dirty = false; };

const face = (name) => `<span class="face-s">${avatar(firstLook(name))}</span>`;
const seen = (ms) => (!ms ? 'Not used yet' : Date.now() - ms < 3 * 60e3 ? 'Active now' : `Active ${ago(ms)}`);
const pinField = (name, label, hint = '') => `<div class="field"><label for="p-${name}">${label}</label><span class="secret"><input id="p-${name}" name="${name}" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required><button type="button" data-peek aria-label="Show ${label.toLowerCase()}">Show</button></span>${hint ? `<small>${hint}</small>` : ''}</div>`;
const wordField = (name, label, kind, hint = '') => `<div class="field"><label for="p-${name}">${label}</label><span class="secret"><input id="p-${name}" name="${name}" type="password" autocomplete="${kind}" autocapitalize="none" maxlength="200" required><button type="button" data-peek aria-label="Show ${label.toLowerCase()}">Show</button></span>${hint ? `<small>${hint}</small>` : ''}</div>`;
const buttons = (go, cls = 'go') => `<div class="actions"><button type="button" class="btn" data-close>Back</button><button type="submit" class="btn ${cls}">${go}</button></div>`;
const row = (art, title, note, action) => `<li>${art}<span class="grow"><b>${title}</b><small>${note}</small></span>${action}</li>`;
const chip = (art) => `<span class="chip"><img src="/art/${art}.webp" alt=""></span>`;
const box = (title, body, note = '') => `<section class="slab box"><div class="boxhead"><h2>${title}</h2>${note ? `<p class="muted">${note}</p>` : ''}</div>${body}</section>`;

// ---- Devices, for everyone ----
async function drawDevices() {
  devices = await api('/api/staff/devices');
  const el = $('#devices');
  if (!el) return;
  const others = devices.filter((d) => !d.here).length;
  el.innerHTML = `<ul class="setrows">${devices.map((d) => row(chip('tablet'), esc(d.device || d.agent || 'Unnamed device'),
    `${session.role === 'owner' ? `${esc(d.who)}, ` : ''}${d.device && d.agent ? `${esc(d.agent)}, ` : ''}${d.here ? 'in use now' : seen(d.seen_at).toLowerCase()}`.replace(/^./, (c) => c.toUpperCase()),
    d.here ? '<span class="thisone">This device</span><button type="button" class="btn small" data-set="namedevice">Name it</button>' : `<button type="button" class="btn small rosy" data-set="outdevice" data-id="${d.id}">Log out</button>`).replace('<li>', d.here ? '<li class="mine">' : '<li>')).join('')}</ul>
    ${others && session.role === 'owner' ? '<button type="button" class="btn small rosy" data-set="outall">Log out all other devices</button>' : ''}`;
}

// ---- Staff ----
async function staffSettings() {
  $('#view').innerHTML = `<div class="stack page"><h1>Settings</h1>
    <section class="slab dark hello">${face(session.who)}<div><h2>${session.own_pin ? esc(session.who) : 'Shared PIN'}</h2><p class="muted">${session.own_pin ? 'What you do at the counter is saved under your name.' : 'This device uses the PIN everyone shares. Ask the owner for one of your own, then you can change it here.'}</p></div>${session.own_pin ? '<button class="btn go" data-set="mypin">Change my PIN</button>' : ''}</section>
    ${box(session.own_pin ? 'Your devices' : 'This device', '<div id="devices" class="stack snug"></div>', session.own_pin ? 'Everywhere you’re logged in. Log out any you don’t recognize, then change your PIN.' : '')}
    ${box('What you can do', `<ul class="cans">${[['Stamp cards and give rewards', true], ['Make new cards', true], ['Book courts', true], ...CAN.map(([k, t]) => [t, session.can[k]])].map(([t, on]) => `<li class="${on ? 'on' : ''}">${t}${on ? '' : '<small>Ask the owner</small>'}</li>`).join('')}</ul>`)}</div>`;
  await drawDevices();
}

// ---- Owner ----
const rewardRow = (r = { at: '', label: '' }) => `<div class="reward-row"><label class="field"><span>Stamp</span><input type="number" name="r_at" min="1" max="20" value="${r.at}" required></label><label class="field"><span>Reward</span><input name="r_label" maxlength="50" value="${esc(r.label)}" required></label><button type="button" data-set="droprow" aria-label="Remove reward">×</button></div>`;
const toggle = (name, title, note, on) => `<label class="switch"><span><b>${title}</b><br><span class="muted">${note}</span></span><input type="checkbox" role="switch" name="${name}" ${on ? 'checked' : ''}></label>`;

export async function settings() {
  if (session.role !== 'owner') return staffSettings();
  const s = await api('/api/owner/settings');
  if (view() !== 'settings') return;
  dirty = false;
  const num = (k, label, min, max, help = '') => `<label class="field"><span>${label}</span><input type="number" inputmode="numeric" name="${k}" min="${min}" max="${max}" value="${s[k]}" required>${help ? `<small>${help}</small>` : ''}</label>`;
  const hrs = (k, label, a, b) => `<label class="field"><span>${label}</span><select name="${k}">${Array.from({ length: b - a + 1 }, (_, i) => a + i).map((h) => `<option value="${h}" ${h === s[k] ? 'selected' : ''}>${h === 24 ? 'Midnight' : hour(h)}</option>`).join('')}</select></label>`;
  const locks = LOCKS.some(([n]) => n === s.lock_minutes) ? LOCKS : [...LOCKS, [s.lock_minutes, `After ${s.lock_minutes} minutes`]];
  const part = (k, body) => `<div class="stack" data-page="${k}" ${k === page ? '' : 'hidden'}>${body}</div>`;
  $('#view').innerHTML = `<form class="stack page setpage" id="settings" novalidate><h1>Settings</h1>
    <div class="setnav" role="group" aria-label="Settings for">${PAGES.map(([k, t, art, note]) => `<button type="button" data-setcat="${k}" aria-pressed="${k === page}"><img src="/art/${art}.webp" alt=""><span><b>${t}</b><small>${note}</small></span></button>`).join('')}</div>
    ${part('card', `${box('Stamp card', `<label class="field"><span>Business name</span><input name="business_name" maxlength="40" value="${esc(s.business_name)}" required></label><div class="two nums">${num('card_size', 'Stamps per card', 3, 20)}${num('cooldown_hours', 'Hours between stamps', 0, 72, 'So one visit isn’t stamped twice.')}</div>`)}
      ${box('Rewards', `<div class="stack" id="rewards">${s.rewards.map(rewardRow).join('')}</div><button type="button" class="btn small" data-set="addrow">Add a reward</button>`)}`)}
    ${part('courts', `${box('Courts and hours', `<div class="two nums">${num('courts', 'Courts', 1, 20)}${num('players', 'Players per game', 2, 12)}${hrs('open_hour', 'Opens', 0, 23)}${hrs('close_hour', 'Closes', 1, 24)}</div><label class="field"><span>Time zone</span><input name="timezone" value="${esc(s.timezone)}" required></label>`)}
      ${box('Online booking', `${toggle('booking_on', 'Customers can book', 'Turn off to take bookings at the counter only.', s.booking_on)}
        <div class="two nums">${num('book_ahead', 'Days ahead they can book', 1, 90)}${num('max_upcoming', 'Games one person can hold', 1, 50)}</div>${num('cancel_hours', 'Hours before a game they can still cancel', 0, 72, '0 lets them cancel until it starts.')}`)}`)}
    ${part('players', `${box('Notice', `<label class="field"><span>Shown on every customer’s card</span><textarea name="notice" maxlength="160" placeholder="Closed on New Year’s Day.">${esc(s.notice)}</textarea><small>Leave empty for no notice.</small></label>`)}
      ${box('Players’ group', `${num('regular_after', 'Visits before someone can join', 0, 50)}<label class="field"><span>Messenger group link (optional)</span><input name="messenger_url" type="url" value="${esc(s.messenger_url)}" placeholder="https://m.me/j/…"></label>`)}
      ${box('Web address and poster', `<label class="field"><span>Address customers use</span><input name="public_url" type="url" value="${esc(s.public_url)}" placeholder="https://card.yourbusiness.com"><small>Goes into the poster’s QR code. Now: ${esc(s.origin)}</small></label><a class="btn small" href="/poster">Print counter poster</a>`)}`)}
    ${part('team', `${box('Your team', '<div id="team" class="stack snug"></div>', 'Give each person their own PIN. Activity then shows who did what, and you can remove one person without changing everyone’s PIN.')}
      ${box('What staff can do', CAN.map(([k, t, note]) => toggle(`can_${k}`, t, note, s.staff_can[k] !== false)).join(''), 'You can always do all of these yourself.')}`)}
    ${part('security', `${box('Passwords and PINs', `<ul class="setrows">${row(chip('key'), 'Owner password', 'Opens everything, including these settings.', '<button type="button" class="btn small" data-set="ownerpass">Change</button>')}${row(chip('player2'), 'Shared staff PIN', 'One PIN for anyone without their own.', '<button type="button" class="btn small" data-set="sharedpin">Change</button>')}</ul>
        ${toggle('shared_pin', 'Allow the shared PIN', 'Turn off once everyone on the team has their own.', s.shared_pin)}`)}
      ${box('Auto-lock', `<label class="field"><span>Ask for a PIN again when nobody is using the counter</span><select name="lock_minutes">${locks.map(([n, t]) => `<option value="${n}" ${n === s.lock_minutes ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`)}
      ${box('Logged-in devices', '<div id="devices" class="stack snug"></div>', 'Log out any you don’t recognize, then change the PIN or password it used.')}
      ${box('Backup', '<a class="btn small" href="/api/owner/backup" download>Download a backup</a>', 'A JSON file with every card, visit, booking and setting. It holds names, numbers, password hashes and keys, so keep it somewhere private. The README says how to restore it.')}`)}
    ${part('activity', '<div id="activity" class="stack"></div>')}
    <div class="save slab dark" hidden><p role="status">You have unsaved changes</p><button type="button" class="btn deep small" data-set="undo">Undo</button><button class="btn go small">Save settings</button></div></form>`;
  const form = $('#settings');
  form.addEventListener('input', (e) => { if (e.target.name) touched(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); save(form, s); });
  await Promise.all([drawTeam(), drawDevices(), page === 'activity' && drawActivity()]);
}
function save(form, was) {
  const wrong = $(':invalid:not(fieldset)', form);
  if (wrong) { pick(wrong.closest('[data-page]').dataset.page); wrong.reportValidity(); return; }
  const f = new FormData(form);
  const body = Object.fromEntries(['business_name', 'timezone', 'messenger_url', 'public_url', 'notice'].map((k) => [k, f.get(k)]));
  for (const k of ['card_size', 'cooldown_hours', 'courts', 'players', 'open_hour', 'close_hour', 'max_upcoming', 'regular_after', 'book_ahead', 'cancel_hours', 'lock_minutes']) body[k] = Number(f.get(k));
  for (const k of ['booking_on', 'shared_pin']) body[k] = f.has(k);
  body.staff_can = Object.fromEntries(CAN.map(([k]) => [k, f.has(`can_${k}`)]));
  const labels = f.getAll('r_label');
  body.rewards = f.getAll('r_at').map((a, i) => ({ at: Number(a), label: labels[i] }));
  const send = async () => { await api('/api/owner/settings', body); dirty = false; await start(); toast('Settings saved.'); };
  if (was.shared_pin && !body.shared_pin) {
    dialog(`<h2>Turn off the shared PIN?</h2><p>${team.length ? 'Every device that used it is logged out. From then on, people need their own PIN.' : 'Nobody on the team has their own PIN yet, so only you could log in.'}</p>${buttons('Turn off and save', 'rosy')}`, send);
  } else busy($('.save .go'), send);
}
function touched() {
  dirty = true;
  $('.save').hidden = false;
}
function pick(k) {
  page = k;
  $$('[data-page]').forEach((p) => { p.hidden = p.dataset.page !== k; });
  $$('[data-setcat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.setcat === k));
  if (k === 'activity') busy(null, drawActivity);
}

async function drawTeam() {
  team = await api('/api/owner/team');
  const el = $('#team');
  if (!el) return;
  el.innerHTML = `${team.length ? `<ul class="setrows">${team.map((p) => row(face(p.name), esc(p.name), p.devices ? `${plural(p.devices, 'device')}, ${seen(p.seen_at).toLowerCase()}` : 'Not logged in', `<button type="button" class="btn small" data-set="person" data-id="${p.id}" aria-label="Edit ${esc(p.name)}">Edit</button>`)).join('')}</ul>` : '<p class="empty">Nobody has their own PIN yet. Everyone uses the shared one.</p>'}
    <button type="button" class="btn go small" data-set="addperson">Add someone</button>`;
}
function editPerson(p) {
  const d = dialog(`<h2>${p ? `Edit ${esc(p.name)}` : 'Add someone to the team'}</h2><label class="field"><span>Name</span><input name="name" maxlength="40" autocomplete="off" value="${esc(p?.name)}" required ${p ? '' : 'autofocus'}></label>
    ${pinField('pin', p ? 'New PIN (optional)' : 'PIN', p ? 'Leave empty to keep it. A new one logs them out everywhere.' : '6 digits. Tell it to them in person. They can change it in Settings.')}
    ${buttons(p ? 'Save' : 'Add them')}${p ? '<button type="button" class="linkish danger" data-remove>Remove from the team</button>' : ''}`, async (f) => {
    await api(`/api/owner/team${p ? `/${p.id}` : ''}`, { name: f.get('name'), pin: f.get('pin') });
    await Promise.all([drawTeam(), drawDevices()]);
    toast(p ? 'Saved.' : `${f.get('name').trim()} can log in with that PIN.`);
  });
  if (!p) return;
  $('[name=pin]', d).required = false;
  $('[data-remove]', d).addEventListener('click', () => {
    d.close();
    dialog(`<h2>Remove ${esc(p.name)}?</h2><p>They’re logged out everywhere and their PIN stops working. What they did stays in Activity.</p>${buttons('Remove', 'rosy')}`, async () => {
      await api(`/api/owner/team/${p.id}/remove`, {});
      await Promise.all([drawTeam(), drawDevices()]);
      toast(`${p.name} was removed.`);
    });
  });
}
async function drawActivity() {
  const a = await api(`/api/owner/activity${who ? `?who=${encodeURIComponent(who)}` : ''}`);
  const el = $('#activity');
  if (!el) return;
  const days = Map.groupBy(a.rows, (r) => new Date(r.at).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }));
  const time = (at) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  el.innerHTML = `<section class="slab box"><div class="boxhead"><h2>Activity</h2><p class="muted">The last 80 things done at the counter. Kept for 90 days.</p></div>
    <label class="field"><span>Show</span><select id="who"><option value="">Everyone</option>${a.people.map((p) => `<option ${p === who ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
    ${a.rows.length ? [...days].map(([d, rows]) => `<div class="logday"><h3>${d}</h3><ul>${rows.map((r) => `<li><time>${time(r.at)}</time><span class="grow"><b>${esc(r.what)}</b><small>${esc(r.who)}${r.name ? ` for ${esc(r.name)}` : ''}</small></span></li>`).join('')}</ul></div>`).join('') : '<p class="empty">Nothing yet. Stamps, bookings and log-ins show here as they happen.</p>'}</section>`;
  $('#who').addEventListener('change', (e) => { who = e.target.value; busy(null, async () => { await drawActivity(); $('#who').focus(); }); });
}

// Returns true when the button belonged to this page.
export function settingsClicks(b) {
  const d = b.dataset;
  if (d.setcat) { pick(d.setcat); return true; }
  const act = {
    addrow() { if ($$('.reward-row').length >= 6) return toast('A card can have 6 rewards at most.', true); $('#rewards').insertAdjacentHTML('beforeend', rewardRow()); $('.reward-row:last-child input').focus(); touched(); },
    droprow() { b.closest('.reward-row').remove(); touched(); },
    undo: () => busy(b, settings),
    addperson: () => editPerson(),
    person: () => editPerson(team.find((p) => p.id === Number(d.id))),
    mypin: () => dialog(`<h2>Change your PIN</h2>${pinField('current', 'Current PIN')}${pinField('pin', 'New PIN', '6 digits. Your other devices are logged out.')}${buttons('Change PIN')}`, async (f) => {
      await api('/api/staff/pin', { current: f.get('current'), pin: f.get('pin') });
      await drawDevices();
      toast('Your PIN is changed.');
    }),
    sharedpin: () => dialog(`<h2>Change the shared PIN</h2>${pinField('pin', 'New PIN', '6 digits. Every device that used the old one has to enter it again.')}${buttons('Change PIN')}`, async (f) => {
      await api('/api/owner/pin', { pin: f.get('pin') });
      await drawDevices();
      toast('The shared PIN is changed.');
    }),
    ownerpass: () => dialog(`<h2>Change the owner password</h2>${wordField('current', 'Current password', 'current-password')}${wordField('password', 'New password', 'new-password', 'At least 10 characters. Your other devices are logged out.')}${buttons('Change password')}`, async (f) => {
      await api('/api/owner/password', { current: f.get('current'), password: f.get('password') });
      await drawDevices();
      toast('The owner password is changed.');
    }),
    namedevice: () => dialog(`<h2>Name this device</h2><label class="field"><span>Name</span><input name="name" maxlength="40" autocomplete="off" placeholder="Front desk tablet" value="${esc(devices.find((x) => x.here)?.device)}" required autofocus></label>${buttons('Save')}`, async (f) => {
      const name = f.get('name').trim();
      await api('/api/staff/devices/name', { name });
      localStorage.setItem('device', name); // kept for the next log-in here
      await drawDevices();
      toast('Saved.');
    }),
    outdevice() {
      const x = devices.find((v) => v.id === Number(d.id));
      dialog(`<h2>Log out this device?</h2><p>${esc(x.device || x.agent || 'Unnamed device')} (${esc(x.who)}) has to enter a PIN or password again.</p>${buttons('Log it out', 'rosy')}`, async () => {
        await api(`/api/staff/devices/${x.id}/logout`, {});
        await Promise.all([drawDevices(), session.role === 'owner' && drawTeam()]);
        toast('Logged out.');
      });
    },
    outall: () => dialog(`<h2>Log out all other devices?</h2><p>Everyone except you on this device has to log in again.</p>${buttons('Log them out', 'rosy')}`, async () => {
      await api('/api/owner/staff-logout', {});
      await Promise.all([drawDevices(), drawTeam()]);
      toast('All other devices are logged out.');
    }),
  }[d.set];
  if (act) act();
  return Boolean(act);
}
