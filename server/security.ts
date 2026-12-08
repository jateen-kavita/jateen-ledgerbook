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
