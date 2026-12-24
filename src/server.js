import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { openDb } from './db.js';
import { createApp } from './app.js';

// Kept outside the project folder by default: OneDrive syncing a live database can damage it.
const dir = process.env.DATA_DIR || path.join(os.homedir(), '.mahogany-loyalty-card');
const port = Number(process.env.PORT) || 3000;
const db = openDb(path.join(dir, 'loyalty.db'));
const setupCode = db.getKey('auth') ? null : randomBytes(4).toString('hex').toUpperCase();

const app = createApp({
  db, setupCode, trustProxy: process.env.TRUST_PROXY === '1',
  contact: process.env.PUSH_CONTACT || 'mailto:owner@example.com',
});
app.listen(port, () => {
  console.log(`Running at http://localhost:${port}`);
  console.log(`Data is saved in ${dir}`);
  if (setupCode) console.log(`\nFirst time here? Open http://localhost:${port}/setup\nSetup code: ${setupCode}\n`);
});
