import { migrate, neonDatabase } from './db';
import { createPrivateUser } from './security';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL_UNPOOLED to the intended database before running provisioning.');
const migrateOnly = process.argv.includes('--migrate-only');
const username = process.env.LEDGERBOOK_USERNAME?.trim().toLowerCase();
const password = process.env.LEDGERBOOK_PASSWORD;
if (!migrateOnly && (!username || !/^[a-z0-9_.-]{2,40}$/.test(username) || !password || password.length < 12 || password.length > 128)) {
  throw new Error('Set a username of 2–40 letters, digits, periods, dashes or underscores and a 12–128 character password.');
}
const db = neonDatabase(url);
try {
  await migrate(db);
  if (!migrateOnly) {
    await db.transaction(async tx => {
      const existing = await tx.query('SELECT id FROM users LIMIT 1');
      if (existing.rows.length) throw new Error('This database already contains a user.');
      await createPrivateUser(tx, username!, password!);
    });
  }
  console.log(migrateOnly ? 'Migrations applied.' : 'Private account provisioned.');
} finally {
  await db.close();
}
