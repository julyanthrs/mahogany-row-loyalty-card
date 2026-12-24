import { isLook } from '../public/js/looks.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp, phone } from '../src/app.js';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const PW = 'rally-all-day';
// Monday 4 Jan 2027, 3 PM in Manila
const MON_3PM = Date.parse('2027-01-04T15:00:00+08:00');

async function world(t, start = MON_3PM) {
  const db = openDb(':memory:');
  const w = { db, now: start };
  const server = createApp({ db, clock: () => w.now, setupCode: 'CODE1234' }).listen(0);
  await new Promise((r) => server.once('listening', r));
  t.after(() => { server.closeAllConnections(); server.close(); db.close(); });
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
  assert.equal((await w.owner.post('/api/setup', { code: 'code1234', business_name: 'Rally', password: 'long-enough-pw', pin: '123456' })).status, 201);
  w.staff = w.client();
  assert.equal((await w.staff.post('/api/staff/login', { secret: '123456' })).data.role, 'staff');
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

test('dashboard finds the empty weekday mornings', async (t) => {
  const w = await world(t);
  assert.equal((await w.owner.get('/api/owner/dashboard')).data.quiet, null);
  for (let d = 1; d <= 28; d++) for (let h = 12; h < 21; h++) for (const c of [1, 2]) {
    w.db.run('INSERT INTO bookings (court, date, hour, guest_name, created_at) VALUES (?,?,?,?,?)', c, new Date(Date.parse('2027-01-04') - d * DAY).toISOString().slice(0, 10), h, 'x', 0);
  }
  const { quiet, chart } = (await w.owner.get('/api/owner/dashboard?week=2026-12-30')).data;
  assert.deepEqual([quiet.start_hour, quiet.end_hour, quiet.days.length], [6, 12, 5]);
  assert.equal(chart.length, 5);
  assert.ok(Math.abs(chart[2].days[0] - 2 / 3) < 1e-9);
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
  assert.equal((await nobody.post('/api/setup', { code: 'CODE1234', business_name: 'X', password: 'long-enough-pw', pin: '123456' })).status, 409);
  const form = await fetch(`${w.base}/api/join`, { method: 'POST', body: new URLSearchParams({ name: 'x' }) });
  assert.equal(form.status, 415, 'plain cross-site forms are refused');
  assert.equal((await ana.post('/api/me/push', { subscription: { endpoint: 'https://127.0.0.1/x', keys: { p256dh: 'a', auth: 'b' } } })).status, 400);
  for (let i = 0; i < 8; i++) assert.equal((await nobody.post('/api/staff/login', { secret: '000000' })).status, 401);
  assert.equal((await nobody.post('/api/staff/login', { secret: '123456' })).status, 429);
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
  assert.equal(w.db.get('SELECT COUNT(*) n FROM members').n, 2);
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

test('deleting your account frees your courts and your places in games', async (t) => {
  const w = await world(t);
  const [ana, ben] = [await w.join('Ana'), await w.join('Ben')];
  for (const c of [ana, ben]) await c.stamp();
  const date = new Date(w.now + 3 * DAY).toISOString().slice(0, 10);
  const book = async (c, hour) => { const r = await c.post('/api/bookings', { court: 1, date, hour }); assert.ok(r.status < 300, JSON.stringify(r.data)); return (await c.me()).bookings.find((b) => b.hour === hour).id; };
  const bens = await book(ben, 10);
  await book(ana, 12);
  w.db.run("INSERT INTO bookings (court, date, hour, member_id, created_at) VALUES (1, '2020-01-01', 9, ?, 0)", ana.id);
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
  assert.deepEqual({ ...w.db.get("SELECT member_id, guest_name FROM bookings WHERE date = '2020-01-01'") }, { member_id: null, guest_name: 'Past player' });
  assert.equal(w.db.get('SELECT COUNT(*) n FROM bookings WHERE member_id = ?', ana.id).n, 0);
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
