import { migrate, neonDatabase } from './db';
import { createPrivateUser } from './security';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL_UNPOOLED to the intended database before running provisioning.');
const migrateOnly = process.argv.includes('--migrate-only');
const username = process.env.LEDGERBOOK_USERNAME?.trim().toLowerCase();
const password = process.env.LEDGERBOOK_PASSWORD;
const validUsername=username&&!username.startsWith('preview-')&&(/^[a-z0-9_.-]{2,40}$/.test(username)||
  (username.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)));
if (!migrateOnly && (!validUsername || !password || password.length < 12 || password.length > 128)) {
  throw new Error('Set a username or email address and a 12–128 character password.');
}
const db = neonDatabase(url);
try {
  await migrate(db);
  if (!migrateOnly) {
    await db.transaction(async tx => {
      await tx.query('SELECT pg_advisory_xact_lock(80202602)');
      const existing = await tx.query("SELECT id FROM users WHERE username NOT LIKE 'preview-%' OR username=$1 LIMIT 1",[username]);
      if (existing.rows.length) throw new Error('This database already contains a private account.');
      await createPrivateUser(tx, username!, password!);
    });
  }
  console.log(migrateOnly ? 'Migrations applied.' : 'Private account provisioned.');
} finally {
  await db.close();
}
