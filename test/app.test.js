import { isLook } from '../public/js/looks.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { localDb } from '../scripts/local-db.js';
import { restore } from '../src/backup.js';
import { createApp, phone } from '../src/app.js';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const PW = 'rally-all-day';
// Monday 4 Jan 2027, 3 PM in Manila
const MON_3PM = Date.parse('2027-01-04T15:00:00+08:00');

async function world(t, start = MON_3PM) {
  const db = await localDb();
  const w = { db, now: start };
  const server = createApp({ db, clock: () => w.now, setupCode: 'CODE1234' }).listen(0);
  await new Promise((r) => server.once('listening', r));
  t.after(async () => { server.closeAllConnections(); server.close(); await db.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  w.base = base;
  w.client = () => {
    const jar = {};
    const call = async (method, url, body) => {
      const res = await fetch(base + url, {
        method, redirect: 'manual', body: body && JSON.stringify(body),
        headers: { ...(body && { 'Content-Type': 'application/json' }), cookie: Object.entries(jar).map((c) => c.join('=')).join('; ') },
      });
      for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar[k] = v; }
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data, headers: res.headers };
    };
    return { jar, get: (u) => call('GET', u), post: (u, b = {}) => call('POST', u, b) };
  };
  w.owner = w.client();
  assert.equal((await w.owner.post('/api/setup', { code: 'code1234', business_name: 'Rally', password: 'long-enough-pw', pin: '482913' })).status, 201);
  w.staff = w.client();
  assert.equal((await w.staff.post('/api/staff/login', { secret: '482913' })).data.role, 'staff');
  let n = 0;
  w.join = async (name) => {
    const c = w.client();
    const r = await c.post('/api/join', { name, phone: `0917000${String(1000 + n++)}`, password: PW, consent: true });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    c.me = async () => (await c.get('/api/me')).data;
    c.id = (await w.staff.get(`/api/staff/code/${(await c.me()).code}`)).data.id;
    c.stamp = (who = w.staff, body = {}) => who.post(`/api/staff/members/${c.id}/stamp`, body);
    return c;
  };
  return w;
}

test('ten visits: free paddle at 5, free court at 10, then a new card', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana Reyes');
  const earned = {};
  for (let i = 1; i <= 11; i++) {
    const r = await ana.stamp();
    assert.equal(r.status, 200);
    if (r.data.result.earned.length) earned[i] = r.data.result.earned;
    w.now += DAY;
    if (i === 10) assert.equal((await ana.me()).card.pos, 10, 'a full card stays on show');
  }
  assert.deepEqual(earned, { 5: ['Free paddle rental'], 10: ['Free 1 hour court'] });
  const me = await ana.me();
  assert.equal(me.card.pos, 1);
  assert.equal(me.card.card_no, 2);
  assert.equal(me.card.rewards.length, 2);
});

test('one visit is stamped once; only the owner can override', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  const both = await Promise.all([ana.stamp(), ana.stamp()]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await ana.stamp(w.staff, { force: true })).status, 403);
  assert.equal((await ana.stamp(w.owner, { force: true })).status, 200);
  w.now += 4 * HOUR;
  assert.equal((await ana.stamp()).status, 200);
});

test('double stamps apply Mon-Fri before noon only, and can cross a reward', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  const promo = { days: [1, 2, 3, 4, 5], start_hour: 6, end_hour: 12, multiplier: 2, start_date: '2027-01-04', end_date: '2027-01-10', message: 'Morning games?' };
  assert.equal((await w.staff.post('/api/owner/promos', promo)).status, 403);
  assert.equal((await w.owner.post('/api/owner/promos', promo)).status, 201);
  const at = async (iso) => { w.now = Date.parse(`${iso}+08:00`); return (await ana.stamp()).data.result; };
  assert.equal((await at('2027-01-05T06:00:00')).stamps, 2);
  assert.equal((await at('2027-01-06T11:59:00')).stamps, 2);
  assert.equal((await at('2027-01-07T12:00:00')).stamps, 1, 'noon is too late');
  assert.equal((await at('2027-01-09T09:00:00')).stamps, 1, 'Saturday');
  assert.equal((await at('2027-01-11T09:00:00')).stamps, 1, 'after the end date');
  assert.equal((await ana.me()).card.pos, 7);
  assert.equal((await ana.me()).card.rewards.length, 1);
});

test('rewards work once, and a used reward blocks undo', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  for (let i = 0; i < 4; i++) { await ana.stamp(); w.now += DAY; }
  await ana.stamp();
  assert.equal((await w.staff.post(`/api/staff/members/${ana.id}/undo`)).data.member.card.pos, 4);
  assert.equal((await ana.me()).card.rewards.length, 0, 'undo takes the unused reward back');
  await ana.stamp();
  const id = (await ana.me()).card.rewards[0].id;
  const uses = await Promise.all([1, 2].map(() => w.staff.post(`/api/staff/rewards/${id}/redeem`)));
  assert.deepEqual(uses.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await w.staff.post(`/api/staff/members/${ana.id}/undo`)).status, 409);
  assert.equal((await ana.me()).card.pos, 5);
});

test('someone backs out: the group fills the spot and the court stays booked', async (t) => {
  const w = await world(t);
  const [mika, paolo, late, stranger] = [await w.join('Mika Santos'), await w.join('Paolo Lim'), await w.join('Late Cruz'), await w.join('New Person')];
  for (const c of [mika, paolo, late]) await c.stamp();
  await mika.post('/api/bookings', { court: 1, date: '2027-01-05', hour: 18 });
  const game = (await mika.me()).bookings[0];
  assert.equal((await paolo.post(`/api/bookings/${game.id}/find-player`, { needed: 1 })).status, 404, 'not your booking');
  assert.equal((await mika.post(`/api/bookings/${game.id}/find-player`, { needed: 1 })).status, 201);
  assert.equal((await stranger.get('/api/group')).status, 403, 'regulars only');
  const post = (await paolo.get('/api/group')).data.posts[0];
  assert.equal(post.by, 'Mika S.');
  const race = await Promise.all([paolo.post(`/api/group/${post.id}/join`), late.post(`/api/group/${post.id}/join`)]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await mika.me()).bookings[0].looking.joined.length, 1);
  assert.equal((await w.owner.get('/api/owner/dashboard')).data.stats.games_saved_30d, 1);
  const winner = race[0].status === 200 ? paolo : late;
  assert.equal((await winner.me()).joined.length, 1);
  await winner.post(`/api/group/${post.id}/leave`);
  assert.equal((await paolo.get('/api/group')).data.posts[0].status, 'open');
  assert.equal((await mika.me()).bookings.length, 1);
});

