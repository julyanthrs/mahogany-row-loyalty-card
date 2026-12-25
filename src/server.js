import { randomBytes } from 'node:crypto';
import { openDb, postgres } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;
const db = await (async () => openDb(postgres()))().catch((e) => {
  console.error(`Couldn’t start: ${e.message}`);
  if (e.code === '42P01') console.error('The tables aren’t there yet. Run the migrations first (see README).');
  process.exit(1);
});
const setupCode = db.getKey('auth') ? null : randomBytes(4).toString('hex').toUpperCase();

const app = createApp({
  db, setupCode, trustProxy: process.env.TRUST_PROXY === '1',
  contact: process.env.PUSH_CONTACT || 'mailto:owner@example.com',
});
const server = app.listen(port, (e) => {
  if (e) { console.error(`Couldn’t start: ${e.message}`); process.exit(1); }
  console.log(`Running at http://localhost:${port}`);
  if (setupCode) console.log(`\nFirst time here? Open http://localhost:${port}/setup\nSetup code: ${setupCode}\n`);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => db.close().finally(() => process.exit()));
    server.closeAllConnections(); // open cards hold a connection that never ends by itself
  });
}
