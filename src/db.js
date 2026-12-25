import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
  name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL, look TEXT NOT NULL,
  pos INTEGER NOT NULL DEFAULT 0, card_no INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, role TEXT NOT NULL,
  member_id INTEGER REFERENCES members(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS staff (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, pin TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL, who TEXT NOT NULL, what TEXT NOT NULL,
  member_id INTEGER REFERENCES members(id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS activity_at ON activity(at);
CREATE TABLE IF NOT EXISTS resets (
  token_hash TEXT PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  at INTEGER NOT NULL, local_date TEXT NOT NULL, stamps INTEGER NOT NULL,
  pos_before INTEGER NOT NULL, card_before INTEGER NOT NULL, by_role TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS visits_member ON visits(member_id, at);
CREATE INDEX IF NOT EXISTS visits_date ON visits(local_date);
CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  label TEXT NOT NULL, earned_at INTEGER NOT NULL, redeemed_at INTEGER);
CREATE INDEX IF NOT EXISTS rewards_member ON rewards(member_id);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY, court INTEGER NOT NULL, date TEXT NOT NULL, hour INTEGER NOT NULL,
  member_id INTEGER REFERENCES members(id) ON DELETE CASCADE, guest_name TEXT,
  status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_slot ON bookings(court, date, hour) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS bookings_member ON bookings(member_id, date);
CREATE TABLE IF NOT EXISTS promos (
  id INTEGER PRIMARY KEY, days TEXT NOT NULL, start_hour INTEGER NOT NULL, end_hour INTEGER NOT NULL,
  multiplier INTEGER NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  ended INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL,
  member_id INTEGER REFERENCES members(id) ON DELETE CASCADE,
  booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
  promo_id INTEGER REFERENCES promos(id) ON DELETE CASCADE,
  body TEXT NOT NULL, date TEXT, hour INTEGER, needed INTEGER,
  status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS joins (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  at INTEGER NOT NULL, PRIMARY KEY (post_id, member_id));
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  sub TEXT NOT NULL);
`;

export const DEFAULTS = {
  business_name: 'Mahogany Row',
  card_size: 10,
  rewards: [{ at: 5, label: 'Free paddle rental' }, { at: 10, label: 'Free 1 hour court' }],
  timezone: 'Asia/Manila',
  open_hour: 6,
  close_hour: 21,
  courts: 4,
  players: 4,
  cooldown_hours: 4,
  regular_after: 1,
  max_upcoming: 8,
  booking_on: true,
  book_ahead: 28,
  cancel_hours: 0,
  notice: '',
  shared_pin: true,
  staff_can: { cancel: true, close: true, edit: true, reset: true },
  lock_minutes: 0,
  public_url: '',
  messenger_url: '',
};

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');
  raw.exec(SCHEMA);
  // Columns added after the first version. `block` is shared by every hour closed together.
  const later = {
    bookings: { block: 'INTEGER', arrived_at: 'INTEGER' },
    sessions: { staff_id: 'INTEGER REFERENCES staff(id) ON DELETE CASCADE', device: 'TEXT', agent: 'TEXT', created_at: 'INTEGER', seen_at: 'INTEGER' },
  };
  for (const [table, columns] of Object.entries(later)) {
    const has = new Set(raw.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [c, type] of Object.entries(columns)) if (!has.has(c)) raw.exec(`ALTER TABLE ${table} ADD COLUMN ${c} ${type}`);
  }
  const cache = new Map();
  const stmt = (sql) => {
    if (!cache.has(sql)) cache.set(sql, raw.prepare(sql));
    return cache.get(sql);
  };
  const db = {
    get: (sql, ...a) => stmt(sql).get(...a),
    all: (sql, ...a) => stmt(sql).all(...a),
    run: (sql, ...a) => stmt(sql).run(...a),
    close: () => raw.close(),
    // Everything here is synchronous, so a transaction can never interleave with another request.
    tx(fn) {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const out = fn();
        raw.exec('COMMIT');
        return out;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    getKey(key) {
      const r = stmt('SELECT value FROM settings WHERE key = ?').get(key);
      return r ? JSON.parse(r.value) : undefined;
    },
    setKey(key, value) {
      stmt('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, JSON.stringify(value));
    },
    settings: () => ({ ...DEFAULTS, ...(db.getKey('business') || {}) }),
  };
  return db;
}