test('bookings: no double booking, weekly repeats, limits and past times', async (t) => {
  const w = await world(t);
  const [a, b] = [await w.join('Ana'), await w.join('Ben')];
  const slot = { court: 2, date: '2027-01-06', hour: 19 };
  const race = await Promise.all([a.post('/api/bookings', slot), b.post('/api/bookings', slot)]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  await w.staff.post('/api/staff/bookings', { court: 1, date: '2027-01-15', hour: 8, name: 'Walk-in' });
  const weekly = await a.post('/api/bookings', { court: 1, date: '2027-01-08', hour: 8, weekly: true });
  assert.deepEqual(weekly.data, { booked: ['2027-01-08', '2027-01-22', '2027-01-29'], skipped: ['2027-01-15'] });
  for (const bad of [{ ...slot, date: '2027-01-04', hour: 9 }, { ...slot, court: 9 }, { ...slot, hour: 23 }, { ...slot, date: '2027-02-30' }, { ...slot, date: '2028-01-01' }]) {
    assert.equal((await a.post('/api/bookings', bad)).status, 400, JSON.stringify(bad));
  }
  let last;
  for (let h = 6; h < 16; h++) last = await b.post('/api/bookings', { court: 3, date: '2027-01-07', hour: h });
  assert.equal(last.status, 409);
  assert.match(last.data.error, /8 upcoming/);
});

test('staff bookings: the week at a glance, walk-ins and who is who', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  const date = new Date(w.now + 3 * DAY).toISOString().slice(0, 10);
  await ana.post('/api/bookings', { court: 1, date, hour: 10 });
  assert.equal((await w.staff.post('/api/staff/bookings', { court: 2, date, hour: 10, name: 'Walk In' })).status, 201);
  assert.equal((await w.staff.post('/api/staff/bookings', { court: 2, date, hour: 10, name: 'Late' })).status, 409);
  const s = (await w.staff.get(`/api/staff/bookings?date=${date}`)).data;
  assert.equal(s.week.length, 7);
  assert.equal(new Date(s.week[0].date).getUTCDay(), 1, 'weeks start on Monday');
  assert.deepEqual(s.week.filter((d) => d.booked), [{ date, booked: 2 }]);
  const [a, b] = s.bookings.sort((x, y) => x.court - y.court);
  assert.deepEqual([a.name, a.phone, isLook(a.look)], ['Ana', '639170001000', true]);
  assert.deepEqual([b.name, b.phone, b.look, b.member_id], ['Walk In', null, null, null]);
  assert.equal((await ana.get(`/api/staff/bookings?date=${date}`)).status, 401);
});

test('staff can book for a player, move the game, tick them off and close courts', async (t) => {
  const w = await world(t);
  const [ana, ben] = [await w.join('Ana'), await w.join('Ben')];
  for (const c of [ana, ben]) await c.stamp();
  const date = '2027-01-06';
  const day = async (d = date) => (await w.staff.get(`/api/staff/bookings?date=${d}`)).data;
  assert.equal((await w.staff.post('/api/staff/bookings', { court: 1, date, hour: 10, hours: 2, member_id: ana.id })).status, 201);
  assert.deepEqual((await ana.me()).bookings.map((b) => [b.court, b.hour]), [[1, 10], [1, 11]]);
  assert.match((await w.staff.post('/api/staff/bookings', { court: 1, date, hour: 9, hours: 3, name: 'Too long' })).data.error, /10 AM/);
  assert.equal((await day()).bookings.length, 2, 'nothing is half booked');

  const game = (await ana.me()).bookings[0];
  await ana.post(`/api/bookings/${game.id}/find-player`, { needed: 1 });
  const post = (await ben.get('/api/group')).data.posts[0];
  await ben.post(`/api/group/${post.id}/join`);
  const move = (x) => w.staff.post(`/api/staff/bookings/${game.id}/move`, x);
  assert.equal((await move({ court: 1, date, hour: 11 })).status, 409);
  assert.equal((await move({ court: 3, date: '2027-01-07', hour: 18 })).status, 200);
  assert.deepEqual((await ben.me()).joined.map((j) => [j.date, j.hour, j.court]), [['2027-01-07', 18, 3]], 'the player who joined moves along');
  assert.match((await ben.get('/api/group')).data.posts[0].body, /Jan 7, 6 PM/);

  const close = (x) => w.staff.post('/api/staff/blocks', { date, courts: [1, 2], from: 10, to: 12, reason: 'Repairs', ...x });
  assert.deepEqual((await close()).data, { closed: 3, booked: 1 }, 'Ana’s 11 AM game stays');
  assert.equal((await ben.post('/api/bookings', { court: 2, date, hour: 10 })).status, 409);
  assert.equal((await close()).status, 409, 'nothing left to close');
  for (const bad of [{ courts: [] }, { courts: [9] }, { from: 12 }, { date: '2027-01-01' }, { reason: ' ' }]) assert.equal((await close(bad)).status, 400, JSON.stringify(bad));
  const s = await day();
  const shut = s.bookings.filter((b) => b.block);
  assert.equal(s.week.find((d) => d.date === date).booked, 1, 'closed hours don’t count as booked');
  assert.equal((await w.owner.get(`/api/owner/dashboard?week=${date}`)).data.chart[1].days[2], 1 / 12);
  assert.equal((await w.staff.post(`/api/staff/bookings/${shut[0].id}/cancel`)).status, 404, 'a closed hour isn’t a booking');
  assert.equal((await w.staff.post(`/api/staff/blocks/${shut[0].block}/open`, { id: shut[0].id })).data.opened, 1);
  assert.equal((await w.staff.post(`/api/staff/blocks/${shut[0].block}/open`)).data.opened, 2);
  assert.equal((await w.staff.post(`/api/staff/blocks/${shut[0].block}/open`)).status, 404);

  const left = (await day()).bookings[0];
  await w.staff.post(`/api/staff/bookings/${left.id}/arrived`);
  assert.ok((await day()).bookings[0].arrived_at);
  await w.staff.post(`/api/staff/bookings/${left.id}/arrived`, { here: false });
  w.now = Date.parse('2027-01-06T10:30:00+08:00');
  await ana.stamp();
  assert.ok((await day()).bookings[0].arrived_at, 'a stamp at the counter counts as arriving');
  assert.equal((await ana.post(`/api/staff/bookings/${left.id}/arrived`)).status, 401);
});

