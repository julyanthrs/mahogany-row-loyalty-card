// npm run restore -- mahogany-backup-2027-01-04.json
import { readFileSync } from 'node:fs';
import { openDb, postgres } from '../src/db.js';
import { restore } from '../src/backup.js';

const file = process.argv[2];
if (!file) throw new Error('Say which backup file: npm run restore -- <file.json>');
const db = await openDb(postgres());
try {
  await restore(db, JSON.parse(readFileSync(file, 'utf8')));
  console.log('Restored.');
} catch (e) {
  console.error('Nothing was restored:', e.message); // e.detail can hold customer data, so it stays unprinted
  process.exitCode = 1;
} finally {
  await db.close();
}
