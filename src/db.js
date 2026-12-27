import { readFileSync } from 'node:fs';
import pg from 'pg';
import { generateVAPIDKeys } from 'web-push';

// The tables live in supabase/migrations. This file only talks to them.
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

// The hosted database. pg reads PGHOST, PGPORT, PGUSER, PGDATABASE and PGPASSWORD by itself.
export function postgres() {
  for (const name of ['PGHOST', 'PGPASSWORD']) {
    if (!process.env[name]) throw new Error(`${name} is missing. Put it in the .env file (see .env.example), then start again. PGPASSWORD is your Supabase database password.`);
  }
  pg.types.setTypeParser(20, Number); // bigint: ids, counts and millisecond times all fit in a JS number
  const ca = readFileSync(new URL('../supabase/prod-ca-2021.crt', import.meta.url), 'utf8'); // Supabase's public certificate
  // Connections are kept open: a new one costs several round trips to Supabase before the first query.
  const pool = new pg.Pool({ ssl: { ca }, max: 10, connectionTimeoutMillis: 10000, idleTimeoutMillis: 0, keepAlive: true, query_timeout: 20000 });
  pool.on('error', (e) => console.error('Database connection lost:', e.message));
  pool.on('connect', (c) => c.on('error', () => {})); // the query that needed it fails instead of the whole app
  return {
    query: (sql, params) => pool.query(sql, params),
    async transaction(fn) {
      const client = await pool.connect();
      let broken;
      try {
        await client.query('BEGIN');
        const out = await fn((sql, params) => client.query(sql, params));
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch((x) => { broken = x; });
        throw e;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

// Postgres refuses the NUL character in text.
const clean = (v) => (typeof v === 'string' ? v.replaceAll('\0', '') : v);

export async function openDb(driver) {
  const wrap = (query) => {
    const send = (sql, args) => {
      let i = 0;
      return query(sql.replace(/\?/g, () => `$${++i}`), args.map(clean));
    };
    return {
      get: async (sql, ...a) => (await send(sql, a)).rows[0],
      all: async (sql, ...a) => (await send(sql, a)).rows,
      run: async (sql, ...a) => ({ changes: (await send(sql, a)).rowCount }),
      // Held until the transaction ends. For rules that no single row or index can guard.
      lock: (name) => send('SELECT pg_advisory_xact_lock(hashtext(?))', [name]),
    };
  };
  const base = wrap(driver.query);
  // shortcut: settings are cached, so run one copy of the server; read them each time if that ever changes.
  const cache = new Map();
  const upsert = async (key, value, merged) => {
    const row = await base.get(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = ${merged} RETURNING value`, key, JSON.stringify(value));
    cache.set(key, row.value);
  };
  const db = {
    ...base,
    // Use only the handle passed to fn inside it: that is what keeps every query on the same connection.
    tx: (fn) => driver.transaction((query) => fn(wrap(query))),
    close: () => driver.close(),
    async reload() {
      const rows = await base.all('SELECT key, value FROM settings');
      cache.clear();
      for (const r of rows) cache.set(r.key, r.value);
    },
    getKey: (key) => (cache.has(key) ? JSON.parse(cache.get(key)) : undefined),
    setKey: (key, value) => upsert(key, value, 'excluded.value'),
    // Changes only the given fields, inside the database, so two changes at once can't undo each other.
    mergeKey: (key, fields) => upsert(key, fields, '(settings.value::jsonb || excluded.value::jsonb)::text'),
    settings: () => ({ ...DEFAULTS, ...(db.getKey('business') || {}) }),
  };
  await db.reload();
  if (!db.getKey('vapid')) { // the key pair that signs notifications, made once
    await base.run("INSERT INTO settings (key, value) VALUES ('vapid', ?) ON CONFLICT DO NOTHING", JSON.stringify(generateVAPIDKeys()));
    await db.reload();
  }
  return db;
}