test('staff can make a card and fix a wrong number', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana'); // 0917 000 1000
  const make = (x) => w.staff.post('/api/staff/members', { name: 'Lola Cruz', phone: '0918 555 0000', consent: true, ...x });
  assert.equal((await make({ consent: false })).status, 400);
  assert.equal((await make({ phone: '0917 000 1000' })).status, 409);
  const made = await make();
  assert.equal(made.status, 201);
  assert.ok(!JSON.stringify(made.data).includes('password'));
  const { url } = (await w.staff.post(`/api/staff/members/${made.data.id}/reset`)).data;
  const lola = w.client();
  assert.equal((await lola.post('/api/reset', { token: url.split('#reset=')[1], password: PW })).status, 200);
  assert.equal((await lola.get('/api/me')).data.name, 'Lola Cruz');
  const edit = (x) => w.staff.post(`/api/staff/members/${made.data.id}/edit`, { name: 'Lola Cruz', phone: '0918 555 0000', ...x });
  assert.equal((await edit({ phone: '0917 000 1000' })).status, 409);
  assert.equal((await edit({ name: 'Lola Reyes', phone: '0918 555 0009' })).data.member.phone, '639185550009');
  assert.equal((await w.client().post('/api/login', { phone: '0918 555 0009', password: PW })).status, 200);
  assert.equal((await ana.post('/api/staff/members', { name: 'X', phone: '0918 555 0001', consent: true })).status, 401);
});

test('booking rules, notices, group posts and the player list belong to the owner', async (t) => {
  const w = await world(t);
  const ana = await w.join('=Ana "A"');
  await ana.stamp();
  const s = (await w.owner.get('/api/owner/settings')).data;
  const devices = async () => (await w.owner.get('/api/staff/devices')).data.length;
  assert.equal(await devices(), 2);
  const save = (x) => w.owner.post('/api/owner/settings', { ...s, ...x });
  assert.equal((await save({ cancel_hours: 24, book_ahead: 3, notice: 'Closed Friday' })).status, 200);
  assert.equal((await ana.me()).notice, 'Closed Friday');
  assert.equal((await ana.post('/api/bookings', { court: 1, date: '2027-01-08', hour: 10 })).status, 400, 'too far ahead');
  assert.equal((await w.staff.post('/api/staff/bookings', { court: 1, date: '2027-03-08', hour: 10, name: 'Event' })).status, 201, 'staff can');
  for (const date of ['2027-01-05', '2027-01-06']) await ana.post('/api/bookings', { court: 1, date, hour: 10 });
  const [soon, later] = (await ana.me()).bookings;
  assert.deepEqual([soon.can_cancel, later.can_cancel], [false, true]);
  assert.equal((await ana.post(`/api/bookings/${soon.id}/cancel`)).status, 409);
  assert.equal((await ana.post(`/api/bookings/${later.id}/cancel`)).status, 200);
  await save({ booking_on: false });
  assert.equal((await ana.post('/api/bookings', { court: 1, date: '2027-01-06', hour: 10 })).status, 403);

  assert.equal((await w.staff.post('/api/owner/news', { body: 'Hi' })).status, 403);
  assert.equal((await w.owner.post('/api/owner/news', { body: 'New nets!' })).data.sent_to, 1);
  const post = (await ana.get('/api/group')).data.posts[0];
  assert.deepEqual([post.kind, post.by, post.mine], ['news', null, false]);
  assert.equal((await w.owner.get('/api/owner/group')).data.posts.length, 1);
  assert.equal((await ana.post(`/api/group/${post.id}/remove`)).status, 403);
  assert.equal((await w.owner.post(`/api/group/${post.id}/remove`)).status, 200);

  assert.equal((await w.staff.get('/api/owner/players.csv')).status, 403);
  const csv = (await w.owner.get('/api/owner/players.csv')).data;
  assert.match(csv, /"'=Ana ""A""","0917 000 1000","2027-01-04","1"/, 'a name can’t become a formula');
  assert.equal((await w.owner.post('/api/owner/staff-logout')).status, 200);
  assert.equal((await w.staff.get('/api/staff/members')).status, 401);
  assert.equal(await devices(), 1, 'only the owner’s own device is left');
});

