// Runs the app with made-up customers and five weeks of bookings, in its own throwaway database.
// These log-ins exist only in this demo:
export const DEMO = { owner: 'demo-owner-pass', pin: '246810', customer: 'demo-player', bea: '731904', carlo: '605182', mika: '0917 000 0001', paolo: '0917 000 0002' };

import { DYES, CLOTHES, HATS, format, firstLook } from '../public/js/looks.js';
import os from 'node:os';
import path from 'node:path';
import { rmSync } from 'node:fs';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { hashSecret, cardCode } from '../src/auth.js';
import { addVisit } from '../src/loyalty.js';
import { local, addDays, dow } from '../src/time.js';

const file = path.join(os.homedir(), '.mahogany-loyalty-card', 'demo', 'demo.db');
rmSync(file, { force: true });
const db = openDb(file);
db.setKey('auth', { owner: await hashSecret(DEMO.owner), staff: await hashSecret(DEMO.pin) });

for (const [name, pin] of [['Bea', DEMO.bea], ['Carlo', DEMO.carlo]]) db.run('INSERT INTO staff (name, pin, created_at) VALUES (?,?,?)', name, await hashSecret(pin), Date.now());

let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const FIRST = ['Ana', 'Ben', 'Carla', 'Dino', 'Ella', 'Franco', 'Gia', 'Hector', 'Isay', 'Jolo', 'Karen', 'Luis', 'Marga', 'Nico', 'Olive', 'Pia', 'Quino', 'Rhea', 'Santi', 'Tess'];
const LAST = ['Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Torres', 'Flores', 'Ramos'];
const now = Date.now();
const s = db.settings();
const today = local(now, s.timezone).date;
const customerHash = await hashSecret(DEMO.customer); // every made-up customer has the same password
const add = (name, phone, look = firstLook(name)) => Number(db.run('INSERT INTO members (code, password, name, phone, look, created_at) VALUES (?,?,?,?,?,?)', cardCode(), customerHash, name, phone, look, now - 40 * 864e5).lastInsertRowid);
const mika = add('Mika Santos', '639170000001');
const paolo = add('Paolo Lim', '639170000002', 'clay.stripes.cream.cap.dark.none.lime');
const dyes = Object.keys(DYES);
const outfit = () => format({ body: pick(dyes.slice(0, 8)), clothes: pick(Object.keys(CLOTHES)), clothesDye: pick(dyes), hat: pick(Object.keys(HATS)), hatDye: pick(dyes), glasses: pick(['none', 'none', 'round', 'shades']), paddle: pick(dyes) });
const people = Array.from({ length: 58 }, (_, i) => add(`${FIRST[i % 20]} ${LAST[(i * 3 + Math.floor(i / 20)) % 8]}`, `63918${String(1000000 + i * 7919)}`, i % 2 ? outfit() : undefined));

db.tx(() => {
  for (let d = -35; d <= 6; d++) {
    const date = addDays(today, d);
    const weekend = dow(date) > 5;
    for (let h = s.open_hour; h < s.close_hour; h++) for (let c = 1; c <= s.courts; c++) {
      const base = weekend ? .88 : h < 12 ? .05 : h < 15 ? .45 : h < 18 ? .78 : .95;
      if (rnd() < base * (d > 0 ? .8 : 1)) db.run('INSERT OR IGNORE INTO bookings (court, date, hour, member_id, created_at) VALUES (?,?,?,?,?)', c, date, h, pick(people), now - 36 * 864e5);
    }
  }
});
for (let d = 34; d >= 1; d--) for (const [i, id] of people.entries()) {
  if (rnd() < (i % 3 === 0 ? .2 : i % 3 === 1 ? .08 : .025)) addVisit(db, id, { now: now - d * 864e5, role: 'staff' });
}
for (const d of [25, 18, 11, 4]) addVisit(db, mika, { now: now - d * 864e5, role: 'staff' }); // one visit away from a reward
for (const d of [20, 13, 6]) addVisit(db, paolo, { now: now - d * 864e5, role: 'staff' });
db.run('DELETE FROM bookings WHERE date = ? AND hour = 18 AND court = 2', addDays(today, 1));
db.run('INSERT INTO bookings (court, date, hour, member_id, created_at) VALUES (2, ?, 18, ?, ?)', addDays(today, 1), mika, now);

const port = Number(process.env.PORT) || 4310;
createApp({ db, cookiePrefix: 'demo_' }).listen(port, '127.0.0.1', () => {
  console.log(`Demo running at http://localhost:${port}`);
  console.log(`Customers: log in at http://localhost:${port} as Mika (${DEMO.mika}) or Paolo (${DEMO.paolo})`);
  console.log(`Counter/owner:    http://localhost:${port}/staff   (log-ins are at the top of scripts/demo.js)`);
});
