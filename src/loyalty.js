import { Oops } from './errors.js';
import { local, addDays } from './time.js';

const UNDO_MS = 15 * 60 * 1000;

export function activePromo(db, now) {
  const { timezone } = db.settings();
  const t = local(now, timezone);
  return db.all('SELECT * FROM promos WHERE ended = 0 AND start_date <= ? AND end_date >= ? ORDER BY multiplier DESC', t.date, t.date)
    .find((p) => JSON.parse(p.days).includes(t.dow) && t.hour >= p.start_hour && t.hour < p.end_hour);
}

export function addVisit(db, memberId, { now, role, force = false }) {
  return db.tx(() => {
    const s = db.settings();
    const m = db.get('SELECT * FROM members WHERE id = ?', memberId);
    if (!m) throw new Oops(404, 'Card not found.');
    const last = db.get('SELECT at FROM visits WHERE member_id = ? ORDER BY at DESC, id DESC LIMIT 1', memberId);
    const wait = last ? last.at + s.cooldown_hours * 3600e3 - now : 0;
    if (wait > 0 && !force) {
      const mins = Math.max(1, Math.round((now - last.at) / 60e3));
      const ago = mins < 60 ? `${mins} min` : `${Math.round(mins / 60)} hr`;
      throw new Oops(409, `Already stamped ${ago} ago. One visit counts once every ${s.cooldown_hours} hours.`, { cooldown: true });
    }
    const promo = activePromo(db, now);
    const stamps = promo ? promo.multiplier : 1;
    const visit = db.run(
      'INSERT INTO visits (member_id, at, local_date, stamps, pos_before, card_before, by_role) VALUES (?,?,?,?,?,?,?)',
      memberId, now, local(now, s.timezone).date, stamps, m.pos, m.card_no, role);
    let { pos, card_no: card } = m;
    const earned = [];
    for (let i = 0; i < stamps; i++) {
      // A full card stays on show until the next stamp, which starts a new one.
      if (pos >= s.card_size) { pos = 0; card++; }
      pos++;
      for (const r of s.rewards.filter((x) => x.at === pos)) {
        db.run('INSERT INTO rewards (member_id, visit_id, label, earned_at) VALUES (?,?,?,?)', memberId, visit.lastInsertRowid, r.label, now);
        earned.push(r.label);
      }
    }
    db.run('UPDATE members SET pos = ?, card_no = ? WHERE id = ?', pos, card, memberId);
    return { stamps, pos, earned, doubled: stamps > 1 };
  });
}

export function undoVisit(db, memberId, now) {
  return db.tx(() => {
    const v = db.get('SELECT * FROM visits WHERE member_id = ? ORDER BY at DESC, id DESC LIMIT 1', memberId);
    if (!v || now - v.at > UNDO_MS) throw new Oops(409, 'Only a stamp from the last 15 minutes can be undone.');
    if (db.get('SELECT 1 FROM rewards WHERE visit_id = ? AND redeemed_at IS NOT NULL', v.id)) {
      throw new Oops(409, 'A reward from that visit was already used, so it can’t be undone.');
    }
    db.run('DELETE FROM visits WHERE id = ?', v.id); // its unused rewards go with it
    db.run('UPDATE members SET pos = ?, card_no = ? WHERE id = ?', v.pos_before, v.card_before, memberId);
  });
}

export function redeem(db, rewardId, now) {
  const done = db.run('UPDATE rewards SET redeemed_at = ? WHERE id = ? AND redeemed_at IS NULL', now, rewardId);
  if (!done.changes) throw new Oops(409, 'That reward was already used.');
  return db.get('SELECT * FROM rewards WHERE id = ?', rewardId);
}

export function cardOf(db, m) {
  const s = db.settings();
  const pos = Math.min(m.pos, s.card_size);
  const next = s.rewards.filter((r) => r.at > pos).sort((a, b) => a.at - b.at)[0];
  return {
    pos, size: s.card_size, card_no: m.card_no,
    visits: db.get('SELECT COUNT(*) n FROM visits WHERE member_id = ?', m.id).n,
    next: next ? { label: next.label, left: next.at - pos } : null,
    rewards: db.all('SELECT id, label, earned_at FROM rewards WHERE member_id = ? AND redeemed_at IS NULL ORDER BY earned_at', m.id),
  };
}

// ---- Owner dashboard -------------------------------------------------------

const BLOCK = 3; // the chart groups the day into 3-hour rows