test('the team: everyone has their own PIN, and can change only their own', async (t) => {
  const w = await world(t);
  assert.equal((await w.staff.post('/api/owner/team', { name: 'Bea', pin: '731904' })).status, 403);
  assert.equal((await w.owner.post('/api/owner/team', { name: 'Bea', pin: '111111' })).status, 400, 'too easy');
  assert.equal((await w.owner.post('/api/owner/team', { name: 'Bea', pin: '482913' })).status, 409, 'the shared PIN');
  assert.equal((await w.owner.post('/api/owner/team', { name: 'Bea', pin: '731904' })).status, 201);
  assert.equal((await w.owner.post('/api/owner/team', { name: 'bea', pin: '731905' })).status, 409, 'same name');
  assert.equal((await w.owner.post('/api/owner/team', { name: 'Carlo', pin: '731904' })).status, 409, 'same PIN');
  assert.equal((await w.owner.post('/api/owner/team', { name: 'Carlo', pin: '605182' })).status, 201);

  const bea = w.client();
  const tablet = w.client();
  await bea.post('/api/staff/login', { secret: '731904' });
  await tablet.post('/api/staff/login', { secret: '731904', device: 'Front desk' });
  const s = (await bea.get('/api/staff/session')).data;
  assert.deepEqual([s.role, s.who, s.own_pin], ['staff', 'Bea', true]);
  assert.deepEqual((await bea.get('/api/staff/devices')).data.map((d) => [d.device, d.here]), [[null, true], ['Front desk', false]]);

  assert.equal((await w.staff.post('/api/staff/pin', { current: '482913', pin: '918273' })).status, 403, 'the shared PIN is the owner’s to change');
  assert.equal((await bea.post('/api/staff/pin', { current: '000000', pin: '918273' })).status, 403);
  assert.equal((await bea.post('/api/staff/pin', { current: '731904', pin: '605182' })).status, 409, 'Carlo has it');
  assert.equal((await bea.post('/api/staff/pin', { current: '731904', pin: '918273' })).status, 200);
  assert.equal((await bea.get('/api/staff/members')).status, 200, 'this device stays logged in');
  assert.equal((await tablet.get('/api/staff/members')).status, 401, 'the other one doesn’t');
  assert.equal((await tablet.post('/api/staff/login', { secret: '731904' })).status, 401);
  assert.equal((await tablet.post('/api/staff/login', { secret: '918273' })).status, 200);

  const team = (await w.owner.get('/api/owner/team')).data;
  assert.deepEqual(team.map((p) => [p.name, p.devices]), [['Bea', 2], ['Carlo', 0]]);
  assert.deepEqual(Object.keys(team[0]).sort(), ['created_at', 'devices', 'id', 'look', 'name', 'seen_at'], 'no PINs leave the server');
  assert.equal((await w.owner.post(`/api/owner/team/${team[0].id}`, { name: 'Beatriz' })).status, 200);
  assert.equal((await bea.get('/api/staff/session')).data.who, 'Beatriz', 'a new name keeps them logged in');
  assert.equal((await w.owner.post(`/api/owner/team/${team[0].id}/remove`)).status, 200);
  assert.equal((await bea.get('/api/staff/members')).status, 401);
  assert.equal((await bea.post('/api/staff/login', { secret: '918273' })).status, 401);
});

test('devices: see them, name them and log them out', async (t) => {
  const w = await world(t);
  await w.owner.post('/api/owner/team', { name: 'Bea', pin: '731904' });
  const bea = w.client();
  await bea.post('/api/staff/login', { secret: '731904' });
  assert.equal((await w.owner.post('/api/staff/devices/name', { name: 'Office laptop' })).status, 200);
  const all = (await w.owner.get('/api/staff/devices')).data;
  assert.deepEqual([all[0].device, all[0].here, all[0].who], ['Office laptop', true, 'Owner']);
  assert.deepEqual(all.slice(1).map((d) => d.who).sort(), ['Bea', 'Shared PIN']);
  assert.ok(!all.some((d) => d.token_hash), 'nothing that could be used to log in');

  assert.deepEqual((await w.staff.get('/api/staff/devices')).data.map((d) => d.who), ['Shared PIN']);
  assert.equal((await bea.post(`/api/staff/devices/${all[0].id}/logout`)).status, 404, 'staff can’t log the owner out');
  assert.equal((await w.owner.post(`/api/staff/devices/${all.find((d) => d.who === 'Bea').id}/logout`)).status, 200);
  assert.equal((await bea.get('/api/staff/members')).status, 401);

  const home = w.client();
  await home.post('/api/staff/login', { secret: 'long-enough-pw' });
  assert.equal((await w.staff.post('/api/owner/password', { current: 'long-enough-pw', password: 'another-long-one' })).status, 403);
  assert.equal((await w.owner.post('/api/owner/password', { current: 'nope', password: 'another-long-one' })).status, 403);
  assert.equal((await w.owner.post('/api/owner/password', { current: 'long-enough-pw', password: 'short' })).status, 400);
  assert.equal((await w.owner.post('/api/owner/password', { current: 'long-enough-pw', password: 'another-long-one' })).status, 200);
  assert.equal((await home.get('/api/owner/team')).status, 401);
  assert.equal((await home.post('/api/staff/login', { secret: 'another-long-one' })).status, 200);

  assert.equal((await w.owner.post('/api/owner/pin', { pin: '640271' })).status, 200);
  assert.equal((await w.staff.get('/api/staff/members')).status, 401, 'the old shared PIN is out');
  assert.equal((await w.staff.post('/api/staff/login', { secret: '640271' })).status, 200);
});

