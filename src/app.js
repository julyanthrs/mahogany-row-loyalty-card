import express from 'express';
import QRCode from 'qrcode';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Oops } from './errors.js';
import { token, sha, cardCode, hashSecret, checkSecret, startSession, readSession, limiter } from './auth.js';
import { local, addDays, isDate, monday, hourLabel, dayLabel } from './time.js';
import { addVisit, undoVisit, redeem, cardOf, activePromo, occupancy, quietHours, stats } from './loyalty.js';
import { createNotifier } from './notify.js';
import { isLook, firstLook } from '../public/js/looks.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOOK_AHEAD = 28;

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

  const asMember = (req, res, next) => {
    const s = readSession(db, cookies(req).card, clock());
    req.member = s?.member_id && db.get('SELECT * FROM members WHERE id = ?', s.member_id);
    if (!req.member) throw new Oops(401, 'Log in first.');
    next();
  };
  const staffRole = (req) => {
    const s = readSession(db, cookies(req).staff, clock());
    return s && (s.role === 'owner' || s.role === 'staff') ? s.role : null;
  };
  const asStaff = (req, res, next) => {
    req.role = staffRole(req);
    if (!req.role) throw new Oops(401, 'Log in first.');
    next();
  };
  const asOwner = (req, res, next) => asStaff(req, res, () => {
    if (req.role !== 'owner') throw new Oops(403, 'Only the owner can do that.');
    next();
  });

  const publicInfo = () => {
    const s = db.settings();
    return {
      business_name: s.business_name, card_size: s.card_size, rewards: s.rewards,
      open_hour: s.open_hour, close_hour: s.close_hour, courts: s.courts, players: s.players,
      regular_after: s.regular_after, messenger_url: s.messenger_url,
    };
  };
  const visitsOf = (id) => db.get('SELECT COUNT(*) n FROM visits WHERE member_id = ?', id).n;
  const isRegular = (id) => visitsOf(id) >= db.settings().regular_after;
  const regulars = (except) => db.all('SELECT m.id FROM members m WHERE (SELECT COUNT(*) FROM visits v WHERE v.member_id = m.id) >= ?', db.settings().regular_after)
    .map((r) => r.id).filter((id) => id !== except);
  const promoView = (p) => p && {
    id: p.id, days: JSON.parse(p.days), start_hour: p.start_hour, end_hour: p.end_hour,
    multiplier: p.multiplier, start_date: p.start_date, end_date: p.end_date,
  };

  // ---- Joining and opening a card ------------------------------------------
  app.get('/api/public', (req, res) => {
    const s = readSession(db, cookies(req).card, clock());
    res.json({ ...publicInfo(), has_card: Boolean(s?.member_id), ready: Boolean(db.getKey('auth')) });
  });

  const TAKEN = 'That number already has a card.';
  const openCard = (req, res, id) => setCookie(req, res, 'card', startSession(db, 'member', id, clock()));
  const signOut = (id) => {
    db.run('DELETE FROM sessions WHERE member_id = ?', id);
    db.run('DELETE FROM push_subs WHERE member_id = ?', id);
  };

  app.post('/api/join', async (req, res) => {
    joins.check(req.ip, clock());
    const name = text(req.body.name, 'Name', 60);
    const number = phone(req.body.phone);
    const password = newPassword(req.body.password, number);
    if (req.body.consent !== true) throw new Oops(400, 'Tick the box to agree before getting a card.');
    const taken = () => { if (db.get('SELECT 1 FROM members WHERE phone = ?', number)) throw new Oops(409, TAKEN, { taken: true }); };
    taken();
    joins.hit(req.ip, clock());
    const hash = await hashSecret(password);
    taken(); // again, because someone may have joined with it while the password was being hashed
    const m = db.run('INSERT INTO members (code, password, name, phone, look, created_at) VALUES (?,?,?,?,?,?)', cardCode(), hash, name, number, firstLook(name), clock());
    openCard(req, res, m.lastInsertRowid);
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
    const m = db.get('SELECT id, password FROM members WHERE phone = ?', number);
    if (!m || !(await checkSecret(String(password ?? '').slice(0, 200), m.password))) return null;
    logins.clear(mine);
    return m.id;
  };
  app.post('/api/login', async (req, res) => {
    const id = await checkPassword(req, phone(req.body.phone), req.body.password);
    if (!id) throw new Oops(401, 'Wrong number or password.');
    openCard(req, res, id);
    res.json({ ok: true });
  });
  app.post('/api/logout', asMember, (req, res) => {
    db.run('DELETE FROM sessions WHERE token_hash = ?', sha(cookies(req).card));
    if (req.body.endpoint) db.run('DELETE FROM push_subs WHERE endpoint = ? AND member_id = ?', String(req.body.endpoint), req.member.id);
    res.clearCookie(`${cookiePrefix}card`, { path: '/' }).json({ ok: true });
  });
  // Changing how you log in, or deleting the account, always asks for the password again.
  const confirmed = async (req, password) => {
    if (!(await checkPassword(req, req.member.phone, password))) throw new Oops(403, 'Your current password is wrong.');
  };
  const newLogin = (req, res, change) => {
    const { id } = req.member;
    db.tx(() => {
      change(id);
      db.run('DELETE FROM resets WHERE member_id = ?', id);
      signOut(id);
    });
    openCard(req, res, id);
    note.hangUp(id);
    res.json({ ok: true });
  };
  app.post('/api/me/password', asMember, async (req, res) => {
    const password = newPassword(req.body.password, req.member.phone);
    await confirmed(req, req.body.current);
    const hash = await hashSecret(password);
    newLogin(req, res, (id) => db.run('UPDATE members SET password = ? WHERE id = ?', hash, id));
  });
  app.post('/api/me/phone', asMember, async (req, res) => {
    const number = phone(req.body.phone);
    if (number === req.member.phone) throw new Oops(400, 'That’s already your number.');
    await confirmed(req, req.body.current);
    newLogin(req, res, (id) => {
      if (db.get('SELECT 1 FROM members WHERE phone = ?', number)) throw new Oops(409, 'Another account already uses that number.');
      db.run('UPDATE members SET phone = ? WHERE id = ?', number, id);
    });
  });
  app.post('/api/me/name', asMember, (req, res) => {
    db.run('UPDATE members SET name = ? WHERE id = ?', text(req.body.name, 'Name', 60), req.member.id);
    res.json({ ok: true });
  });
  app.post('/api/me/look', asMember, (req, res) => {
    if (!isLook(req.body.look)) throw new Oops(400, 'That look isn’t available. Reload the page and try again.');
    db.run('UPDATE members SET look = ? WHERE id = ?', req.body.look, req.member.id);
    res.json({ ok: true });
  });
  app.post('/api/me/delete', asMember, async (req, res) => {
    await confirmed(req, req.body.current);
    removeMember(req.member);
    res.clearCookie(`${cookiePrefix}card`, { path: '/' }).json({ ok: true });
  });
  // Forgotten password: the counter shows a QR code that works once, for 15 minutes.
  app.post('/api/reset', async (req, res) => {
    const key = sha(String(req.body.token || ''));
    const find = () => {
      const r = db.get('SELECT m.id, m.phone FROM resets r JOIN members m ON m.id = r.member_id WHERE r.token_hash = ? AND r.expires_at > ?', key, clock());
      if (!r) throw new Oops(410, 'That code has expired or was already used. Ask the counter for a new one.');
      return r;
    };
    const m = find();
    const hash = await hashSecret(newPassword(req.body.password, m.phone));
    db.tx(() => {
      find();
      db.run('UPDATE members SET password = ? WHERE id = ?', hash, m.id);
      db.run('DELETE FROM resets WHERE member_id = ?', m.id);
      signOut(m.id);
    });
    openCard(req, res, m.id);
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
  const bookingView = (b) => {
    const p = db.get("SELECT * FROM posts WHERE booking_id = ? AND kind = 'player' AND status != 'closed' ORDER BY id DESC LIMIT 1", b.id);
    return {
      id: b.id, court: b.court, date: b.date, hour: b.hour,
      looking: p ? { needed: p.needed, joined: db.all('SELECT m.name FROM joins j JOIN members m ON m.id = j.member_id WHERE j.post_id = ? ORDER BY j.at', p.id).map((r) => shortName(r.name)) } : null,
    };
  };

  app.get('/api/me', asMember, (req, res) => {
    const m = req.member;
    const t = today();
    const upcoming = db.all("SELECT * FROM bookings WHERE member_id = ? AND status = 'active' AND (date > ? OR (date = ? AND hour >= ?)) ORDER BY date, hour", m.id, t.date, t.date, t.hour);
    const joined = db.all(`SELECT p.date, p.hour, h.name host, b.court FROM joins j JOIN posts p ON p.id = j.post_id JOIN members h ON h.id = p.member_id
      LEFT JOIN bookings b ON b.id = p.booking_id WHERE j.member_id = ? AND p.status != 'closed' AND (p.date > ? OR (p.date = ? AND p.hour >= ?)) ORDER BY p.date, p.hour`, m.id, t.date, t.date, t.hour);
    const promo = db.all('SELECT * FROM promos WHERE ended = 0 AND end_date >= ? ORDER BY start_date', t.date)[0];
    res.json({
      ...publicInfo(), name: m.name, look: m.look, phone: m.phone, code: m.code, card: cardOf(db, m), regular: isRegular(m.id), today: t,
      history: db.all('SELECT at, stamps FROM visits WHERE member_id = ? ORDER BY at DESC LIMIT 12', m.id),
      bookings: upcoming.map(bookingView),
      joined: joined.map((j) => ({ ...j, host: shortName(j.host) })),
      promo: promoView(promo), promo_live: Boolean(activePromo(db, clock())),
      push_key: note.publicKey,
    });
  });
  app.get('/api/me/live', asMember, (req, res) => note.listen(req.member.id, req, res));
  const sendQr = async (res, value) => res.type('image/svg+xml').set('Cache-Control', 'no-store').send(await QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
  app.get('/api/me/qr.svg', asMember, (req, res) => sendQr(res, req.member.code));
  app.post('/api/me/push', asMember, (req, res) => {
    note.subscribe(req.member.id, req.body.subscription || {});
    res.json({ ok: true });
  });

  // ---- Bookings ------------------------------------------------------------
  const checkSlot = ({ court, date: d, hour }) => {
    const s = db.settings();
    const t = today();
    int(court, 'Court', 1, s.courts);
    int(hour, 'Hour', s.open_hour, s.close_hour - 1);
    date(d);
    if (d < t.date || (d === t.date && hour < t.hour)) throw new Oops(400, 'That time has already passed.');
    if (d > addDays(t.date, BOOK_AHEAD)) throw new Oops(400, `Bookings open ${BOOK_AHEAD} days ahead.`);
    return { court, date: d, hour };
  };
  const slotTaken = (x) => Boolean(db.get("SELECT 1 FROM bookings WHERE court = ? AND date = ? AND hour = ? AND status = 'active'", x.court, x.date, x.hour));
  const book = (x, memberId, guest) => db.run('INSERT INTO bookings (court, date, hour, member_id, guest_name, created_at) VALUES (?,?,?,?,?,?)', x.court, x.date, x.hour, memberId, guest, clock()).lastInsertRowid;

  app.get('/api/slots', asMember, (req, res) => {
    const d = date(req.query.date);
    const s = db.settings();
    res.json({
      date: d, courts: s.courts, open_hour: s.open_hour, close_hour: s.close_hour, now: today(), last_date: addDays(today().date, BOOK_AHEAD),
      taken: db.all("SELECT court, hour, member_id FROM bookings WHERE date = ? AND status = 'active'", d).map((b) => ({ court: b.court, hour: b.hour, mine: b.member_id === req.member.id })),
    });
  });

  app.post('/api/bookings', asMember, (req, res) => {
    const s = db.settings();
    const first = checkSlot(req.body);
    const wanted = [first];
    if (req.body.weekly === true) for (let w = 1; w < 4; w++) wanted.push({ ...first, date: addDays(first.date, 7 * w) });
    const out = db.tx(() => {
      if (slotTaken(first)) throw new Oops(409, 'Someone just took that slot. Pick another one.');
      const t = today();
      const have = db.get("SELECT COUNT(*) n FROM bookings WHERE member_id = ? AND status = 'active' AND date >= ?", req.member.id, t.date).n;
      const free = wanted.filter((x) => !slotTaken(x));
      if (have + free.length > s.max_upcoming) throw new Oops(409, `You can hold ${s.max_upcoming} upcoming games at a time. You have ${have}.`);
      free.forEach((x) => book(x, req.member.id, null));
      return { booked: free.map((x) => x.date), skipped: wanted.filter((x) => !free.includes(x)).map((x) => x.date) };
    });
    res.status(201).json(out);
  });

  const cancelBooking = (b) => {
    const told = db.tx(() => {
      db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", b.id);
      const ids = db.all("SELECT j.member_id id FROM joins j JOIN posts p ON p.id = j.post_id WHERE p.booking_id = ? AND p.status != 'closed'", b.id).map((r) => r.id);
      db.run("UPDATE posts SET status = 'closed' WHERE booking_id = ?", b.id);
      return ids;
    });
    if (told.length) note.push(told, { title: 'Game cancelled', body: `${dayLabel(b.date)}, ${hourLabel(b.hour)} is off.`, url: '/card#group' });
    note.live(null, { type: 'group' });
  };
  const leaveGame = (p, m) => {
    if (!db.run('DELETE FROM joins WHERE post_id = ? AND member_id = ?', p.id, m.id).changes) return;
    db.run("UPDATE posts SET status = 'open' WHERE id = ?", p.id);
    note.push([p.member_id], { title: `${shortName(m.name)} backed out`, body: `${dayLabel(p.date)}, ${hourLabel(p.hour)} is open to the group again.`, url: '/card#group' });
    note.live(null, { type: 'group' });
  };
  // Deleting an account frees its courts and its places in other people's games, and tells those players.
  // Past bookings stay without a name, so the owner's court statistics don't change.
  const removeMember = (m) => {
    const t = today();
    const ahead = '(date > ? OR (date = ? AND hour >= ?))';
    db.all(`SELECT * FROM bookings WHERE member_id = ? AND status = 'active' AND ${ahead}`, m.id, t.date, t.date, t.hour).forEach(cancelBooking);
    db.all(`SELECT p.* FROM posts p JOIN joins j ON j.post_id = p.id WHERE j.member_id = ? AND p.status != 'closed' AND ${ahead}`, m.id, t.date, t.date, t.hour).forEach((p) => leaveGame(p, m));
    db.tx(() => {
      db.run("UPDATE bookings SET member_id = NULL, guest_name = 'Past player' WHERE member_id = ? AND status = 'active'", m.id);
      db.run('DELETE FROM members WHERE id = ?', m.id);
    });
    note.hangUp(m.id);
    note.live(null, { type: 'group' });
  };
  const ownBooking = (req) => {
    const b = db.get("SELECT * FROM bookings WHERE id = ? AND member_id = ? AND status = 'active'", Number(req.params.id), req.member.id);
    if (!b) throw new Oops(404, 'That booking is no longer active.');
    return b;
  };
  app.post('/api/bookings/:id/cancel', asMember, (req, res) => {
    cancelBooking(ownBooking(req));
    res.json({ ok: true });
  });

  // ---- Players' group ------------------------------------------------------
  const asRegular = (req, res, next) => asMember(req, res, () => {
    const n = db.settings().regular_after;
    if (!isRegular(req.member.id)) throw new Oops(403, `The group opens after ${n === 1 ? 'your first visit' : `${n} visits`}.`);
    next();
  });
  const announce = (post, title, except) => {
    note.push(regulars(except), { title, body: post.body, url: '/card#group' });
    note.live(null, { type: 'group' });
  };
  const addPost = (p) => {
    const id = db.run('INSERT INTO posts (kind, member_id, booking_id, promo_id, body, date, hour, needed, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      p.kind, p.member_id ?? null, p.booking_id ?? null, p.promo_id ?? null, p.body, p.date ?? null, p.hour ?? null, p.needed ?? null, clock()).lastInsertRowid;
    return db.get('SELECT * FROM posts WHERE id = ?', id);
  };

  app.get('/api/group', asRegular, (req, res) => {
    const t = today();
    const posts = db.all(`SELECT p.*, m.name, m.look, b.court, r.end_date, r.ended, r.multiplier FROM posts p LEFT JOIN members m ON m.id = p.member_id
      LEFT JOIN bookings b ON b.id = p.booking_id LEFT JOIN promos r ON r.id = p.promo_id
      WHERE p.status != 'closed' AND p.created_at > ? ORDER BY p.created_at DESC, p.id DESC LIMIT 80`, clock() - 45 * 864e5)
      .filter((p) => (p.kind === 'player' ? p.date > t.date || (p.date === t.date && p.hour >= t.hour)
        : p.kind === 'promo' ? !p.ended && p.end_date >= t.date : clock() - p.created_at < 14 * 864e5));
    res.json({
      players: db.settings().players,
      posts: posts.map((p) => {
        const j = p.kind === 'player' ? db.all('SELECT j.member_id id, m.name FROM joins j JOIN members m ON m.id = j.member_id WHERE j.post_id = ? ORDER BY j.at', p.id) : [];
        return {
          id: p.id, kind: p.kind, by: p.name ? shortName(p.name) : null, look: p.look, body: p.body, date: p.date, hour: p.hour, court: p.court,
          needed: p.needed, status: p.status, at: p.created_at, multiplier: p.multiplier, joined: j.map((x) => shortName(x.name)),
          mine: p.member_id === req.member.id, in: j.some((x) => x.id === req.member.id),
        };
      }),
    });
  });

  // "Someone backed out": keeps the court and asks the regulars for a replacement.
  app.post('/api/bookings/:id/find-player', asRegular, (req, res) => {
    const s = db.settings();
    const b = ownBooking(req);
    const needed = int(req.body.needed, 'Players needed', 1, s.players - 1);
    if (db.get("SELECT 1 FROM posts WHERE booking_id = ? AND kind = 'player' AND status != 'closed'", b.id)) throw new Oops(409, 'You already asked the group about this game.');
    const post = addPost({
      kind: 'player', member_id: req.member.id, booking_id: b.id, date: b.date, hour: b.hour, needed,
      body: `We need ${needed} more for ${dayLabel(b.date)}, ${hourLabel(b.hour)}. Who’s in?`,
    });
    announce(post, `${shortName(req.member.name)} needs ${needed === 1 ? 'a player' : `${needed} players`}`, req.member.id);
    res.status(201).json({ ok: true });
  });

  app.post('/api/group', asRegular, (req, res) => {
    const recent = db.get("SELECT COUNT(*) n FROM posts WHERE member_id = ? AND created_at > ?", req.member.id, clock() - 3600e3).n;
    if (recent >= 5) throw new Oops(429, 'That’s a lot of posts. Try again in an hour.');
    const post = addPost({ kind: 'message', member_id: req.member.id, body: text(req.body.body, 'Message', 280) });
    announce(post, `${shortName(req.member.name)} in the group`, req.member.id);
    res.status(201).json({ ok: true });
  });

  const openGame = (req) => {
    const t = today();
    const p = db.get("SELECT * FROM posts WHERE id = ? AND kind = 'player' AND status != 'closed'", Number(req.params.id));
    if (!p || p.date < t.date || (p.date === t.date && p.hour < t.hour)) throw new Oops(404, 'That game is no longer open.');
    return p;
  };
  app.post('/api/group/:id/join', asRegular, (req, res) => {
    const p = openGame(req);
    if (p.member_id === req.member.id) throw new Oops(400, 'This is your own game.');
    const full = db.tx(() => {
      const n = db.get('SELECT COUNT(*) n FROM joins WHERE post_id = ?', p.id).n;
      if (db.get('SELECT 1 FROM joins WHERE post_id = ? AND member_id = ?', p.id, req.member.id)) return n >= p.needed;
      if (n >= p.needed) throw new Oops(409, 'Someone got there first. This game is full.');
      db.run('INSERT INTO joins (post_id, member_id, at) VALUES (?,?,?)', p.id, req.member.id, clock());
      if (n + 1 >= p.needed) db.run("UPDATE posts SET status = 'filled' WHERE id = ?", p.id);
      return n + 1 >= p.needed;
    });
    note.push([p.member_id], { title: full ? 'Game on! You’re complete' : `${shortName(req.member.name)} is in`, body: `${shortName(req.member.name)} joined ${dayLabel(p.date)}, ${hourLabel(p.hour)}.`, url: '/card#group' });
    note.live(null, { type: 'group' });
    res.json({ full });
  });
  app.post('/api/group/:id/leave', asRegular, (req, res) => {
    leaveGame(openGame(req), req.member);
    res.json({ ok: true });
  });
  app.post('/api/group/:id/remove', (req, res) => {
    const p = db.get('SELECT * FROM posts WHERE id = ?', Number(req.params.id));
    const s = readSession(db, cookies(req).card, clock());
    if (!p) throw new Oops(404, 'That post is already gone.');
    if (staffRole(req) !== 'owner' && !(s && p.member_id === s.member_id)) throw new Oops(403, 'You can only remove your own posts.');
    db.run("UPDATE posts SET status = 'closed' WHERE id = ?", p.id);
    note.live(null, { type: 'group' });
    res.json({ ok: true });
  });

  // ---- Setup and staff log-in ----------------------------------------------
  const secretRules = (password, pin) => {
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw new Oops(400, 'The owner password needs at least 10 characters.');
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) throw new Oops(400, 'The staff PIN needs exactly 6 digits.');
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
    if (db.getKey('auth')) throw new Oops(409, 'This is already set up. Log in instead.');
    db.setKey('auth', auth);
    db.setKey('business', { ...db.getKey('business'), business_name: name });
    setCookie(req, res, 'staff', startSession(db, 'owner', null, clock()));
    res.status(201).json({ ok: true });
  });
  app.get('/api/staff/session', (req, res) => res.json({ role: staffRole(req), ready: Boolean(db.getKey('auth')), ...publicInfo() }));
  app.post('/api/staff/login', async (req, res) => {
    logins.check(req.ip, clock());
    logins.hit(req.ip, clock()); // counted before the slow check, so parallel guesses can't slip through
    const secret = String(req.body.secret || '').slice(0, 200);
    const auth = db.getKey('auth') || {};
    const role = (await checkSecret(secret, auth.owner)) ? 'owner' : (await checkSecret(secret, auth.staff)) ? 'staff' : null;
    if (!role) throw new Oops(401, 'Wrong password or PIN.');
    logins.clear(req.ip);
    setCookie(req, res, 'staff', startSession(db, role, null, clock()));
    res.json({ role });
  });
  app.post('/api/staff/logout', asStaff, (req, res) => {
    db.run('DELETE FROM sessions WHERE token_hash = ?', readSession(db, cookies(req).staff, clock()).token_hash);
    res.clearCookie(`${cookiePrefix}staff`, { path: '/' }).json({ ok: true });
  });

  // ---- Counter -------------------------------------------------------------
  const memberFor = (id) => {
    const m = db.get('SELECT * FROM members WHERE id = ?', Number(id));
    if (!m) throw new Oops(404, 'Card not found.');
    return m;
  };
  const staffView = (m) => {
    const last = db.get('SELECT at, stamps FROM visits WHERE member_id = ? ORDER BY at DESC, id DESC LIMIT 1', m.id);
    const promo = activePromo(db, clock());
    return { id: m.id, name: m.name, look: m.look, phone: m.phone, code: m.code, card: cardOf(db, m), last, can_undo: Boolean(last && clock() - last.at < 15 * 60e3), next_stamps: promo ? promo.multiplier : 1 };
  };
  app.get('/api/staff/members', asStaff, (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 60);
    const digits = q.replace(/\D/g, '').replace(/^0/, '');
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = q
      ? db.all("SELECT * FROM members WHERE name LIKE ? ESCAPE '\\' OR code = ? OR (? != '' AND phone LIKE ?) ORDER BY name LIMIT 12", like, q.toUpperCase(), digits.length >= 4 ? digits : '', `%${digits}%`)
      : db.all('SELECT m.* FROM members m ORDER BY COALESCE((SELECT MAX(at) FROM visits v WHERE v.member_id = m.id), m.created_at) DESC LIMIT 6');
    res.json(rows.map((m) => ({ id: m.id, name: m.name, look: m.look, phone: m.phone, pos: Math.min(m.pos, db.settings().card_size) })));
  });
  app.get('/api/staff/code/:code', asStaff, (req, res) => {
    const m = db.get('SELECT * FROM members WHERE code = ?', req.params.code.toUpperCase());
    if (!m) throw new Oops(404, 'That QR code isn’t one of our cards.');
    res.json(staffView(m));
  });
  app.get('/api/staff/members/:id', asStaff, (req, res) => res.json(staffView(memberFor(req.params.id))));
  app.post('/api/staff/members/:id/stamp', asStaff, (req, res) => {
    const m = memberFor(req.params.id);
    const force = req.body.force === true;
    if (force && req.role !== 'owner') throw new Oops(403, 'Only the owner can stamp again this soon.');
    const r = addVisit(db, m.id, { now: clock(), role: req.role, force });
    note.live([m.id], { type: 'stamp', ...r });
    note.push([m.id], r.earned.length
      ? { title: 'You earned a reward!', body: `${r.earned.join(' and ')}. Show your card at the counter.`, url: '/card' }
      : { title: r.doubled ? `${r.stamps} stamps added` : 'Stamp added', body: `You’re at ${r.pos} of ${db.settings().card_size}.`, url: '/card' });
    res.json({ result: r, member: staffView(memberFor(m.id)) });
  });
  app.post('/api/staff/members/:id/undo', asStaff, (req, res) => {
    const m = memberFor(req.params.id);
    undoVisit(db, m.id, clock());
    note.live([m.id], { type: 'card' });
    res.json({ member: staffView(memberFor(m.id)) });
  });
  app.post('/api/staff/rewards/:id/redeem', asStaff, (req, res) => {
    const r = redeem(db, Number(req.params.id), clock());
    note.live([r.member_id], { type: 'redeemed', label: r.label });
    res.json({ member: staffView(memberFor(r.member_id)) });
  });
  app.post('/api/staff/members/:id/reset', asStaff, async (req, res) => {
    const m = memberFor(req.params.id);
    const t = token(24);
    db.tx(() => {
      db.run('DELETE FROM resets WHERE member_id = ? OR expires_at < ?', m.id, clock());
      db.run('INSERT INTO resets (token_hash, member_id, expires_at) VALUES (?,?,?)', sha(t), m.id, clock() + 15 * 60e3);
    });
    const url = `${origin(req)}/#reset=${t}`; // after the #, so it never reaches server logs
    res.json({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 480 }) });
  });
  app.post('/api/staff/members/:id/delete', asOwner, (req, res) => {
    removeMember(memberFor(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/staff/bookings', asStaff, (req, res) => {
    const s = db.settings();
    const d = req.query.date ? date(req.query.date) : today().date;
    res.json({
      date: d, now: today(), courts: s.courts, open_hour: s.open_hour, close_hour: s.close_hour,
      week: Array.from({ length: 7 }, (_, i) => addDays(monday(d), i)).map((x) => ({ date: x, booked: db.get("SELECT COUNT(*) n FROM bookings WHERE date = ? AND status = 'active'", x).n })),
      bookings: db.all("SELECT b.id, b.court, b.hour, b.member_id, m.look, m.phone, COALESCE(m.name, b.guest_name) name FROM bookings b LEFT JOIN members m ON m.id = b.member_id WHERE b.date = ? AND b.status = 'active'", d),
    });
  });
  app.post('/api/staff/bookings', asStaff, (req, res) => {
    const x = checkSlot(req.body);
    const guest = text(req.body.name, 'Name', 60);
    db.tx(() => {
      if (slotTaken(x)) throw new Oops(409, 'That slot is already booked.');
      book(x, null, guest);
    });
    res.status(201).json({ ok: true });
  });
  app.post('/api/staff/bookings/:id/cancel', asStaff, (req, res) => {
    const b = db.get("SELECT * FROM bookings WHERE id = ? AND status = 'active'", Number(req.params.id));
    if (!b) throw new Oops(404, 'That booking is already cancelled.');
    cancelBooking(b);
    if (b.member_id) {
      note.push([b.member_id], { title: 'Your booking was cancelled', body: `Court ${b.court}, ${dayLabel(b.date)}, ${hourLabel(b.hour)}. Ask the counter for another time.`, url: '/card#book' });
    }
    res.json({ ok: true });
  });

  // ---- Owner ---------------------------------------------------------------
  app.get('/api/owner/dashboard', asOwner, (req, res) => {
    const t = today();
    const from = monday(req.query.week ? date(req.query.week) : t.date);
    res.json({
      today: t.date, week: from, chart: occupancy(db, from, 7), quiet: quietHours(db, t.date), stats: stats(db, clock()),
      promos: db.all('SELECT * FROM promos WHERE ended = 0 AND end_date >= ? ORDER BY start_date', t.date).map(promoView),
      regulars: regulars().length,
    });
  });
  app.post('/api/owner/promos', asOwner, (req, res) => {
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
    const post = db.tx(() => {
      const id = db.run('INSERT INTO promos (days, start_hour, end_hour, multiplier, start_date, end_date, created_at) VALUES (?,?,?,?,?,?,?)', JSON.stringify(days), start, end, mult, from, to, clock()).lastInsertRowid;
      return addPost({ kind: 'promo', promo_id: id, body });
    });
    announce(post, s.business_name);
    res.status(201).json({ sent_to: regulars().length });
  });
  app.post('/api/owner/promos/:id/end', asOwner, (req, res) => {
    db.run('UPDATE promos SET ended = 1 WHERE id = ?', Number(req.params.id));
    note.live(null, { type: 'group' });
    res.json({ ok: true });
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
      public_url: link(b.public_url, 'Web address'), messenger_url: link(b.messenger_url, 'Messenger group link'),
    };
    if (b.password || b.pin) {
      const auth = db.getKey('auth');
      if (b.password) { secretRules(b.password, '000000'); auth.owner = await hashSecret(b.password); }
      if (b.pin) { secretRules('x'.repeat(10), b.pin); auth.staff = await hashSecret(b.pin); }
      db.setKey('auth', auth);
      if (b.password) db.run("DELETE FROM sessions WHERE role = 'owner' AND token_hash != ?", readSession(db, cookies(req).staff, clock()).token_hash);
      if (b.pin) db.run("DELETE FROM sessions WHERE role = 'staff'");
    }
    db.setKey('business', next);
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
    if (status === 500) console.error(err);
    res.status(status).json({ error: err instanceof Oops ? err.message : status === 500 ? 'Something went wrong. Try again.' : 'That request couldn’t be read.', ...(err.extra || {}) });
  });
  return app;
}
