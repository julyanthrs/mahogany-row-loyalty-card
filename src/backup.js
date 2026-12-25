// A backup is one JSON file holding every row of every app table.
const TABLES = ['settings', 'members', 'staff', 'sessions', 'activity', 'resets', 'visits', 'rewards', 'bookings', 'promos', 'posts', 'joins', 'push_subs']; // parents before children
const NUMBERED = ['members', 'staff', 'sessions', 'activity', 'visits', 'rewards', 'bookings', 'promos', 'posts'];

export const backup = (db, now) => db.tx(async (t) => {
  await t.run('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'); // one moment in time, even while the app is busy
  const tables = {};
  for (const name of TABLES) tables[name] = await t.all(`SELECT * FROM ${name}`);
  return { app: 'mahogany-loyalty-card', taken_at: new Date(now).toISOString(), tables };
});

// Only into an empty database, so it can never overwrite anything.
export async function restore(db, data) {
  if (data?.app !== 'mahogany-loyalty-card' || !data.tables) throw new Error('That file isn’t a backup from this app.');
  await db.tx(async (t) => {
    const used = await t.get(`SELECT EXISTS (SELECT 1 FROM members) OR EXISTS (SELECT 1 FROM staff) OR EXISTS (SELECT 1 FROM bookings)
      OR EXISTS (SELECT 1 FROM posts) OR EXISTS (SELECT 1 FROM settings WHERE key = 'auth') AS yes`);
    if (used.yes) throw new Error('This database already has data. Restore only into a new, empty one.');
    await t.run('DELETE FROM settings');
    for (const name of TABLES) await t.run(`INSERT INTO ${name} SELECT * FROM jsonb_populate_recordset(NULL::${name}, ?::jsonb)`, JSON.stringify(data.tables[name] || []));
    for (const name of NUMBERED) await t.get(`SELECT setval(pg_get_serial_sequence('${name}', 'id'), COALESCE(MAX(id), 0) + 1, false) FROM ${name}`);
  });
  await db.reload();
}