test('what staff can do is up to the owner, and the activity list shows who did it', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana Reyes');
  await w.owner.post('/api/owner/team', { name: 'Bea', pin: '731904' });
  const bea = w.client();
  await bea.post('/api/staff/login', { secret: '731904' });
  assert.equal((await ana.stamp(bea)).status, 200);
  await bea.post('/api/staff/bookings', { court: 2, date: '2027-01-05', hour: 9, name: 'Walk In' });
  const id = (await bea.get('/api/staff/bookings?date=2027-01-05')).data.bookings[0].id;

  const s = (await w.owner.get('/api/owner/settings')).data;
  assert.equal((await w.owner.post('/api/owner/settings', { ...s, shared_pin: false, lock_minutes: 15, staff_can: { cancel: false, close: false, edit: false, reset: false } })).status, 200);
  const now = (await bea.get('/api/staff/session')).data;
  assert.deepEqual([now.can.cancel, now.lock_minutes], [false, 15]);
  assert.equal((await w.staff.get('/api/staff/members')).status, 401, 'shared log-ins end when the shared PIN is turned off');
  assert.equal((await w.staff.post('/api/staff/login', { secret: '482913' })).status, 403);
  const block = { date: '2027-01-05', courts: [1], from: 9, to: 10, reason: 'Repairs' };
  w.now += HOUR;
  for (const [url, body] of [[`bookings/${id}/cancel`], [`bookings/${id}/move`, { court: 1, date: '2027-01-05', hour: 9 }], ['blocks', block], [`members/${ana.id}/edit`, { name: 'X', phone: '0917 000 1000' }], [`members/${ana.id}/reset`]]) {
    assert.equal((await bea.post(`/api/staff/${url}`, body)).status, 403, url);
  }
  assert.equal((await w.owner.post('/api/staff/blocks', block)).status, 201, 'the owner always can');
  const card = (await bea.post('/api/staff/members', { name: 'New', phone: '0918 555 0101', consent: true })).data;
  assert.equal((await bea.post(`/api/staff/members/${card.id}/reset`)).status, 200, 'a new card still gets its first code');

  assert.equal((await bea.get('/api/owner/activity')).status, 403);
  const { rows, people } = (await w.owner.get('/api/owner/activity')).data;
  assert.ok(people.includes('Bea') && people.includes('Owner'));
  assert.ok(rows.some((r) => r.who === 'Bea' && r.what === 'Added 1 stamp' && r.name === 'Ana Reyes'));
  assert.ok((await w.owner.get('/api/owner/activity?who=Bea')).data.rows.every((r) => r.who === 'Bea'));
  await w.owner.post(`/api/staff/members/${ana.id}/delete`);
  assert.ok(!(await w.owner.get('/api/owner/activity')).data.rows.some((r) => r.name === 'Ana Reyes'), 'their lines go with their card');
});

test('a backup is a complete copy that opens on its own', async (t) => {
  const w = await world(t);
  await w.join('Ana Reyes');
  assert.equal((await w.staff.get('/api/owner/backup')).status, 403);
  const res = await fetch(`${w.base}/api/owner/backup`, { headers: { cookie: Object.entries(w.owner.jar).map((c) => c.join('=')).join('; ') } });
  assert.match(res.headers.get('content-disposition'), /mahogany-backup-2027-01-04\.json/);
  const backup = await res.json();
  const copy = await localDb();
  t.after(() => copy.close());
  await restore(copy, backup);
  assert.equal((await copy.get('SELECT name FROM members')).name, 'Ana Reyes');
  assert.equal(copy.getKey('business').business_name, 'Rally', 'settings come back too');
  for (const table of Object.keys(backup.tables)) {
    assert.deepEqual(await copy.all(`SELECT * FROM ${table} ORDER BY 1, 2`), await w.db.all(`SELECT * FROM ${table} ORDER BY 1, 2`), table);
  }
  await copy.run("INSERT INTO staff (name, pin, created_at) VALUES ('After restore', 'x', 0)"); // new ids carry on after the old ones
  await assert.rejects(restore(copy, backup), /already has data/);
});

test('reports: who comes most, and which regulars stopped coming', async (t) => {
  const w = await world(t);
  const [ana, ben] = [await w.join('Ana'), await w.join('Ben')];
  for (let i = 0; i < 3; i++) { await ana.stamp(); w.now += DAY; }
  w.now += 14 * DAY;
  await ben.stamp();
  await w.owner.post('/api/staff/login', { secret: 'long-enough-pw' }); // two weeks on, the owner logs in again
  const { top, away } = (await w.owner.get('/api/owner/dashboard')).data;
  assert.deepEqual(top.map((m) => [m.name, m.visits]), [['Ana', 3], ['Ben', 1]]);
  assert.deepEqual(away.map((m) => m.name), ['Ana']);
});

test('dashboard finds the empty weekday mornings', async (t) => {
  const w = await world(t);
  assert.equal((await w.owner.get('/api/owner/dashboard')).data.quiet, null);
  for (let d = 1; d <= 28; d++) for (let h = 12; h < 21; h++) for (const c of [1, 2, 3]) {
    await w.db.run('INSERT INTO bookings (court, date, hour, guest_name, created_at) VALUES (?,?,?,?,?)', c, new Date(Date.parse('2027-01-04') - d * DAY).toISOString().slice(0, 10), h, 'x', 0);
  }
  const { quiet, chart } = (await w.owner.get('/api/owner/dashboard?week=2026-12-30')).data;
  assert.deepEqual([quiet.start_hour, quiet.end_hour, quiet.days.length], [6, 12, 5]);
  assert.equal(chart.length, 5);
  assert.ok(Math.abs(chart[2].days[0] - 3 / 4) < 1e-9);
});

test('who can do what', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  const nobody = w.client();
  assert.equal((await nobody.get('/api/me')).status, 401);
  assert.equal((await ana.stamp(ana)).status, 401, 'customers can’t stamp themselves');
  assert.equal((await ana.stamp(nobody)).status, 401);
  assert.equal((await w.staff.get('/api/owner/dashboard')).status, 403);
  assert.equal((await w.staff.post(`/api/staff/members/${ana.id}/delete`)).status, 403);
  assert.equal((await nobody.post('/api/setup', { code: 'CODE1234', business_name: 'X', password: 'long-enough-pw', pin: '482913' })).status, 409);
  const form = await fetch(`${w.base}/api/join`, { method: 'POST', body: new URLSearchParams({ name: 'x' }) });
  assert.equal(form.status, 415, 'plain cross-site forms are refused');
  assert.equal((await ana.post('/api/me/push', { subscription: { endpoint: 'https://127.0.0.1/x', keys: { p256dh: 'a', auth: 'b' } } })).status, 400);
  for (let i = 0; i < 8; i++) assert.equal((await nobody.post('/api/staff/login', { secret: '000000' })).status, 401);
  assert.equal((await nobody.post('/api/staff/login', { secret: '482913' })).status, 429);
});

