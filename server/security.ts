import {randomBytes, randomUUID, scrypt, timingSafeEqual, createHash} from 'node:crypto';
import {promisify} from 'node:util';
import type {Query} from './db';
import {colors} from '../shared/ledger';

const derive = promisify(scrypt);
export const digest = (secret:string) => createHash('sha256').update(secret).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
export async function hashPassword(password:string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password,salt,64) as Buffer;
  return salt+':'+hash.toString('hex');
}
export async function verifyPassword(password:string, saved?:string) {
  const [salt, hex] = (saved ?? '0:').split(':');
  const candidate = await derive(password,salt,64) as Buffer;
  return Boolean(hex) && timingSafeEqual(candidate,Buffer.from(hex,'hex'));
}
export async function throttle(db:Query, scope:string, limit:number) {
  const {rows:[row]} = await db.query(`INSERT INTO attempts (scope,count,resets) VALUES ($1,1,now()+interval '15 minutes')
    ON CONFLICT(scope) DO UPDATE SET count=CASE WHEN attempts.resets<=now() THEN 1 ELSE least(attempts.count+1,10000) END,
    resets=CASE WHEN attempts.resets<=now() THEN now()+interval '15 minutes' ELSE attempts.resets END RETURNING count`,[digest(scope)]);
  return row.count > limit;
}
export async function session(tx:Query, owner:string, id = randomUUID() as string) {
  const access = secret(), refresh = secret();
  await tx.query(`INSERT INTO sessions(id,owner,access_hash,refresh_hash,access_until,refresh_until)
    VALUES($1,$2,$3,$4,now()+interval '10 minutes',now()+interval '30 days')
    ON CONFLICT(id) DO UPDATE SET access_hash=excluded.access_hash,refresh_hash=excluded.refresh_hash,
    access_until=excluded.access_until,refresh_until=excluded.refresh_until`,[id,owner,digest(access),digest(refresh)]);
  return {access,refresh,userId:owner};
}

// --- API keys ---------------------------------------------------------------
// An API key is a long-lived credential for one owner, for clients that cannot
// do the app's username/password sign-in — Muse is the first. A key is shown
// once at creation; only its SHA-256 hash is stored, like a session token.
// Keys authenticate the ledger, reports, entries and export reads and the
// entries, accounts and preferences writes only. They cannot change a
// password, request recovery codes, sign out a session, change the Siri
// Shortcut key, or use the AI draft/ask endpoints.
export const apiKeyPrefix = 'lbk_';

/** Generates a key and its hash. The raw key is returned only here, at creation. */
export function generateApiKey() {
  const key = apiKeyPrefix + secret();
  return {key, keyHash: digest(key)};
}

export const validApiKeyName = (value:unknown):value is string =>
  typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 80 && !value.includes('\0');

/** Reads an API key from the Authorization Bearer header. No other header carries one. */
export function extractApiKey(req:Request) {
  return req.headers.get('authorization')?.match(/^Bearer (lbk_[A-Za-z0-9_-]{43})$/)?.[1] ?? null;
}

/** Creates a key for an owner. Returns the raw key once; it is never stored. */
export async function createApiKey(db:Query, owner:string, name:string) {
  if(!validApiKeyName(name)) return null;
  const {key, keyHash} = generateApiKey();
  const {rows:[row]} = await db.query<{id:string;created:string}>(
    'INSERT INTO api_keys(owner,name,key_hash) VALUES($1,$2,$3) RETURNING id,created',
    [owner, name.trim(), keyHash]);
  if(!row) return null;
  return {id: row.id, name: name.trim(), key, created: row.created};
}

/**
 * Authenticates an API-key request and records the use. Returns the key id and
 * its owner, or null for a missing, unknown or revoked key.
 */
export async function authenticateApiKey(db:Query, req:Request) {
  const key = extractApiKey(req);
  if(!key) return null;
  const {rows:[row]} = await db.query<{id:string;owner:string}>(
    `UPDATE api_keys SET last_used=now() WHERE key_hash=$1 AND revoked IS NULL
      RETURNING id,owner`,[digest(key)]);
  return row ? {id: row.id, owner: row.owner} : null;
}

/** Lists an owner's keys, newest first. Never returns a raw key or a hash. */
export async function listApiKeys(db:Query, owner:string) {
  const {rows} = await db.query<{id:string;name:string;created:string;last_used:string|null;revoked:string|null}>(
    'SELECT id,name,created,last_used,revoked FROM api_keys WHERE owner=$1 ORDER BY created DESC',[owner]);
  return rows;
}

/** Revokes one of the owner's keys. Returns false when the key is not theirs. */
export async function revokeApiKey(db:Query, owner:string, keyId:string) {
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(keyId)) return false;
  const {rows} = await db.query<{id:string}>(
    'UPDATE api_keys SET revoked=now() WHERE owner=$1 AND id=$2 AND revoked IS NULL RETURNING id',[owner,keyId]);
  return rows.length > 0;
}
export async function createPrivateUser(tx:Query, username:string, password:string) {
  const id = randomUUID();
  await tx.query('INSERT INTO users(id,username,password_hash) VALUES ($1,$2,$3)',[id,username,await hashPassword(password)]);
  const categories = ['Food','Groceries','Petrol','Bills','Health','Travel','Shopping','Other','Salary','Interest','Other income'];
  for(const [i,name] of categories.entries())
    await tx.query('INSERT INTO categories(owner,id,name,kind,color,ordering) VALUES ($1,$2,$3,$4,$5,$6)',
      [id,randomUUID(),name,i<8?'debit':'credit',colors[i%colors.length],i]);
  const methods = [['UPI','bank'],['OneCard','card'],['HDFC CC','card'],['Cash','cash']];
  for(const [i,[name,kind]] of methods.entries())
    await tx.query('INSERT INTO methods(owner,id,name,kind,ordering) VALUES ($1,$2,$3,$4,$5)',[id,randomUUID(),name,kind,i]);
  return id;
}
