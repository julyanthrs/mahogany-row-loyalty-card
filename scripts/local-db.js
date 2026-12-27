// An in-process Postgres for the tests and the demo. It never opens a network connection.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { openDb } from '../src/db.js';

const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url);
// Supabase has these roles and gives them every new table, so the revokes in the migrations get a real test.
const AS_SUPABASE = `CREATE ROLE anon; CREATE ROLE authenticated;
  GRANT USAGE ON SCHEMA public TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;`;

let template;
async function migrated() {
  const pg = new PGlite({ parsers: { 20: Number } });
  await pg.exec(AS_SUPABASE);
  for (const f of readdirSync(MIGRATIONS).sort()) await pg.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'));
  return pg;
}

const query = (on) => async (sql, params) => {
  const r = await on.query(sql, params);
  return { rows: r.rows, rowCount: r.affectedRows || r.rows.length };
};

export async function localDb() {
  template ??= migrated();
  const pg = await (await template).clone();
  const db = await openDb({
    query: query(pg),
    transaction: (fn) => pg.transaction((t) => fn(query(t))),
    close: () => pg.close(),
  });
  db.pglite = pg;
  return db;
}