test('one number, one account, however it is typed', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana'); // 0917 000 1000
  const other = w.client();
  const card = { name: 'T', password: PW, consent: true };
  for (const p of ['09170001000', '+63 917 000 1000', '9170001000', '+63 0917-000-1000', '0063 917 000 1000']) {
    assert.equal((await other.post('/api/join', { ...card, phone: p })).status, 409, p);
  }
  assert.equal((await other.post('/api/join', { ...card, phone: '0917 000 100' })).status, 400, 'a digit short is a typo, not a new number');
  const race = await Promise.all([1, 2, 3].map(() => w.client().post('/api/join', { ...card, phone: '0918 555 0000' })));
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal((await w.db.get('SELECT COUNT(*) n FROM members')).n, 2);
  for (const bad of [{ consent: false }, { password: 'short' }, { password: '09185550001' }, { password: 'Password' }, { password: undefined }]) {
    assert.equal((await other.post('/api/join', { ...card, phone: '0918 555 0001', ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await ana.me()).name, 'Ana');
});

test('log in with number and password on a new phone, and log out', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  await ana.stamp();
  const phone2 = w.client();
  assert.equal((await phone2.post('/api/login', { phone: '0917 000 1000', password: 'not-it-at-all' })).status, 401);
  assert.equal((await phone2.post('/api/login', { phone: '0917 999 9999', password: PW })).data.error, 'Wrong number or password.');
  assert.equal((await phone2.post('/api/login', { phone: '+63 917 000 1000', password: PW })).status, 200);
  assert.equal((await phone2.get('/api/me')).data.card.pos, 1);
  assert.ok(!JSON.stringify((await phone2.get('/api/me')).data).includes('password'));
  assert.equal((await phone2.get('/manifest.webmanifest')).data.start_url, '/card');
  const old = { ...phone2.jar };
  assert.equal((await phone2.post('/api/logout')).status, 200);
  phone2.jar.card = old.card;
  assert.equal((await phone2.get('/api/me')).status, 401, 'the old cookie is dead');
  assert.equal((await ana.get('/api/me')).status, 200, 'the other phone stays in');
  const guess = w.client();
  for (let i = 0; i < 8; i++) assert.equal((await guess.post('/api/login', { phone: '0917 000 1000', password: `guess-${i}-xx` })).status, 401);
  assert.equal((await guess.post('/api/login', { phone: '0917 000 1000', password: PW })).status, 429);
});

test('changing or resetting a password logs out the other phones', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  const phone2 = w.client();
  const login = (c, password) => c.post('/api/login', { phone: '0917 000 1000', password });
  await login(phone2, PW);
  assert.equal((await ana.post('/api/me/password', { current: 'wrong-one', password: 'brand-new-pw' })).status, 403);
  assert.equal((await ana.post('/api/me/password', { current: PW, password: 'brand-new-pw' })).status, 200);
  assert.equal((await ana.get('/api/me')).status, 200);
  assert.equal((await phone2.get('/api/me')).status, 401);
  assert.equal((await login(phone2, PW)).status, 401);

  assert.equal((await ana.post(`/api/staff/members/${ana.id}/reset`)).status, 401, 'only staff can start a reset');
  const code = async () => (await w.staff.post(`/api/staff/members/${ana.id}/reset`)).data.url.split('#reset=')[1];
  const first = await code();
  const second = await code();
  const phone3 = w.client();
  const reset = (token, password = 'from-the-counter') => phone3.post('/api/reset', { token, password });
  assert.equal((await reset(first)).status, 410, 'a newer code replaces the old one');
  assert.equal((await reset(second, 'short')).status, 400);
  const twice = await Promise.all([reset(second), reset(second)]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 410], 'works once');
  assert.equal((await phone3.get('/api/me')).status, 200);
  assert.equal((await ana.get('/api/me')).status, 401);
  const late = await code();
  w.now += 16 * 60e3;
  assert.equal((await reset(late)).status, 410, 'expires');
  assert.equal((await w.owner.post(`/api/staff/members/${ana.id}/delete`)).status, 200);
  assert.equal((await phone3.get('/api/me')).status, 401);
});

test('profile: name, number and look', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  const ben = await w.join('Ben'); // 0917 000 1001
  const first = (await ana.me()).look;
  assert.ok(isLook(first));
  assert.equal((await ana.post('/api/me/name', { name: '  Zoe   Cruz ' })).status, 200);
  assert.deepEqual([(await ana.me()).name, (await ana.me()).look], ['Zoe Cruz', first], 'a new name keeps the same player');
  assert.equal((await ana.post('/api/me/name', { name: ' ' })).status, 400);

  const look = 'blush.hoodie.dark.crown.butter.shades.sky';
  assert.equal((await ana.post('/api/me/look', { look })).status, 200);
  assert.equal((await ana.me()).look, look);
  assert.equal((await w.staff.get('/api/staff/members?q=Zoe')).data[0].look, look, 'staff see it too');
  for (const bad of ['dark.none.lime.none.lime.none.lime', 'lime.none.lime', 'lime.none.lime.none.lime.none."><b>', 'lime.constructor.lime.none.lime.none.lime', null, {}]) {
    assert.equal((await ana.post('/api/me/look', { look: bad })).status, 400, String(bad));
  }

  const phone2 = w.client();
  await phone2.post('/api/login', { phone: '0917 000 1000', password: PW });
  const move = (number, current = PW) => ana.post('/api/me/phone', { phone: number, current });
  assert.equal((await move('0918 222 3333', 'wrong-one')).status, 403);
  assert.equal((await move('+63 917 000 1001')).status, 409, 'Ben has that number');
  assert.equal((await move('0917 000 1000')).status, 400, 'already theirs');
  assert.equal((await move('0918 222 3333')).status, 200);
  assert.equal((await ana.me()).phone, '639182223333');
  assert.equal((await phone2.get('/api/me')).status, 401, 'other phones are logged out');
  assert.equal((await phone2.post('/api/login', { phone: '0917 000 1000', password: PW })).status, 401);
  assert.equal((await phone2.post('/api/login', { phone: '0918 222 3333', password: PW })).status, 200);
  assert.equal((await w.client().post('/api/join', { name: 'New', phone: '0917 000 1000', password: PW, consent: true })).status, 201, 'the old number is free');
  assert.equal((await ben.me()).name, 'Ben');
});

