import { migrate, neonDatabase } from './db';
import { createPrivateUser, createApiKey, listApiKeys, revokeApiKey, validApiKeyName } from './security';

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL_UNPOOLED to the intended database before running provisioning.');
const migrateOnly = process.argv.includes('--migrate-only');
const apiKeyMode = process.argv.includes('--api-key');
const listApiKeysMode = process.argv.includes('--list-api-keys');
const revokeApiKeyArg = process.argv.find((arg) => arg.startsWith('--revoke-api-key='));
const keyMode = apiKeyMode || listApiKeysMode || Boolean(revokeApiKeyArg);
const username = process.env.LEDGERBOOK_USERNAME?.trim().toLowerCase();
const password = process.env.LEDGERBOOK_PASSWORD;
const validUsername=username&&!username.startsWith('preview-')&&(/^[a-z0-9_.-]{2,40}$/.test(username)||
  (username.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)));
if (!migrateOnly && !keyMode && (!validUsername || !password || password.length < 12 || password.length > 128)) {
  throw new Error('Set a username or email address and a 12–128 character password.');
}
if (keyMode && !validUsername) {
  throw new Error('Set LEDGERBOOK_USERNAME to the username or email address of the API key owner.');
}
const db = neonDatabase(url);
try {
  await migrate(db);
  if (keyMode) {
    // API-key management for an existing account. The raw key is printed once
    // on creation and never stored; list and revoke never show it or its hash.
    const {rows:[user]} = await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',[username]);
    if (!user) throw new Error('The account does not exist.');
    if (apiKeyMode) {
      const name = (process.env.LEDGERBOOK_API_KEY_NAME ?? 'Muse').trim();
      if (!validApiKeyName(name)) throw new Error('Supply a valid LEDGERBOOK_API_KEY_NAME (1–80 characters).');
      const created = await createApiKey(db, user.id, name);
      if (!created) throw new Error('Could not create the API key.');
      console.log('API key created for', username, 'as', JSON.stringify(created.name), 'id', created.id);
      console.log('Store this key now — it is shown only once:');
      console.log(created.key);
    } else if (listApiKeysMode) {
      for (const key of await listApiKeys(db, user.id)) {
        console.log(key.id, JSON.stringify(key.name), 'created', key.created,
          'last used', key.last_used ?? 'never', key.revoked ? 'revoked ' + key.revoked : 'active');
      }
    } else {
      const keyId = revokeApiKeyArg!.slice('--revoke-api-key='.length);
      if (!await revokeApiKey(db, user.id, keyId)) throw new Error('No active API key with that id for this account.');
      console.log('API key revoked:', keyId);
    }
  } else if (!migrateOnly) {
    await db.transaction(async tx => {
      await tx.query('SELECT pg_advisory_xact_lock(80202602)');
      const existing = await tx.query("SELECT id FROM users WHERE username NOT LIKE 'preview-%' OR username=$1 LIMIT 1",[username]);
      if (existing.rows.length) throw new Error('This database already contains a private account.');
      await createPrivateUser(tx, username!, password!);
    });
    console.log('Private account provisioned.');
  } else {
    console.log('Migrations applied.');
  }
} finally {
  await db.close();
}
