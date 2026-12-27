import express from 'express';
import QRCode from 'qrcode';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Oops } from './errors.js';
import { token, sha, cardCode, hashSecret, checkSecret, startSession, readSession, limiter, agentName } from './auth.js';
import { local, addDays, isDate, monday, hourLabel, dayLabel } from './time.js';
import { addVisit, undoVisit, redeem, cardOf, activePromo, occupancy, quietHours, stats, people } from './loyalty.js';
import { DEFAULTS } from './db.js';
import { backup } from './backup.js';
import { createNotifier } from './notify.js';
import { isLook, firstLook } from '../public/js/looks.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAFF_AHEAD = 365; // staff can book further ahead than customers

// ---- Input checks ----------------------------------------------------------
const text = (v, name, max, min = 1) => {
  const s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (s.length < min) throw new Oops(400, `${name} is missing.`);
  if (s.length > max) throw new Oops(400, `${name} is too long (${max} characters at most).`);
  return s;
};
const int = (v, name, min, max) => {
  if (!Number.isInteger(v) || v < min || v > max) throw new Oops(400, `${name} must be a whole number from ${min} to ${max}.`);
  return v;
};
const date = (v, name = 'Date') => {
  if (!isDate(v)) throw new Oops(400, `${name} isn’t a valid date.`);
  return v;
};
const link = (v, name) => {
  if (!v) return '';
  try {
    const u = new URL(v);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href.replace(/\/$/, '');
  } catch { /* reported below */ }
  throw new Oops(400, `${name} must be a full link starting with https://`);
};
// One number, one account: every way of typing a number has to end up as the same digits.
export function phone(v) {
  const raw = String(v ?? '').trim();
  let d = raw.replace(/\D/g, '').replace(/^00/, '');
  const abroad = /^(\+|00)/.test(raw) && !d.startsWith('63');
  if (abroad && d.length >= 8 && d.length <= 15) return d;
  d = d.replace(/^63/, '').replace(/^0/, '');
  if (abroad || !/^9\d{9}$/.test(d)) throw new Oops(400, 'Enter a full mobile number, like 0917 123 4567.');
  return `63${d}`;
}
const COMMON = new Set(['12345678', '123456789', '1234567890', '11111111', '00000000', '87654321', 'password', 'password1', 'qwertyui', 'qwerty123', 'iloveyou', 'pickleball']);
const newPassword = (v, number) => {
  if (typeof v !== 'string' || v.length < 8) throw new Oops(400, 'Use at least 8 characters for your password.');
  if (v.length > 200) throw new Oops(400, 'That password is too long (200 characters at most).');
  const digits = v.replace(/\D/g, '');
  if (COMMON.has(v.toLowerCase()) || (digits.length === v.length && digits.endsWith(number.slice(-10)))) throw new Oops(400, 'That password is too easy to guess. Pick another one.');
  return v;
};
// An id from the address or the body. Anything that can't be one matches no row instead of upsetting Postgres.
const rowId = (v) => (Number.isSafeInteger(Number(v)) ? Number(v) : 0);
// Turns Postgres's “already taken” (unique index) error into the message people see.
const unique = (message) => (e) => { throw e.code === '23505' ? new Oops(409, message) : e; };
const shortName = (name) => {
  const [first, ...rest] = name.split(' ');
  return rest.length ? `${first} ${rest.at(-1)[0].toUpperCase()}.` : first;
};