test('looks: every piece has its picture, and any shade works except a body too dark for eyes', async (t) => {
  const { existsSync } = await import('node:fs');
  const { DYES, CLOTHES, HATS, GLASSES } = await import('../public/js/looks.js');
  const has = (f) => assert.ok(existsSync(new URL(`../public/art/me/${f}.webp`, import.meta.url)), f);
  for (const piece of [...Object.keys(CLOTHES), ...Object.keys(HATS), 'paddle'].filter((k) => k !== 'none')) {
    for (const dye of Object.keys(DYES)) has(`${piece}-${dye}`);
    has(`tint/${piece}`);
    if (piece === 'paddle') has('tint/paddle-trim'); else if (piece !== 'headband') { has(`tint/${piece}-cream`); has(`tint/${piece}-dark`); }
  }
  Object.keys(GLASSES).filter((k) => k !== 'none').forEach(has);
  has('tint/body'); has('tint/body-trim');
  const w = await world(t);
  const ana = await w.join('Ana');
  const look = '#a1b2c3.varsity.#000000.ears.lime.hearts.#ffffff';
  assert.equal((await ana.post('/api/me/look', { look })).status, 200);
  assert.equal((await ana.get('/api/me')).data.look, look);
  for (const bad of ['#050505.none.lime.none.lime.none.lime', 'lime.none.#12345.none.lime.none.lime', 'lime.none.lime.none.lime.#123456.lime', 'lime.none.#"><img.none.lime.none.lime']) assert.equal((await ana.post('/api/me/look', { look: bad })).status, 400, bad);
});

test('deleting your account frees your courts and your places in games', async (t) => {
  const w = await world(t);
  const [ana, ben] = [await w.join('Ana'), await w.join('Ben')];
  for (const c of [ana, ben]) await c.stamp();
  const date = new Date(w.now + 3 * DAY).toISOString().slice(0, 10);
  const book = async (c, hour) => { const r = await c.post('/api/bookings', { court: 1, date, hour }); assert.ok(r.status < 300, JSON.stringify(r.data)); return (await c.me()).bookings.find((b) => b.hour === hour).id; };
  const bens = await book(ben, 10);
  await book(ana, 12);
  await w.db.run("INSERT INTO bookings (court, date, hour, member_id, created_at) VALUES (1, '2020-01-01', 9, ?, 0)", ana.id);
  await ben.post(`/api/bookings/${bens}/find-player`, { needed: 1 });
  const game = (await ana.get('/api/group')).data.posts.find((p) => p.kind === 'player');
  assert.equal((await ana.post(`/api/group/${game.id}/join`)).data.full, true);

  assert.equal((await ana.post('/api/me/delete', { current: 'wrong-one' })).status, 403);
  assert.equal((await ana.get('/api/me')).status, 200);
  const live = await Promise.all([ana, ben].map((c) => fetch(`${w.base}/api/me/live`, { headers: { cookie: `card=${c.jar.card}` } })));
  assert.equal((await ana.post('/api/me/delete', { current: PW })).status, 200);
  await live[0].text(); // her open card is hung up, and the server stays up
  await live[1].body.cancel();
  assert.equal((await ana.get('/api/me')).status, 401);
  assert.equal((await ana.post('/api/login', { phone: '0917 000 1000', password: PW })).status, 401);
  const again = (await ben.get('/api/group')).data.posts.find((p) => p.id === game.id);
  assert.deepEqual([again.status, again.joined.length], ['open', 0], 'Ben’s game is open again');
  await book(ben, 12); // Ana's old slot
  assert.deepEqual({ ...(await w.db.get("SELECT member_id, guest_name FROM bookings WHERE date = '2020-01-01'")) }, { member_id: null, guest_name: 'Past player' });
  assert.equal((await w.db.get('SELECT COUNT(*) n FROM bookings WHERE member_id = ?', ana.id)).n, 0);
});

test('settings change the card, and an open card updates live', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  const s = (await w.owner.get('/api/owner/settings')).data;
  assert.equal((await w.owner.post('/api/owner/settings', { ...s, rewards: [{ at: 12, label: 'Too far' }] })).status, 400);
  assert.equal((await w.owner.post('/api/owner/settings', { ...s, messenger_url: 'javascript:alert(1)' })).status, 400);
  assert.equal((await w.owner.post('/api/owner/settings', { ...s, card_size: 6, rewards: [{ at: 1, label: 'Hello drink' }, { at: 6, label: 'Free hour' }] })).status, 200);
  const live = await fetch(`${w.base}/api/me/live`, { headers: { cookie: `card=${ana.jar.card}` } });
  const reader = live.body.pipeThrough(new TextDecoderStream()).getReader();
  await reader.read();
  await ana.stamp();
  let seen = '';
  while (!seen.includes('"stamp"')) seen += (await reader.read()).value;
  assert.match(seen, /Hello drink/);
  await reader.cancel();
  assert.equal((await ana.me()).card.size, 6);
});

test('phone numbers are stored one way', () => {
  for (const p of ['0917 123 4567', '+63 917 123 4567', '9171234567', '639171234567', '+63 (0) 917 123 4567']) assert.equal(phone(p), '639171234567');
  assert.equal(phone('+1 415 555 0100'), '14155550100');
  for (const p of ['123', '0917 123 456', '0917 123 45678', '02 8123 4567', '']) assert.throws(() => phone(p), p);
});

test('two people take the same slot at once: one wins and one booking is stored', async (t) => {
  const w = await world(t);
  const slot = { court: 4, date: '2027-01-05', hour: 17 };
  const both = await Promise.all([
    w.staff.post('/api/staff/bookings', { ...slot, name: 'First' }),
    w.owner.post('/api/staff/bookings', { ...slot, name: 'Second' }),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await w.db.get("SELECT COUNT(*) n FROM bookings WHERE court = 4 AND status = 'active'")).n, 1);
});