export function blocks(s) {
  const out = [];
  for (let h = s.open_hour; h < s.close_hour; h += BLOCK) out.push({ start: h, end: Math.min(h + BLOCK, s.close_hour) });
  return out;
}

export function occupancy(db, from, days) {
  const s = db.settings();
  const rows = db.all("SELECT date, hour FROM bookings WHERE status = 'active' AND block IS NULL AND date >= ? AND date <= ?", from, addDays(from, days - 1));
  const count = new Map();
  for (const r of rows) {
    const k = `${r.date}|${Math.floor((r.hour - s.open_hour) / BLOCK)}`;
    count.set(k, (count.get(k) || 0) + 1);
  }
  return blocks(s).map((b, i) => ({
    ...b,
    days: Array.from({ length: days }, (_, d) => Math.min(1, (count.get(`${addDays(from, d)}|${i}`) || 0) / (s.courts * (b.end - b.start)))),
  }));
}

// The longest run of weekday time blocks that stays mostly empty while other hours fill up.
export function quietHours(db, today) {
  const rows = occupancy(db, addDays(today, -28), 28);
  const start = addDays(today, -28);
  const weekdays = Array.from({ length: 28 }, (_, i) => i).filter((i) => new Date(`${addDays(start, i)}T00:00:00Z`).getUTCDay() % 6 !== 0);
  const avg = rows.map((r) => weekdays.reduce((t, i) => t + r.days[i], 0) / weekdays.length);
  const peak = Math.max(0, ...avg);
  let best = null;
  for (let i = 0; i < avg.length; i++) {
    let j = i;
    let sum = 0;
    while (j < avg.length && avg[j] < 0.3 && peak - avg[j] >= 0.2) sum += avg[j++];
    if (j > i && (!best || j - i > best.n)) best = { n: j - i, start_hour: rows[i].start, end_hour: rows[j - 1].end, full: sum / (j - i) };
    if (j > i) i = j;
  }
  return best && { days: [1, 2, 3, 4, 5], start_hour: best.start_hour, end_hour: best.end_hour, full: best.full };
}

// Who comes most, and which regulars stopped coming.
export function people(db, now) {
  const { timezone } = db.settings();
  const today = local(now, timezone).date;
  return {
    top: db.all(`SELECT m.id, m.name, m.look, COUNT(*) visits FROM visits v JOIN members m ON m.id = v.member_id
      WHERE v.local_date > ? GROUP BY m.id ORDER BY visits DESC, MAX(v.at) DESC LIMIT 5`, addDays(today, -30)),
    away: db.all(`SELECT m.id, m.name, m.look, m.phone, COUNT(*) visits, MAX(v.at) last FROM visits v JOIN members m ON m.id = v.member_id
      GROUP BY m.id HAVING visits >= 3 AND MAX(v.local_date) <= ? ORDER BY visits DESC, last DESC LIMIT 10`, addDays(today, -14)),
  };
}

export function stats(db, now) {
  const { timezone } = db.settings();
  const today = local(now, timezone).date;
  const ago = (n) => addDays(today, -n);
  const n = (sql, ...a) => db.get(sql, ...a).n;
  const active = n('SELECT COUNT(DISTINCT member_id) n FROM visits WHERE local_date > ?', ago(30));
  const back = n('SELECT COUNT(*) n FROM (SELECT member_id FROM visits WHERE local_date > ? GROUP BY member_id HAVING COUNT(*) > 1)', ago(30));
  const weekly = db.all('SELECT member_id, local_date FROM visits WHERE local_date > ?', ago(28));
  const seen = new Map();
  for (const v of weekly) {
    const w = Math.floor((Date.parse(today) - Date.parse(v.local_date)) / (7 * 864e5));
    if (!seen.has(v.member_id)) seen.set(v.member_id, new Set());
    seen.get(v.member_id).add(w);
  }
  return {
    members: n('SELECT COUNT(*) n FROM members'),
    visits_7d: n('SELECT COUNT(*) n FROM visits WHERE local_date > ?', ago(7)),
    active_30d: active,
    returned_30d: back,
    weekly_regulars: [...seen.values()].filter((x) => x.size >= 3).length,
    games_saved_30d: n("SELECT COUNT(*) n FROM posts WHERE kind = 'player' AND status = 'filled' AND created_at > ?", now - 30 * 864e5),
    rewards_waiting: n('SELECT COUNT(*) n FROM rewards WHERE redeemed_at IS NULL'),
  };
}