export function createApp({ db, clock = Date.now, setupCode = null, trustProxy = false, contact = 'mailto:owner@example.com', cookiePrefix = '' }) {
  const app = express();
  const note = createNotifier(db, { contact });
  const logins = limiter(8, 15 * 60e3, 'Too many wrong tries. Wait 15 minutes, then try again.');
  const manyLogins = limiter(100, 15 * 60e3, 'Too many wrong tries. Wait 15 minutes, then try again.');
  const joins = limiter(60, 3600e3, 'Too many new cards from this connection. Try again in an hour.');
  app.set('trust proxy', trustProxy ? 1 : false);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
    });
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  app.use(express.json({ limit: '20kb' }));

  const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('='))
    .filter((p) => p.length === 2 && p[0].startsWith(cookiePrefix)).map(([k, v]) => [k.slice(cookiePrefix.length), v]));
  const setCookie = (req, res, name, s) => res.cookie(cookiePrefix + name, s.token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: s.ttl, path: '/' });
  const origin = (req) => db.settings().public_url || `${req.protocol}://${req.get('host')}`;
  const today = () => local(clock(), db.settings().timezone);

  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Other sites can't send JSON here without the browser asking first, which blocks forged requests.
    if (req.method !== 'GET' && !req.is('application/json')) throw new Oops(415, 'Send JSON.');
    next();
  });

  const asMember = async (req, res, next) => {
    const s = await readSession(db, cookies(req).card, clock());
    req.member = s?.member_id && await db.get('SELECT * FROM members WHERE id = ?', s.member_id);
    if (!req.member) throw new Oops(401, 'Log in first.');
    next();
  };
  // The staff log-in on this device, with the person's name when they have their own PIN.
  const staffSession = async (req) => {
    const s = await readSession(db, cookies(req).staff, clock());
    if (!s || (s.role !== 'owner' && s.role !== 'staff')) return null;
    if (!s.agent || clock() - (s.seen_at || 0) > 60e3) await db.run('UPDATE sessions SET seen_at = ?, agent = ? WHERE token_hash = ?', clock(), agentName(req.get('user-agent')), s.token_hash);
    const person = s.staff_id && await db.get('SELECT name FROM staff WHERE id = ?', s.staff_id);
    return { ...s, who: s.role === 'owner' ? 'Owner' : person?.name || 'Shared PIN' };
  };
  const staffRole = async (req) => (await staffSession(req))?.role ?? null;
  const asStaff = async (req, res, next) => {
    req.staff = await staffSession(req);
    if (!req.staff) throw new Oops(401, 'Log in first.');
    req.role = req.staff.role;
    next();
  };
  const allowed = (role) => (role === 'owner' ? { cancel: true, close: true, edit: true, reset: true } : { ...DEFAULTS.staff_can, ...db.settings().staff_can });
  const need = (req, what) => { if (!allowed(req.role)[what]) throw new Oops(403, 'Ask the owner to do that. It’s turned off for staff.'); };
  // Who did what at the counter. Kept for 90 days, and a customer's lines go when their card goes.
  // One statement, so it costs one round trip. A card deleted a moment ago leaves the line without a player.
  const log = (who, what, memberId = null) => db.run('WITH old AS (DELETE FROM activity WHERE at < ?) INSERT INTO activity (at, who, what, member_id) VALUES (?,?,?,(SELECT id FROM members WHERE id = ? FOR KEY SHARE))',
    clock() - 90 * 864e5, clock(), who, what, memberId);
  // Taken first by every transaction that adds something for a player. Deleting an account locks the same row first,
  // so the two can't deadlock, and nothing is added for a card that is already gone.
  const holdMember = async (tx, id, status = 401, message = 'Log in first.') => {
    if (!(await tx.get('SELECT id FROM members WHERE id = ? FOR KEY SHARE', id))) throw new Oops(status, message);
  };
  const slotName = (x) => `Court ${x.court}, ${dayLabel(x.date)}, ${hourLabel(x.hour)}`;
  const asOwner = [asStaff, (req, res, next) => {
    if (req.role !== 'owner') throw new Oops(403, 'Only the owner can do that.');
    next();
  }];

  const publicInfo = () => {
    const s = db.settings();
    return {
      business_name: s.business_name, card_size: s.card_size, rewards: s.rewards,
      open_hour: s.open_hour, close_hour: s.close_hour, courts: s.courts, players: s.players,
      regular_after: s.regular_after, messenger_url: s.messenger_url,
      booking_on: s.booking_on, notice: s.notice,
    };
  };
  const visitsOf = async (id) => (await db.get('SELECT COUNT(*) n FROM visits WHERE member_id = ?', id)).n;
  const isRegular = async (id) => await visitsOf(id) >= db.settings().regular_after;
  const regulars = async (except) => (await db.all('SELECT m.id FROM members m WHERE (SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id) >= ?', db.settings().regular_after))
    .map((r) => r.id).filter((id) => id !== except);
  const promoView = (p) => p && {
    id: p.id, days: JSON.parse(p.days), start_hour: p.start_hour, end_hour: p.end_hour,
    multiplier: p.multiplier, start_date: p.start_date, end_date: p.end_date,
  };

  // ---- Joining and opening a card ------------------------------------------
  app.get('/api/public', async (req, res) => {
    const s = await readSession(db, cookies(req).card, clock());
    res.json({ ...publicInfo(), has_card: Boolean(s?.member_id), ready: Boolean(db.getKey('auth')) });
  });

  const TAKEN = 'That number already has a card.';
  const openCard = async (req, res, id) => setCookie(req, res, 'card', await startSession(db, 'member', id, clock()));
  const signOut = async (tx, id) => {
    await tx.run('DELETE FROM sessions WHERE member_id = ?', id);
    await tx.run('DELETE FROM push_subs WHERE member_id = ?', id);
  };
  const addMember = 'INSERT INTO members (code, password, name, phone, look, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT (phone) DO NOTHING RETURNING id';

  app.post('/api/join', async (req, res) => {
    joins.check(req.ip, clock());
    const name = text(req.body.name, 'Name', 60);
    const number = phone(req.body.phone);
    const password = newPassword(req.body.password, number);
    if (req.body.consent !== true) throw new Oops(400, 'Tick the box to agree before getting a card.');
    if (await db.get('SELECT 1 FROM members WHERE phone = ?', number)) throw new Oops(409, TAKEN, { taken: true });
    joins.check(req.ip, clock()); // again with no await before the hit, so parallel requests can't slip past
    joins.hit(req.ip, clock());
    const hash = await hashSecret(password);
    // Someone may have joined with the number meanwhile; the database is what decides.
    const m = await db.get(addMember, cardCode(), hash, name, number, firstLook(name), clock());
    if (!m) throw new Oops(409, TAKEN, { taken: true });
    await openCard(req, res, m.id);
    res.status(201).json({ ok: true });
  });

  // Wrong tries are counted per person, per number and per connection. The last two are loose, because
  // everyone at the court may share one Wi-Fi, and nobody should be able to lock someone else out easily.
  const checkPassword = async (req, number, password) => {
    const mine = `${number}|${req.ip}`;
    logins.check(mine, clock());
    manyLogins.check(number, clock());
    manyLogins.check(req.ip, clock());
    logins.hit(mine, clock()); // counted before the slow check, so parallel guesses can't slip through
    manyLogins.hit(number, clock());
    manyLogins.hit(req.ip, clock());
    const m = await db.get('SELECT id, password FROM members WHERE phone = ?', number);
    if (!m || !(await checkSecret(String(password ?? '').slice(0, 200), m.password))) return null;
    logins.clear(mine);
    return m.id;
  };
  app.post('/api/login', async (req, res) => {
    const id = await checkPassword(req, phone(req.body.phone), req.body.password);
    if (!id) throw new Oops(401, 'Wrong number or password.');
    await openCard(req, res, id);
    res.json({ ok: true });
  });
  app.post('/api/logout', asMember, async (req, res) => {
    await db.run('DELETE FROM sessions WHERE token_hash = ?', sha(cookies(req).card));
    if (req.body.endpoint) await db.run('DELETE FROM push_subs WHERE endpoint = ? AND member_id = ?', String(req.body.endpoint), req.member.id);
    res.clearCookie(`${cookiePrefix}card`, { path: '/' }).json({ ok: true });
  });
  // Changing how you log in, or deleting the account, always asks for the password again.
  const confirmed = async (req, password) => {
    if (!(await checkPassword(req, req.member.phone, password))) throw new Oops(403, 'Your current password is wrong.');
  };
  const newLogin = async (req, res, change) => {
    const { id } = req.member;
    await db.tx(async (tx) => {
      await change(tx, id);
      await tx.run('DELETE FROM resets WHERE member_id = ?', id);
      await signOut(tx, id);
    });
    await openCard(req, res, id);
    note.hangUp(id);
    res.json({ ok: true });
  };
  app.post('/api/me/password', asMember, async (req, res) => {
    const password = newPassword(req.body.password, req.member.phone);
    await confirmed(req, req.body.current);
    const hash = await hashSecret(password);
    await newLogin(req, res, (tx, id) => tx.run('UPDATE members SET password = ? WHERE id = ?', hash, id));
  });
  app.post('/api/me/phone', asMember, async (req, res) => {
    const number = phone(req.body.phone);
    if (number === req.member.phone) throw new Oops(400, 'That’s already your number.');
    await confirmed(req, req.body.current);
    await newLogin(req, res, (tx, id) => tx.run('UPDATE members SET phone = ? WHERE id = ?', number, id).catch(unique('Another account already uses that number.')));
  });
  app.post('/api/me/name', asMember, async (req, res) => {
    await db.run('UPDATE members SET name = ? WHERE id = ?', text(req.body.name, 'Name', 60), req.member.id);
    res.json({ ok: true });
  });
  app.post('/api/me/look', asMember, async (req, res) => {
    if (!isLook(req.body.look)) throw new Oops(400, 'That look isn’t available. Reload the page and try again.');
    await db.run('UPDATE members SET look = ? WHERE id = ?', req.body.look, req.member.id);
    res.json({ ok: true });
  });
  app.post('/api/me/delete', asMember, async (req, res) => {
    await confirmed(req, req.body.current);
    await removeMember(req.member);
    res.clearCookie(`${cookiePrefix}card`, { path: '/' }).json({ ok: true });
  });
  // Forgotten password: the counter shows a QR code that works once, for 15 minutes.
  app.post('/api/reset', async (req, res) => {
    const key = sha(String(req.body.token || ''));
    const gone = new Oops(410, 'That code has expired or was already used. Ask the counter for a new one.');
    const m = await db.get('SELECT m.id, m.phone FROM resets r JOIN members m ON m.id = r.member_id WHERE r.token_hash = ? AND r.expires_at > ?', key, clock());
    if (!m) throw gone;
    const hash = await hashSecret(newPassword(req.body.password, m.phone));
    await db.tx(async (tx) => {
      // Deleting the code is what claims it: of two tries at once, only one gets a row back.
      if (!(await tx.get('DELETE FROM resets WHERE token_hash = ? AND expires_at > ? RETURNING member_id', key, clock()))) throw gone;
      await tx.run('UPDATE members SET password = ? WHERE id = ?', hash, m.id);
      await tx.run('DELETE FROM resets WHERE member_id = ?', m.id);
      await signOut(tx, m.id);
    });
    await openCard(req, res, m.id);
    note.hangUp(m.id);
    res.json({ ok: true });
  });

  app.get('/manifest.webmanifest', (req, res) => {
    const s = db.settings();
    res.set('Cache-Control', 'no-store').type('application/manifest+json').send(JSON.stringify({
      name: `${s.business_name} card`, short_name: s.business_name.slice(0, 12), id: '/card', scope: '/',
      start_url: '/card', display: 'standalone', background_color: '#1c3a29', theme_color: '#1c3a29',
      icons: [192, 512].map((n) => ({ src: `/icons/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })),
    }));
  });

  // ---- The member's card ---------------------------------------------------
  // Customers can cancel until a set number of hours before the game. After that they have to ask the counter.
  const canCancel = (b) => {
    const t = today();
    return (Date.parse(b.date) - Date.parse(t.date)) / 3600e3 + b.hour - t.hour >= db.settings().cancel_hours;
  };
  // One query for all the bookings, not one per booking.
  const bookingViews = async (list) => {
    const rows = await db.all(`SELECT p.id, p.booking_id, p.needed, m.name FROM posts p LEFT JOIN joins j ON j.post_id = p.id LEFT JOIN members m ON m.id = j.member_id
      WHERE p.booking_id = ANY(?) AND p.kind = 'player' AND p.status != 'closed' ORDER BY p.id DESC, j.at`, list.map((b) => b.id));
    return list.map((b) => {
      const p = rows.find((r) => r.booking_id === b.id);
      return {
        id: b.id, court: b.court, date: b.date, hour: b.hour, can_cancel: canCancel(b),
        looking: p ? { needed: p.needed, joined: rows.filter((r) => r.id === p.id && r.name !== null).map((r) => shortName(r.name)) } : null,
      };
    });
  };

  app.get('/api/me', asMember, async (req, res) => {
    const m = req.member;
    const t = today();
    const [upcoming, joined, promos, card, regular, history, live] = await Promise.all([
      db.all("SELECT * FROM bookings WHERE member_id = ? AND status = 'active' AND (date > ? OR (date = ? AND hour >= ?)) ORDER BY date, hour", m.id, t.date, t.date, t.hour),
      db.all(`SELECT p.date, p.hour, h.name host, b.court FROM joins j JOIN posts p ON p.id = j.post_id JOIN members h ON h.id = p.member_id
        LEFT JOIN bookings b ON b.id = p.booking_id WHERE j.member_id = ? AND p.status != 'closed' AND (p.date > ? OR (p.date = ? AND p.hour >= ?)) ORDER BY p.date, p.hour`, m.id, t.date, t.date, t.hour),
      db.all('SELECT * FROM promos WHERE ended = 0 AND end_date >= ? ORDER BY start_date, id', t.date),
      cardOf(db, m),
      isRegular(m.id),
      db.all('SELECT at, stamps FROM visits WHERE member_id = ? ORDER BY at DESC LIMIT 12', m.id),
      activePromo(db, clock()),
    ]);
    res.json({
      ...publicInfo(), name: m.name, look: m.look, phone: m.phone, code: m.code, card, regular, today: t,
      history,
      bookings: await bookingViews(upcoming),
      joined: joined.map((j) => ({ ...j, host: shortName(j.host) })),
      promo: promoView(promos[0]), promo_live: Boolean(live),
      push_key: note.publicKey,
    });
  });
  app.get('/api/me/live', asMember, (req, res) => note.listen(req.member.id, req, res));
  const sendQr = async (res, value) => res.type('image/svg+xml').set('Cache-Control', 'no-store').send(await QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
  app.get('/api/me/qr.svg', asMember, (req, res) => sendQr(res, req.member.code));
  app.post('/api/me/push', asMember, async (req, res) => {
    await note.subscribe(req.member.id, req.body.subscription || {});
    res.json({ ok: true });
  });

  // ---- Bookings ------------------------------------------------------------
  const checkSlot = ({ court, date: d, hour }, ahead = db.settings().book_ahead) => {
    const s = db.settings();
    const t = today();
    int(court, 'Court', 1, s.courts);
    int(hour, 'Hour', s.open_hour, s.close_hour - 1);
    date(d);
    if (d < t.date || (d === t.date && hour < t.hour)) throw new Oops(400, 'That time has already passed.');
    if (d > addDays(t.date, ahead)) throw new Oops(400, `Bookings open ${ahead} days ahead.`);
    return { court, date: d, hour };
  };
  // The bookings_slot index is what stops a double booking: a taken slot inserts nothing and gives back nothing.
  const book = (tx, x, memberId, guest) => tx.get('INSERT INTO bookings (court, date, hour, member_id, guest_name, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id', x.court, x.date, x.hour, memberId, guest, clock());

  app.get('/api/slots', asMember, async (req, res) => {
    const d = date(req.query.date);
    const s = db.settings();
    res.json({
      date: d, courts: s.courts, open_hour: s.open_hour, close_hour: s.close_hour, now: today(), last_date: addDays(today().date, s.book_ahead),
      taken: (await db.all("SELECT court, hour, member_id FROM bookings WHERE date = ? AND status = 'active'", d)).map((b) => ({ court: b.court, hour: b.hour, mine: b.member_id === req.member.id })),
    });
  });

  app.post('/api/bookings', asMember, async (req, res) => {
    const s = db.settings();
    if (!s.booking_on) throw new Oops(403, 'Online booking is paused. Ask the counter for a court.');
    const first = checkSlot(req.body);
    const wanted = [first];
    if (req.body.weekly === true) for (let w = 1; w < 4; w++) wanted.push({ ...first, date: addDays(first.date, 7 * w) });
    const out = await db.tx(async (tx) => {
      // Locked so that two requests from one player can't both pass the limit below.
      if (!(await tx.get('SELECT id FROM members WHERE id = ? FOR UPDATE', req.member.id))) throw new Oops(401, 'Log in first.');
      const have = (await tx.get("SELECT COUNT(*) n FROM bookings WHERE member_id = ? AND status = 'active' AND date >= ?", req.member.id, today().date)).n;
      const booked = [];
      const skipped = [];
      for (const x of wanted) {
        if (await book(tx, x, req.member.id, null)) booked.push(x.date);
        else if (x === first) throw new Oops(409, 'Someone just took that slot. Pick another one.');
        else skipped.push(x.date);
      }
      if (have + booked.length > s.max_upcoming) throw new Oops(409, `You can hold ${s.max_upcoming} upcoming games at a time. You have ${have}.`);
      return { booked, skipped };
    });
    res.status(201).json(out);
  });

  // These two change the database inside the caller's transaction and hand back the messages to send after it commits.
  const cancelBooking = async (tx, b) => {
    if (!(await tx.run("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'active'", b.id)).changes) throw new Oops(404, 'That booking is no longer active.');
    await tx.all('SELECT id FROM posts WHERE booking_id = ? FOR UPDATE', b.id); // nobody can join while this runs, so everyone is told
    const told = (await tx.all("SELECT j.member_id id FROM joins j JOIN posts p ON p.id = j.post_id WHERE p.booking_id = ? AND p.status != 'closed'", b.id)).map((r) => r.id);
    await tx.run("UPDATE posts SET status = 'closed' WHERE booking_id = ?", b.id);
    return () => {
      if (told.length) note.push(told, { title: 'Game cancelled', body: `${dayLabel(b.date)}, ${hourLabel(b.hour)} is off.`, url: '/card#group-mine' });
      note.live(null, { type: 'group' });
    };
  };
  const leaveGame = async (tx, p, m) => {
    await tx.get('SELECT id FROM posts WHERE id = ? FOR UPDATE', p.id); // the same lock joining takes
    if (!(await tx.run('DELETE FROM joins WHERE post_id = ? AND member_id = ?', p.id, m.id)).changes) return () => {};
    await tx.run("UPDATE posts SET status = 'open' WHERE id = ? AND status != 'closed'", p.id);
    return () => {
      note.push([p.member_id], { title: `${shortName(m.name)} backed out`, body: `${dayLabel(p.date)}, ${hourLabel(p.hour)} is open to the group again.`, url: '/card#group-mine' });
      note.live(null, { type: 'group' });
    };
  };
  // Deleting an account frees its courts and its places in other people's games, and tells those players.
  // Past bookings stay without a name, so the owner's court statistics don't change.
  const removeMember = async (m) => {
    const t = today();
    const ahead = '(date > ? OR (date = ? AND hour >= ?))';
    const after = await db.tx(async (tx) => {
      await tx.get('SELECT id FROM members WHERE id = ? FOR UPDATE', m.id); // no new bookings while this runs
      const tell = [];
      for (const b of await tx.all(`SELECT * FROM bookings WHERE member_id = ? AND status = 'active' AND ${ahead} ORDER BY id FOR UPDATE`, m.id, t.date, t.date, t.hour)) tell.push(await cancelBooking(tx, b));
      const games = await tx.all(`SELECT p.* FROM posts p JOIN joins j ON j.post_id = p.id WHERE j.member_id = ? AND p.status != 'closed' AND (p.date > ? OR (p.date = ? AND p.hour >= ?)) ORDER BY p.id`, m.id, t.date, t.date, t.hour);
      for (const p of games) tell.push(await leaveGame(tx, p, m));
      await tx.run("UPDATE bookings SET member_id = NULL, guest_name = 'Past player' WHERE member_id = ? AND status = 'active'", m.id);
      await tx.run('DELETE FROM members WHERE id = ?', m.id);
      return tell;
    });
    after.forEach((send) => send());
    note.hangUp(m.id);
    note.live(null, { type: 'group' });
  };
  const ownBooking = async (req) => {
    const b = await db.get("SELECT * FROM bookings WHERE id = ? AND member_id = ? AND status = 'active'", rowId(req.params.id), req.member.id);
    if (!b) throw new Oops(404, 'That booking is no longer active.');
    return b;
  };
  app.post('/api/bookings/:id/cancel', asMember, async (req, res) => {
    const b = await ownBooking(req);
    if (!canCancel(b)) throw new Oops(409, 'It’s too close to the game to cancel here. Ask the counter.');
    (await db.tx((tx) => cancelBooking(tx, b)))();
    res.json({ ok: true });
  });

  // ---- Players' group ------------------------------------------------------
  const asRegular = [asMember, async (req, res, next) => {
    const n = db.settings().regular_after;
    if (!(await isRegular(req.member.id))) throw new Oops(403, `The group opens after ${n === 1 ? 'your first visit' : `${n} visits`}.`);
    next();
  }];
  const announce = async (post, title, except) => {
    note.push(await regulars(except), { title, body: post.body, url: post.kind === 'player' ? '/card#group' : '/card#group-chat' });
    note.live(null, { type: 'group' });
  };
  const addPost = (tx, p) => tx.get('INSERT INTO posts (kind, member_id, booking_id, promo_id, body, date, hour, needed, created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING *',
    p.kind, p.member_id ?? null, p.booking_id ?? null, p.promo_id ?? null, p.body, p.date ?? null, p.hour ?? null, p.needed ?? null, clock());

  const groupPosts = async (viewer) => {
    const t = today();
    const posts = (await db.all(`SELECT p.*, m.name, m.look, b.court, r.end_date, r.ended, r.multiplier FROM posts p LEFT JOIN members m ON m.id = p.member_id
      LEFT JOIN bookings b ON b.id = p.booking_id LEFT JOIN promos r ON r.id = p.promo_id
      WHERE p.status != 'closed' AND p.created_at > ? ORDER BY p.created_at DESC, p.id DESC LIMIT 80`, clock() - 45 * 864e5))
      .filter((p) => (p.kind === 'player' ? p.date > t.date || (p.date === t.date && p.hour >= t.hour)
        : p.kind === 'promo' ? !p.ended && p.end_date >= t.date : clock() - p.created_at < 14 * 864e5));
    const joined = await db.all('SELECT j.post_id, j.member_id id, m.name FROM joins j JOIN members m ON m.id = j.member_id WHERE j.post_id = ANY(?) ORDER BY j.at',
      posts.filter((p) => p.kind === 'player').map((p) => p.id));
    return posts.map((p) => {
      const j = joined.filter((x) => x.post_id === p.id);
      return {
        id: p.id, kind: p.kind, by: p.name ? shortName(p.name) : null, look: p.look, body: p.body, date: p.date, hour: p.hour, court: p.court,
        needed: p.needed, status: p.status, at: p.created_at, multiplier: p.multiplier, joined: j.map((x) => shortName(x.name)),
        mine: Boolean(viewer) && p.member_id === viewer, in: j.some((x) => x.id === viewer),
      };
    });
  };
  app.get('/api/group', asRegular, async (req, res) => res.json({ players: db.settings().players, posts: await groupPosts(req.member.id) }));

  // "Someone backed out": keeps the court and asks the regulars for a replacement.
  app.post('/api/bookings/:id/find-player', asRegular, async (req, res) => {
    const s = db.settings();
    const b = await ownBooking(req);
    const needed = int(req.body.needed, 'Players needed', 1, s.players - 1);
    const post = await db.tx(async (tx) => {
      await holdMember(tx, req.member.id);
      // Locked so the game can't be asked about twice, or cancelled in the middle of asking.
      const game = await tx.get("SELECT * FROM bookings WHERE id = ? AND status = 'active' FOR UPDATE", b.id);
      if (!game) throw new Oops(404, 'That booking is no longer active.');
      if (await tx.get("SELECT 1 FROM posts WHERE booking_id = ? AND kind = 'player' AND status != 'closed'", b.id)) throw new Oops(409, 'You already asked the group about this game.');
      return addPost(tx, {
        kind: 'player', member_id: req.member.id, booking_id: b.id, date: game.date, hour: game.hour, needed,
        body: `We need ${needed} more for ${dayLabel(game.date)}, ${hourLabel(game.hour)}. Who’s in?`,
      });
    });
    await announce(post, `${shortName(req.member.name)} needs ${needed === 1 ? 'a player' : `${needed} players`}`, req.member.id);
    res.status(201).json({ ok: true });
  });

  app.post('/api/group', asRegular, async (req, res) => {
    const post = await db.tx(async (tx) => {
      if (!(await tx.get('SELECT id FROM members WHERE id = ? FOR UPDATE', req.member.id))) throw new Oops(401, 'Log in first.');
      const recent = (await tx.get('SELECT COUNT(*) n FROM posts WHERE member_id = ? AND created_at > ?', req.member.id, clock() - 3600e3)).n;
      if (recent >= 5) throw new Oops(429, 'That’s a lot of posts. Try again in an hour.');
      return addPost(tx, { kind: 'message', member_id: req.member.id, body: text(req.body.body, 'Message', 280) });
    });
    await announce(post, `${shortName(req.member.name)} in the group`, req.member.id);
    res.status(201).json({ ok: true });
  });

  const openGame = async (req) => {
    const t = today();
    const p = await db.get("SELECT * FROM posts WHERE id = ? AND kind = 'player' AND status != 'closed'", rowId(req.params.id));
    if (!p || p.date < t.date || (p.date === t.date && p.hour < t.hour)) throw new Oops(404, 'That game is no longer open.');
    return p;
  };
  app.post('/api/group/:id/join', asRegular, async (req, res) => {
    const p = await openGame(req);
    if (p.member_id === req.member.id) throw new Oops(400, 'This is your own game.');
    const full = await db.tx(async (tx) => {
      await holdMember(tx, req.member.id);
      // One join at a time per game, so the last place can't be given twice.
      if (!(await tx.get("SELECT id FROM posts WHERE id = ? AND status != 'closed' FOR UPDATE", p.id))) throw new Oops(404, 'That game is no longer open.');
      const n = (await tx.get('SELECT COUNT(*) n FROM joins WHERE post_id = ?', p.id)).n;
      if (await tx.get('SELECT 1 FROM joins WHERE post_id = ? AND member_id = ?', p.id, req.member.id)) return n >= p.needed;
      if (n >= p.needed) throw new Oops(409, 'Someone got there first. This game is full.');
      await tx.run('INSERT INTO joins (post_id, member_id, at) VALUES (?,?,?)', p.id, req.member.id, clock());
      if (n + 1 >= p.needed) await tx.run("UPDATE posts SET status = 'filled' WHERE id = ?", p.id);
      return n + 1 >= p.needed;
    });
    note.push([p.member_id], { title: full ? 'Game on! You’re complete' : `${shortName(req.member.name)} is in`, body: `${shortName(req.member.name)} joined ${dayLabel(p.date)}, ${hourLabel(p.hour)}.`, url: '/card#group-mine' });
    note.live(null, { type: 'group' });
    res.json({ full });
  });
  app.post('/api/group/:id/leave', asRegular, async (req, res) => {
    const p = await openGame(req);
    (await db.tx((tx) => leaveGame(tx, p, req.member)))();
    res.json({ ok: true });
  });
  app.post('/api/group/:id/remove', async (req, res) => {
    const p = await db.get('SELECT * FROM posts WHERE id = ?', rowId(req.params.id));
    const s = await readSession(db, cookies(req).card, clock());
    if (!p) throw new Oops(404, 'That post is already gone.');
    if (await staffRole(req) !== 'owner' && !(s && p.member_id === s.member_id)) throw new Oops(403, 'You can only remove your own posts.');
    await db.run("UPDATE posts SET status = 'closed' WHERE id = ?", p.id);
    note.live(null, { type: 'group' });
    res.json({ ok: true });
  });

  // ---- Setup and staff log-in ----------------------------------------------
  const pinRules = (pin) => {
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) throw new Oops(400, 'A PIN needs exactly 6 digits.');
    if (/^(\d)\1+$/.test(pin) || '01234567890'.includes(pin) || '09876543210'.includes(pin)) throw new Oops(400, 'That PIN is too easy to guess. Pick another one.');
  };
  const device = (req, name) => ({ device: text(name ?? '', 'Device name', 40, 0) || null, agent: agentName(req.get('user-agent')) });
  const secretRules = (password, pin) => {
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw new Oops(400, 'The owner password needs at least 10 characters.');
    pinRules(pin);
  };
  app.post('/api/setup', async (req, res) => {
    if (db.getKey('auth')) throw new Oops(409, 'This is already set up. Log in instead.');
    logins.check(req.ip, clock());
    if (!setupCode || String(req.body.code || '').trim().toUpperCase() !== setupCode) {
      logins.hit(req.ip, clock());
      throw new Oops(403, 'That setup code is wrong. It’s printed in the window where the app is running.');
    }
    const name = text(req.body.business_name, 'Business name', 40);
    secretRules(req.body.password, req.body.pin);
    const auth = { owner: await hashSecret(req.body.password), staff: await hashSecret(req.body.pin) };
    // Of two setups at once, only the one that really inserts the row wins.
    if (!(await db.run("INSERT INTO settings (key, value) VALUES ('auth', ?) ON CONFLICT DO NOTHING", JSON.stringify(auth))).changes) throw new Oops(409, 'This is already set up. Log in instead.');
    await db.reload();
    await db.mergeKey('business', { business_name: name });
    setCookie(req, res, 'staff', await startSession(db, 'owner', null, clock(), device(req)));
    res.status(201).json({ ok: true });
  });
  app.get('/api/staff/session', async (req, res) => {
    const s = await staffSession(req);
    const { lock_minutes, shared_pin } = db.settings();
    res.json({ role: s?.role ?? null, ready: Boolean(db.getKey('auth')), ...publicInfo(),
      ...(s && { who: s.who, own_pin: Boolean(s.staff_id), can: allowed(s.role), lock_minutes, shared_pin }) });
  });
  // Whose PIN is it? Everyone's PIN is different, so the PIN alone says who is logging in.
  const pinOwner = async (pin, except) => {
    if (!/^\d{6}$/.test(pin)) return null;
    const auth = db.getKey('auth') || {};
    const list = [{ id: 0, pin: auth.staff }, ...await db.all('SELECT id, pin FROM staff')].filter((p) => p.id !== except);
    const hits = await Promise.all(list.map((p) => checkSecret(pin, p.pin)));
    return list[hits.indexOf(true)] || null;
  };
  const freePin = async (pin, except) => {
    pinRules(pin);
    if (await pinOwner(pin, except)) throw new Oops(409, 'Pick a different PIN.');
    return hashSecret(pin);
  };
  // Checking that a PIN is free and saving it happens one at a time. (One server process, like the settings cache.)
  let pinQueue = Promise.resolve();
  const onePinAtATime = (fn) => {
    const run = pinQueue.then(fn);
    pinQueue = run.catch(() => {});
    return run;
  };
  app.post('/api/staff/login', async (req, res) => {
    logins.check(req.ip, clock());
    logins.hit(req.ip, clock()); // counted before the slow check, so parallel guesses can't slip through
    const secret = String(req.body.secret || '').slice(0, 200);
    const auth = db.getKey('auth') || {};
    const person = await pinOwner(secret);
    const role = person ? 'staff' : (await checkSecret(secret, auth.owner)) ? 'owner' : null;
    if (!role) throw new Oops(401, 'Wrong password or PIN.');
    if (person?.id === 0 && !db.settings().shared_pin) throw new Oops(403, 'The shared PIN is turned off. Use your own PIN.');
    const name = person?.id ? (await db.get('SELECT name FROM staff WHERE id = ?', person.id))?.name : null;
    if (person?.id && !name) throw new Oops(401, 'Wrong password or PIN.');
    logins.clear(req.ip);
    setCookie(req, res, 'staff', await startSession(db, role, null, clock(), { staff: person?.id || null, ...device(req, req.body.device) }));
    await log(name || (role === 'owner' ? 'Owner' : 'Shared PIN'), 'Logged in');
    res.json({ role });
  });
  app.post('/api/staff/logout', asStaff, async (req, res) => {
    await db.run('DELETE FROM sessions WHERE token_hash = ?', req.staff.token_hash);
    res.clearCookie(`${cookiePrefix}staff`, { path: '/' }).json({ ok: true });
  });

  // ---- PINs, passwords and devices -----------------------------------------
  // The owner sees every staff log-in. Everyone else sees only their own.
  const devicesOf = async (req) => {
    const mine = req.staff;
    const [where, args] = mine.role === 'owner' ? ['true', []] : mine.staff_id ? ['s.staff_id = ?', [mine.staff_id]] : ['s.token_hash = ?', [mine.token_hash]];
    return (await db.all(`SELECT s.id, s.token_hash, s.role, s.device, s.agent, s.created_at, s.seen_at, p.name person FROM sessions s LEFT JOIN staff p ON p.id = s.staff_id
      WHERE s.role IN ('owner', 'staff') AND s.expires_at > ? AND ${where} ORDER BY s.token_hash = ? DESC, s.seen_at DESC NULLS LAST, s.id`, clock(), ...args, mine.token_hash))
      .map(({ token_hash, role, person, ...d }) => ({ ...d, here: token_hash === mine.token_hash, who: role === 'owner' ? 'Owner' : person || 'Shared PIN' }));
  };
  app.get('/api/staff/devices', asStaff, async (req, res) => res.json(await devicesOf(req)));
  app.post('/api/staff/devices/name', asStaff, async (req, res) => {
    await db.run('UPDATE sessions SET device = ? WHERE token_hash = ?', text(req.body.name, 'Device name', 40), req.staff.token_hash);
    res.json({ ok: true });
  });
  app.post('/api/staff/devices/:id/logout', asStaff, async (req, res) => {
    const d = (await devicesOf(req)).find((x) => x.id === Number(req.params.id));
    if (!d) throw new Oops(404, 'That device is already logged out.');
    await db.run('DELETE FROM sessions WHERE id = ?', d.id);
    if (!d.here) await log(req.staff.who, `Logged out ${d.device || d.agent || 'a device'}`);
    res.json({ ok: true });
  });
  app.post('/api/staff/pin', asStaff, async (req, res) => {
    const id = req.staff.staff_id;
    if (!id) throw new Oops(403, 'Only the owner can change the shared PIN.');
    const key = `pin|${id}`;
    logins.check(key, clock());
    logins.hit(key, clock()); // also counted when the new PIN is refused, so nobody can fish for someone else's
    if (!(await checkSecret(String(req.body.current || '').slice(0, 200), (await db.get('SELECT pin FROM staff WHERE id = ?', id))?.pin))) throw new Oops(403, 'Your current PIN is wrong.');
    await onePinAtATime(async () => db.run('UPDATE staff SET pin = ? WHERE id = ?', await freePin(req.body.pin, id), id));
    await db.run('DELETE FROM sessions WHERE staff_id = ? AND token_hash != ?', id, req.staff.token_hash);
    logins.clear(key);
    await log(req.staff.who, 'Changed their PIN');
    res.json({ ok: true });
  });
  app.post('/api/owner/password', asOwner, async (req, res) => {
    logins.check('owner', clock());
    logins.hit('owner', clock());
    if (!(await checkSecret(String(req.body.current || '').slice(0, 200), db.getKey('auth').owner))) throw new Oops(403, 'The current password is wrong.');
    secretRules(req.body.password, '274816');
    const owner = await hashSecret(req.body.password);
    await db.mergeKey('auth', { owner });
    await db.run("DELETE FROM sessions WHERE role = 'owner' AND token_hash != ?", req.staff.token_hash);
    logins.clear('owner');
    await log('Owner', 'Changed the owner password');
    res.json({ ok: true });
  });
  app.post('/api/owner/pin', asOwner, async (req, res) => {
    await onePinAtATime(async () => db.mergeKey('auth', { staff: await freePin(req.body.pin, 0) }));
    await db.run("DELETE FROM sessions WHERE role = 'staff' AND staff_id IS NULL");
    await log('Owner', 'Changed the shared PIN');
    res.json({ ok: true });
  });
  const TEAM = 20;
  const person = async (id) => {
    const p = await db.get('SELECT * FROM staff WHERE id = ?', rowId(id));
    if (!p) throw new Oops(404, 'They’re no longer on the team.');
    return p;
  };
  const nameFree = async (name, id = 0, q = db) => {
    if (/^(owner|shared pin)$/i.test(name) || await q.get('SELECT 1 FROM staff WHERE lower(name) = lower(?) AND id != ?', name, id)) throw new Oops(409, 'Someone on the team already has that name.');
    return name;
  };
  // Saving a team member checks the size and the name, so it happens one at a time.
  const teamTx = (fn) => db.tx(async (tx) => { await tx.lock('team'); return fn(tx); });
  app.get('/api/owner/team', asOwner, async (req, res) => res.json((await db.all(`SELECT p.id, p.name, p.created_at, COUNT(s.token_hash) devices, MAX(s.seen_at) seen_at
    FROM staff p LEFT JOIN sessions s ON s.staff_id = p.id AND s.expires_at > ? GROUP BY p.id ORDER BY lower(p.name) COLLATE "C", p.id`, clock()))
    .map((p) => ({ ...p, look: firstLook(p.name) }))));
  app.post('/api/owner/team', asOwner, async (req, res) => {
    const name = await nameFree(text(req.body.name, 'Name', 40));
    const room = async (q) => { if ((await q.get('SELECT COUNT(*) n FROM staff')).n >= TEAM) throw new Oops(409, `A team can have ${TEAM} people at most.`); };
    await room(db);
    await onePinAtATime(async () => {
      const pin = await freePin(req.body.pin);
      await teamTx(async (tx) => {
        await room(tx);
        await nameFree(name, 0, tx);
        await tx.run('INSERT INTO staff (name, pin, created_at) VALUES (?,?,?)', name, pin, clock());
      });
    });
    await log('Owner', `Added ${name} to the team`);
    res.status(201).json({ ok: true });
  });
  app.post('/api/owner/team/:id', asOwner, async (req, res) => {
    const p = await person(req.params.id);
    const name = await nameFree(text(req.body.name, 'Name', 40), p.id);
    const save = (pin) => teamTx(async (tx) => {
      await nameFree(name, p.id, tx);
      // Without a new PIN the old one is left alone, so a change the player made meanwhile isn't undone.
      await tx.run('UPDATE staff SET name = ?, pin = COALESCE(?, pin) WHERE id = ?', name, pin, p.id);
      if (pin) await tx.run('DELETE FROM sessions WHERE staff_id = ?', p.id);
    });
    await (req.body.pin ? onePinAtATime(async () => save(await freePin(req.body.pin, p.id))) : save(null));
    await log('Owner', req.body.pin ? `Gave ${name} a new PIN` : `Changed ${p.name}’s name to ${name}`);
    res.json({ ok: true });
  });
  app.post('/api/owner/team/:id/remove', asOwner, async (req, res) => {
    const p = await person(req.params.id);
    await db.run('DELETE FROM staff WHERE id = ?', p.id); // their log-ins go with them
    await log('Owner', `Removed ${p.name} from the team`);
    res.json({ ok: true });
  });
  app.get('/api/owner/activity', asOwner, async (req, res) => res.json({
    people: (await db.all('SELECT who FROM activity GROUP BY who ORDER BY lower(who) COLLATE "C", who')).map((r) => r.who),
    rows: await db.all('SELECT a.id, a.at, a.who, a.what, a.member_id, m.name FROM activity a LEFT JOIN members m ON m.id = a.member_id WHERE ? IN (\'\', a.who) ORDER BY a.id DESC LIMIT 80', String(req.query.who || '')),
  }));
  // A complete copy of the data, safe to take while the app is running.
  app.get('/api/owner/backup', asOwner, async (req, res) => {
    await log('Owner', 'Downloaded a backup');
    res.attachment(`mahogany-backup-${today().date}.json`).send(JSON.stringify(await backup(db, clock())));
  });

  // ---- Counter -------------------------------------------------------------
  const memberFor = async (id) => {
    const m = await db.get('SELECT * FROM members WHERE id = ?', rowId(id));
    if (!m) throw new Oops(404, 'Card not found.');
    return m;
  };
  const staffView = async (m) => {
    const t = today();
    const [last, promo, card, history, games] = await Promise.all([
      db.get('SELECT at, stamps FROM visits WHERE member_id = ? ORDER BY at DESC, id DESC LIMIT 1', m.id),
      activePromo(db, clock()),
      cardOf(db, m),
      db.all('SELECT at, stamps FROM visits WHERE member_id = ? ORDER BY at DESC, id DESC LIMIT 6', m.id),
      db.all("SELECT id, court, date, hour FROM bookings WHERE member_id = ? AND status = 'active' AND (date > ? OR (date = ? AND hour >= ?)) ORDER BY date, hour LIMIT 6", m.id, t.date, t.date, t.hour),
    ]);
    return { id: m.id, name: m.name, look: m.look, phone: m.phone, code: m.code, card, last, joined_at: m.created_at,
      history, games,
      can_undo: Boolean(last && clock() - last.at < 15 * 60e3), next_stamps: promo ? promo.multiplier : 1 };
  };
  app.get('/api/staff/members', asStaff, async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    const digits = q.replace(/\D/g, '').replace(/^0/, '');
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = q
      ? await db.all("SELECT * FROM members WHERE name ILIKE ? ESCAPE '\\' OR code = ? OR (? != '' AND phone LIKE ?) ORDER BY name COLLATE \"C\", id LIMIT 12", like, q.toUpperCase(), digits.length >= 4 ? digits : '', `%${digits}%`)
      : await db.all('SELECT m.* FROM members m ORDER BY COALESCE((SELECT MAX(at) FROM visits v WHERE v.member_id = m.id), m.created_at) DESC, m.id LIMIT 6');
    res.json(rows.map((m) => ({ id: m.id, name: m.name, look: m.look, phone: m.phone, pos: Math.min(m.pos, db.settings().card_size) })));
  });
  // A card for someone at the counter. They pick their own password with the code that the reset below makes.
  app.post('/api/staff/members', asStaff, async (req, res) => {
    const name = text(req.body.name, 'Name', 60);
    const number = phone(req.body.phone);
    if (req.body.consent !== true) throw new Oops(400, 'Ask them first, then tick the box.');
    if (await db.get('SELECT 1 FROM members WHERE phone = ?', number)) throw new Oops(409, TAKEN);
    const hash = await hashSecret(token());
    const m = await db.get(addMember, cardCode(), hash, name, number, firstLook(name), clock());
    if (!m) throw new Oops(409, TAKEN); // someone joined with the number meanwhile
    await log(req.staff.who, 'Made a card', m.id);
    res.status(201).json(await staffView(await memberFor(m.id)));
  });
  app.post('/api/staff/members/:id/edit', asStaff, async (req, res) => {
    need(req, 'edit');
    const m = await memberFor(req.params.id);
    const name = text(req.body.name, 'Name', 60);
    const number = phone(req.body.phone);
    await db.run('UPDATE members SET name = ?, phone = ? WHERE id = ?', name, number, m.id).catch(unique('Another card already uses that number.'));
    await log(req.staff.who, 'Changed details', m.id);
    note.live([m.id], { type: 'card' });
    res.json({ member: await staffView(await memberFor(m.id)) });
  });
  app.get('/api/staff/code/:code', asStaff, async (req, res) => {
    const m = await db.get('SELECT * FROM members WHERE code = ?', req.params.code.toUpperCase());
    if (!m) throw new Oops(404, 'That QR code isn’t one of our cards.');
    res.json(await staffView(m));
  });
  app.get('/api/staff/members/:id', asStaff, async (req, res) => res.json(await staffView(await memberFor(req.params.id))));
  app.post('/api/staff/members/:id/stamp', asStaff, async (req, res) => {
    const m = await memberFor(req.params.id);
    const force = req.body.force === true;
    if (force && req.role !== 'owner') throw new Oops(403, 'Only the owner can stamp again this soon.');
    const r = await addVisit(db, m.id, { now: clock(), role: req.role, force });
    const t = today(); // whoever gets a stamp is here, so their game now or next hour counts as arrived
    await Promise.all([
      db.run("UPDATE bookings SET arrived_at = ? WHERE member_id = ? AND date = ? AND hour IN (?, ?) AND status = 'active' AND arrived_at IS NULL", clock(), m.id, t.date, t.hour, t.hour + 1),
      log(req.staff.who, `Added ${r.stamps} ${r.stamps === 1 ? 'stamp' : 'stamps'}`, m.id),
    ]);
    note.live([m.id], { type: 'stamp', ...r });
    note.push([m.id], r.earned.length
      ? { title: 'You earned a reward!', body: `${r.earned.join(' and ')}. Show your card at the counter.`, url: '/card' }
      : { title: r.doubled ? `${r.stamps} stamps added` : 'Stamp added', body: `You’re at ${r.pos} of ${db.settings().card_size}.`, url: '/card' });
    res.json({ result: r, member: await staffView(await memberFor(m.id)) });
  });
  app.post('/api/staff/members/:id/undo', asStaff, async (req, res) => {
    const m = await memberFor(req.params.id);
    await undoVisit(db, m.id, clock());
    await log(req.staff.who, 'Took back a stamp', m.id);
    note.live([m.id], { type: 'card' });
    res.json({ member: await staffView(await memberFor(m.id)) });
  });
  app.post('/api/staff/rewards/:id/redeem', asStaff, async (req, res) => {
    const r = await redeem(db, rowId(req.params.id), clock());
    await log(req.staff.who, `Gave a reward: ${r.label}`, r.member_id);
    note.live([r.member_id], { type: 'redeemed', label: r.label });
    res.json({ member: await staffView(await memberFor(r.member_id)) });
  });
  app.post('/api/staff/members/:id/reset', asStaff, async (req, res) => {
    const m = await memberFor(req.params.id);
    if (clock() - m.created_at > 15 * 60e3) need(req, 'reset'); // a brand-new card always gets its first code
    await log(req.staff.who, 'Showed a password code', m.id);
    const t = token(24);
    await db.tx(async (tx) => {
      // Locked so only one code is ever live.
      if (!(await tx.get('SELECT id FROM members WHERE id = ? FOR UPDATE', m.id))) throw new Oops(404, 'Card not found.');
      await tx.run('DELETE FROM resets WHERE member_id = ? OR expires_at < ?', m.id, clock());
      await tx.run('INSERT INTO resets (token_hash, member_id, expires_at) VALUES (?,?,?)', sha(t), m.id, clock() + 15 * 60e3);
    });
    const url = `${origin(req)}/#reset=${t}`; // after the #, so it never reaches server logs
    res.json({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 480 }) });
  });
  app.post('/api/staff/members/:id/delete', asOwner, async (req, res) => {
    await removeMember(await memberFor(req.params.id));
    await log(req.staff.who, 'Deleted a card');
    res.json({ ok: true });
  });

  app.get('/api/staff/bookings', asStaff, async (req, res) => {
    const s = db.settings();
    const d = req.query.date ? date(req.query.date) : today().date;
    const days = Array.from({ length: 7 }, (_, i) => addDays(monday(d), i));
    const [counts, bookings] = await Promise.all([
      db.all("SELECT date, COUNT(*) n FROM bookings WHERE date = ANY(?) AND status = 'active' AND block IS NULL GROUP BY date", days),
      db.all("SELECT b.id, b.court, b.hour, b.member_id, b.block, b.arrived_at, m.look, m.phone, COALESCE(m.name, b.guest_name) AS name FROM bookings b LEFT JOIN members m ON m.id = b.member_id WHERE b.date = ? AND b.status = 'active' ORDER BY b.id", d),
    ]);
    res.json({
      date: d, now: today(), courts: s.courts, open_hour: s.open_hour, close_hour: s.close_hour,
      week: days.map((x) => ({ date: x, booked: counts.find((c) => c.date === x)?.n ?? 0 })),
      bookings,
    });
  });
  app.post('/api/staff/bookings', asStaff, async (req, res) => {
    const first = checkSlot(req.body, STAFF_AHEAD);
    const hours = int(req.body.hours ?? 1, 'Hours', 1, 6);
    const wanted = Array.from({ length: hours }, (_, i) => checkSlot({ ...first, hour: first.hour + i }, STAFF_AHEAD));
    const m = req.body.member_id ? await memberFor(req.body.member_id) : null;
    const guest = m ? null : text(req.body.name, 'Name', 60);
    await db.tx(async (tx) => {
      if (m) await holdMember(tx, m.id, 404, 'Card not found.');
      for (const x of wanted) {
        if (!(await book(tx, x, m?.id ?? null, guest))) throw new Oops(409, hours === 1 ? 'That slot is already booked.' : `Court ${x.court} is already booked at ${hourLabel(x.hour)}.`);
      }
    });
    await log(req.staff.who, `Booked ${slotName(first)}${hours > 1 ? ` for ${hours} hours` : ''}${m ? '' : ' for a walk-in'}`, m?.id ?? null);
    if (m) {
      note.live([m.id], { type: 'card' });
      note.push([m.id], { title: 'A court is booked for you', body: `Court ${first.court}, ${dayLabel(first.date)}, ${hourLabel(first.hour)}.`, url: '/card#group-mine' });
    }
    res.status(201).json({ ok: true });
  });
  // Closing courts for repairs, events or holidays. Games that are already booked stay as they are.
  app.post('/api/staff/blocks', asStaff, async (req, res) => {
    need(req, 'close');
    const s = db.settings();
    const d = date(req.body.date);
    const t = today();
    const courts = [...new Set(Array.isArray(req.body.courts) ? req.body.courts : [])];
    if (!courts.length) throw new Oops(400, 'Pick at least one court.');
    courts.forEach((c) => int(c, 'Court', 1, s.courts));
    const from = int(req.body.from, 'Start time', s.open_hour, s.close_hour - 1);
    const to = int(req.body.to, 'End time', from + 1, s.close_hour);
    const reason = text(req.body.reason, 'Reason', 40);
    const hours = Array.from({ length: to - from }, (_, i) => from + i).filter((h) => d > t.date || h >= t.hour);
    if (d < t.date || !hours.length) throw new Oops(400, 'That time has already passed.');
    checkSlot({ court: courts[0], date: d, hour: hours[0] }, STAFF_AHEAD);
    const out = await db.tx(async (tx) => {
      await tx.lock('blocks'); // so two closings can't get the same block number
      const all = courts.flatMap((court) => hours.map((hour) => ({ court, hour })));
      const block = (await tx.get('SELECT COALESCE(MAX(block), 0) + 1 n FROM bookings')).n;
      const { changes } = await tx.run(`INSERT INTO bookings (court, date, hour, guest_name, block, created_at)
        SELECT u.court, ?::text, u.hour, ?::text, ?::bigint, ?::bigint FROM unnest(?::int[], ?::int[]) AS u(court, hour) ON CONFLICT DO NOTHING`,
      d, reason, block, clock(), all.map((x) => x.court), all.map((x) => x.hour));
      if (!changes) throw new Oops(409, 'Everything in that time is already booked. Move or cancel those games first.');
      return { closed: changes, booked: all.length - changes };
    });
    await log(req.staff.who, `Closed ${courts.length === 1 ? `court ${courts[0]}` : `${courts.length} courts`} on ${dayLabel(d)}: ${reason}`);
    res.status(201).json(out);
  });
  app.post('/api/staff/blocks/:block/open', asStaff, async (req, res) => {
    need(req, 'close');
    const only = req.body.id ? 'AND id = ?' : '';
    const r = await db.run(`UPDATE bookings SET status = 'cancelled' WHERE block = ? AND status = 'active' ${only}`, rowId(req.params.block), ...(only ? [rowId(req.body.id)] : []));
    if (!r.changes) throw new Oops(404, 'That time is already open again.');
    await log(req.staff.who, `Opened ${r.changes} closed ${r.changes === 1 ? 'hour' : 'hours'} again`);
    res.json({ opened: r.changes });
  });
  const activeGame = async (id) => {
    const b = await db.get("SELECT * FROM bookings WHERE id = ? AND status = 'active' AND block IS NULL", rowId(id));
    if (!b) throw new Oops(404, 'That booking is no longer active.');
    return b;
  };
  app.post('/api/staff/bookings/:id/arrived', asStaff, async (req, res) => {
    const b = await activeGame(req.params.id);
    await db.run('UPDATE bookings SET arrived_at = ? WHERE id = ?', req.body.here === false ? null : clock(), b.id);
    res.json({ ok: true });
  });
  app.post('/api/staff/bookings/:id/move', asStaff, async (req, res) => {
    need(req, 'cancel');
    const b = await activeGame(req.params.id);
    const x = checkSlot(req.body, STAFF_AHEAD);
    const players = await db.tx(async (tx) => {
      const now = await tx.get("SELECT * FROM bookings WHERE id = ? AND status = 'active' FOR UPDATE", b.id);
      if (!now) throw new Oops(404, 'That booking is no longer active.');
      const taken = 'That slot is already booked.';
      if (now.court === x.court && now.date === x.date && now.hour === x.hour) throw new Oops(409, taken);
      await tx.run('UPDATE bookings SET court = ?, date = ?, hour = ?, arrived_at = NULL WHERE id = ?', x.court, x.date, x.hour, b.id).catch(unique(taken));
      const body = (p) => `We need ${p.needed} more for ${dayLabel(x.date)}, ${hourLabel(x.hour)}. Who’s in?`;
      const posts = await tx.all("SELECT * FROM posts WHERE booking_id = ? AND status != 'closed' FOR UPDATE", b.id);
      for (const p of posts) await tx.run('UPDATE posts SET date = ?, hour = ?, body = ? WHERE id = ?', x.date, x.hour, body(p), p.id);
      return (await tx.all('SELECT member_id id FROM joins WHERE post_id = ANY(?)', posts.map((p) => p.id))).map((j) => j.id);
    });
    await log(req.staff.who, `Moved a game to ${slotName(x)}`, b.member_id);
    note.push([b.member_id, ...players].filter(Boolean), { title: 'Your game was moved', body: `Now Court ${x.court}, ${dayLabel(x.date)}, ${hourLabel(x.hour)}.`, url: '/card#group-mine' });
    note.live(null, { type: 'group' });
    res.json({ ok: true });
  });
  app.post('/api/staff/bookings/:id/cancel', asStaff, async (req, res) => {
    need(req, 'cancel');
    const b = await activeGame(req.params.id);
    (await db.tx((tx) => cancelBooking(tx, b)))();
    await log(req.staff.who, `Cancelled ${slotName(b)}`, b.member_id);
    if (b.member_id) {
      note.push([b.member_id], { title: 'Your booking was cancelled', body: `Court ${b.court}, ${dayLabel(b.date)}, ${hourLabel(b.hour)}. Ask the counter for another time.`, url: '/card#book' });
    }
    res.json({ ok: true });
  });

  // ---- Owner ---------------------------------------------------------------
  const currentPromos = async (from) => (await db.all('SELECT * FROM promos WHERE ended = 0 AND end_date >= ? ORDER BY start_date, id', from)).map(promoView);
  app.get('/api/owner/dashboard', asOwner, async (req, res) => {
    const t = today();
    const from = monday(req.query.week ? date(req.query.week) : t.date);
    const [chart, quiet, numbers, players, promos, group] = await Promise.all([
      occupancy(db, from, 7), quietHours(db, t.date), stats(db, clock()), people(db, clock()), currentPromos(t.date), regulars(),
    ]);
    res.json({ today: t.date, week: from, chart, quiet, stats: numbers, ...players, promos, regulars: group.length });
  });
  app.post('/api/owner/promos', asOwner, async (req, res) => {
    const s = db.settings();
    const days = [...new Set(Array.isArray(req.body.days) ? req.body.days : [])].sort();
    if (!days.length || !days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) throw new Oops(400, 'Pick at least one day.');
    const start = int(req.body.start_hour, 'Start time', s.open_hour, s.close_hour - 1);
    const end = int(req.body.end_hour, 'End time', start + 1, s.close_hour);
    const mult = int(req.body.multiplier, 'Stamps per visit', 2, 5);
    const from = date(req.body.start_date, 'Start date');
    const to = date(req.body.end_date, 'End date');
    if (to < from || to < today().date) throw new Oops(400, 'The end date must be after the start date and not in the past.');
    const body = text(req.body.message, 'Message', 280);
    const post = await db.tx(async (tx) => {
      const { id } = await tx.get('INSERT INTO promos (days, start_hour, end_hour, multiplier, start_date, end_date, created_at) VALUES (?,?,?,?,?,?,?) RETURNING id', JSON.stringify(days), start, end, mult, from, to, clock());
      return addPost(tx, { kind: 'promo', promo_id: id, body });
    });
    await announce(post, s.business_name);
    res.status(201).json({ sent_to: (await regulars()).length });
  });
  app.post('/api/owner/promos/:id/end', asOwner, async (req, res) => {
    await db.run('UPDATE promos SET ended = 1 WHERE id = ?', rowId(req.params.id));
    note.live(null, { type: 'group' });
    res.json({ ok: true });
  });
  // The players' group, seen by the court.
  app.get('/api/owner/group', asOwner, async (req, res) => {
    const t = today();
    const [group, posts, promos, quiet] = await Promise.all([regulars(), groupPosts(null), currentPromos(t.date), quietHours(db, t.date)]);
    res.json({ today: t.date, regulars: group.length, posts, promos, quiet });
  });
  app.post('/api/owner/news', asOwner, async (req, res) => {
    await announce(await addPost(db, { kind: 'news', body: text(req.body.body, 'Message', 280) }), db.settings().business_name);
    res.status(201).json({ sent_to: (await regulars()).length });
  });
  app.get('/api/owner/players.csv', asOwner, async (req, res) => {
    const { timezone } = db.settings();
    const on = (ms) => (ms ? local(ms, timezone).date : '');
    // Quoted, and never starting like a formula, so a spreadsheet shows a name as a name.
    const cell = (v) => `"${String(v).replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;
    const number = (p) => (/^63\d{10}$/.test(p) ? `0${p.slice(2, 5)} ${p.slice(5, 8)} ${p.slice(8)}` : p);
    const rows = (await db.all(`SELECT m.*, (SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id) AS visits, (SELECT MAX(at) FROM visits v WHERE v.member_id = m.id) AS last,
      (SELECT COUNT(*) FROM rewards r WHERE r.member_id = m.id AND r.redeemed_at IS NULL) AS unused FROM members m ORDER BY m.name COLLATE "C", m.id`))
      .map((m) => [m.name, number(m.phone), on(m.created_at), m.visits, on(m.last), m.pos, m.unused]);
    res.type('text/csv').attachment(`players-${today().date}.csv`)
      .send(`\ufeff${[['Name', 'Mobile', 'Joined', 'Visits', 'Last visit', 'Stamps on card', 'Unused rewards'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`);
  });
  app.post('/api/owner/staff-logout', asOwner, async (req, res) => {
    const r = await db.run("DELETE FROM sessions WHERE role IN ('owner', 'staff') AND token_hash != ?", req.staff.token_hash);
    await log('Owner', 'Logged out all other devices');
    res.json({ ok: true, count: r.changes });
  });
  app.get('/api/owner/settings', asOwner, (req, res) => res.json({ ...db.settings(), origin: origin(req) }));
  app.post('/api/owner/settings', asOwner, async (req, res) => {
    const b = req.body;
    const size = int(b.card_size, 'Stamps per card', 3, 20);
    if (!Array.isArray(b.rewards) || !b.rewards.length || b.rewards.length > 6) throw new Oops(400, 'Add between 1 and 6 rewards.');
    const rewards = b.rewards.map((r) => ({ at: int(r?.at, 'Reward stamp', 1, size), label: text(r?.label, 'Reward name', 50) })).sort((x, y) => x.at - y.at);
    if (new Set(rewards.map((r) => r.at)).size !== rewards.length) throw new Oops(400, 'Each reward needs its own stamp number.');
    const open = int(b.open_hour, 'Opening time', 0, 23);
    try { new Intl.DateTimeFormat('en', { timeZone: String(b.timezone) }); } catch { throw new Oops(400, 'That time zone isn’t recognised. Example: Asia/Manila'); }
    const next = {
      business_name: text(b.business_name, 'Business name', 40), card_size: size, rewards,
      timezone: String(b.timezone), open_hour: open, close_hour: int(b.close_hour, 'Closing time', open + 1, 24),
      courts: int(b.courts, 'Courts', 1, 20), players: int(b.players, 'Players per game', 2, 12),
      cooldown_hours: int(b.cooldown_hours, 'Hours between stamps', 0, 72), regular_after: int(b.regular_after, 'Visits to join the group', 0, 50),
      max_upcoming: int(b.max_upcoming, 'Games held at once', 1, 50),
      booking_on: b.booking_on !== false, book_ahead: int(b.book_ahead, 'Days customers can book ahead', 1, 90),
      cancel_hours: int(b.cancel_hours, 'Hours before a game', 0, 72), notice: text(b.notice, 'Notice', 160, 0),
      shared_pin: b.shared_pin !== false, lock_minutes: int(b.lock_minutes, 'Minutes before locking', 0, 240),
      staff_can: Object.fromEntries(Object.keys(DEFAULTS.staff_can).map((k) => [k, b.staff_can?.[k] !== false])),
      public_url: link(b.public_url, 'Web address'), messenger_url: link(b.messenger_url, 'Messenger group link'),
    };
    if (!next.shared_pin) await db.run("DELETE FROM sessions WHERE role = 'staff' AND staff_id IS NULL");
    await db.setKey('business', next);
    await log('Owner', 'Changed the settings');
    res.json({ ok: true });
  });
  app.get('/api/owner/join-qr.svg', asOwner, (req, res) => sendQr(res, `${origin(req)}/`));

  // ---- Pages ---------------------------------------------------------------
  const page = (file) => (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(ROOT, 'public', file));
  app.get('/', page('index.html'));
  app.get('/card', page('card.html'));
  app.get('/staff', page('staff.html'));
  app.get('/setup', page('setup.html'));
  app.get('/poster', page('poster.html'));
  const vendor = { maxAge: '30d' };
  app.use('/vendor/jsqr', express.static(path.join(ROOT, 'node_modules/jsqr/dist'), vendor));
  app.use('/vendor/jakarta', express.static(path.join(ROOT, 'node_modules/@fontsource-variable/plus-jakarta-sans/files'), vendor));
  app.use('/vendor/pacifico', express.static(path.join(ROOT, 'node_modules/@fontsource/pacifico/files'), vendor));
  app.use(express.static(path.join(ROOT, 'public'), { index: false, setHeaders: (res, file) => res.set('Cache-Control', file.includes(`${path.sep}art${path.sep}me${path.sep}`) ? 'public, max-age=86400' : 'no-cache') }));

  app.use((req, res) => {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found.' });
    res.status(404).type('text').send('Page not found.');
  });
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (res.headersSent) return res.end();
    const status = err instanceof Oops ? err.status : err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err.stack || err); // never err.detail: it can hold phone numbers
    res.status(status).json({ error: err instanceof Oops ? err.message : status === 500 ? 'Something went wrong. Try again.' : 'That request couldn’t be read.', ...(err.extra || {}) });
  });
  return app;
}