test('a reward redeemed twice at once is given once and logged once', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  for (let i = 0; i < 5; i++) { await ana.stamp(); w.now += DAY; }
  const { id } = (await ana.me()).card.rewards[0];
  const both = await Promise.all([w.staff, w.owner].map((who) => who.post(`/api/staff/rewards/${id}/redeem`)));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await w.db.get("SELECT COUNT(*) n FROM activity WHERE what LIKE 'Gave a reward%'")).n, 1);
});

test('a transaction that fails leaves nothing behind', async (t) => {
  const w = await world(t);
  await assert.rejects(w.db.tx(async (tx) => {
    await tx.run("INSERT INTO staff (name, pin, created_at) VALUES ('Ghost', 'x', 0)");
    throw new Error('stop');
  }), /stop/);
  assert.equal((await w.db.get('SELECT COUNT(*) n FROM staff')).n, 0);
  // and through a route: the second hour is taken, so the first one isn't kept either
  await w.staff.post('/api/staff/bookings', { court: 1, date: '2027-01-05', hour: 10, name: 'A' });
  assert.equal((await w.staff.post('/api/staff/bookings', { court: 1, date: '2027-01-05', hour: 9, hours: 2, name: 'B' })).status, 409);
  assert.equal((await w.db.get('SELECT COUNT(*) n FROM bookings')).n, 1);
});

test('every app table has RLS on, no policies, and nothing anon can touch', async (t) => {
  const w = await world(t);
  const tables = await w.db.all("SELECT c.relname AS name, c.relrowsecurity AS rls FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' ORDER BY 1");
  assert.deepEqual(tables.map((x) => x.name), ['activity', 'bookings', 'joins', 'members', 'posts', 'promos', 'push_subs', 'resets', 'rewards', 'sessions', 'settings', 'staff', 'todos', 'visits']);
  assert.ok(tables.every((x) => x.rls), 'RLS is on everywhere');
  assert.deepEqual((await w.db.all("SELECT tablename FROM pg_policies WHERE schemaname = 'public'")).map((p) => p.tablename), ['todos']);
  for (const role of ['anon', 'authenticated']) {
    for (const { name } of tables.filter((x) => x.name !== 'todos')) {
      for (const can of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
        assert.equal((await w.db.get('SELECT has_table_privilege(?, ?, ?) AS ok', role, name, can)).ok, false, `${role} ${can} ${name}`);
      }
    }
    const seqs = await w.db.all("SELECT relname AS name FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'S'");
    for (const { name } of seqs) assert.equal((await w.db.get('SELECT has_sequence_privilege(?, ?::regclass, \'USAGE\') AS ok', role, name)).ok, false, `${role} ${name}`);
  }
  await w.db.pglite.exec('SET ROLE anon');
  await assert.rejects(w.db.all('SELECT * FROM members'), /permission denied/);
  assert.equal((await w.db.all('SELECT title FROM todos')).length, 1);
  await assert.rejects(w.db.run("INSERT INTO todos (title) VALUES ('x')"), /permission denied/);
  await w.db.pglite.exec('RESET ROLE');
});

test('ids and text that Postgres would choke on are a clean “not found”, not a crash', async (t) => {
  const w = await world(t);
  const ana = await w.join('Ana');
  for (const url of ['/api/staff/members/abc', '/api/staff/members/1.5', '/api/staff/members/99999999999999999999', '/api/staff/code/%00']) {
    assert.equal((await w.staff.get(url)).status, 404, url);
  }
  assert.equal((await w.staff.post('/api/staff/rewards/abc/redeem')).status, 409);
  assert.equal((await w.staff.post('/api/staff/blocks/abc/open')).status, 404);
  assert.equal((await ana.post('/api/bookings/abc/cancel')).status, 404);
  assert.equal((await ana.post('/api/me/name', { name: 'A\u0000na' })).status, 200);
});

test('a card deleted while its owner is mid-action gives a clean answer, not a crash', async (t) => {
  const w = await world(t);
  // Deletes the card just as the action's transaction is about to start.
  const vanish = (id) => {
    const tx = w.db.tx;
    w.db.tx = async (fn) => { w.db.tx = tx; await w.db.run('DELETE FROM members WHERE id = ?', id); return tx(fn); };
  };
  const host = await w.join('Host');
  await host.stamp();
  await host.post('/api/bookings', { court: 1, date: '2027-01-05', hour: 18 });
  await host.post(`/api/bookings/${(await host.me()).bookings[0].id}/find-player`, { needed: 1 });
  const post = (await host.get('/api/group')).data.posts[0];
  for (const [name, action, want] of [
    ['join', (c) => c.post(`/api/group/${post.id}/join`), 401],
    ['group post', (c) => c.post('/api/group', { body: 'hi' }), 401],
    ['staff booking', (c) => w.staff.post('/api/staff/bookings', { court: 2, date: '2027-01-05', hour: 9, member_id: c.id }), 404],
    ['reset code', (c) => w.staff.post(`/api/staff/members/${c.id}/reset`), 404],
  ]) {
    const c = await w.join(name);
    await c.stamp();
    vanish(c.id);
    assert.equal((await action(c)).status, want, name);
  }
  // Deleted just after the booking is saved, before the activity line is written.
  const late = await w.join('Late');
  const tx = w.db.tx;
  w.db.tx = async (fn) => { w.db.tx = tx; const out = await tx(fn); await w.db.run('DELETE FROM members WHERE id = ?', late.id); return out; };
  assert.equal((await w.staff.post('/api/staff/bookings', { court: 3, date: '2027-01-05', hour: 9, member_id: late.id })).status, 201);
});

test('two people can’t end up with the same PIN, even when saved at once', async (t) => {
  const w = await world(t);
  const add = (name) => w.owner.post('/api/owner/team', { name, pin: '731904' });
  assert.deepEqual((await Promise.all([add('Bea'), add('Carlo')])).map((r) => r.status).sort(), [201, 409]);
  const both = await Promise.all([w.owner.post('/api/owner/pin', { pin: '640271' }), w.owner.post('/api/owner/team', { name: 'Dino', pin: '640271' })]);
  assert.equal(both.filter((r) => r.status === 409).length, 1, 'the shared PIN counts too');
});
