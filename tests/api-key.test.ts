import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {handler} from '../server/handler';
import {localDatabase} from '../server/local-db';
import {authenticateApiKey,createApiKey,digest,extractApiKey,generateApiKey,listApiKeys,revokeApiKey,validApiKeyName,createPrivateUser} from '../server/security';
import {today,type Entry,type Ledger} from '../shared/ledger';

test('an API key is shown once and only its hash is stored', async () => {
  const db = await localDatabase();
  try {
    await db.transaction(tx=>createPrivateUser(tx,'key-tester-a@example.test','local-test-only-password'));
    const {rows:[user]} = await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',['key-tester-a@example.test']);
    const created = await createApiKey(db,user.id,' Muse ');
    assert.ok(created);
    assert.equal(created.key.slice(0,4),'lbk_');
    assert.equal(created.key.length,47);
    assert.equal(created.name,'Muse');
    const {rows:[stored]} = await db.query<{key_hash:string}>('SELECT key_hash FROM api_keys WHERE id=$1',[created.id]);
    assert.equal(stored.key_hash,digest(created.key));
    assert.notEqual(stored.key_hash,created.key);
    assert.equal(await createApiKey(db,user.id,''),null);
    assert.equal(await createApiKey(db,user.id,'x'.repeat(81)),null);
  } finally { await db.close(); }
});

test('generated keys are unique, prefixed and 47 characters', () => {
  const keys = new Set(Array.from({length:100},()=>generateApiKey().key));
  assert.equal(keys.size,100);
  for(const key of keys) assert.match(key,/^lbk_[A-Za-z0-9_-]{43}$/);
  assert.equal(validApiKeyName('Muse'),true);
  assert.equal(validApiKeyName(''),false);
  assert.equal(validApiKeyName('a\0b'),false);
});

test('only an Authorization Bearer key is read; other headers and session tokens are not', () => {
  const {key} = generateApiKey();
  assert.equal(extractApiKey(new Request('https://api.example/',{headers:{authorization:'Bearer '+key}})),key);
  assert.equal(extractApiKey(new Request('https://api.example/',{headers:{'x-api-key':key}})),null);
  assert.equal(extractApiKey(new Request('https://api.example/',{headers:{authorization:'Bearer '+key.slice(4)}})),null);
  assert.equal(extractApiKey(new Request('https://api.example/')),null);
});

test('a valid key authenticates its owner and records the use; revoked and unknown keys do not', async () => {
  const db = await localDatabase();
  try {
    await db.transaction(tx=>createPrivateUser(tx,'key-owner-a@example.test','local-test-only-password'));
    await db.transaction(tx=>createPrivateUser(tx,'key-owner-b@example.test','local-test-only-password'));
    const {rows:[userA]} = await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',['key-owner-a@example.test']);
    const {rows:[userB]} = await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',['key-owner-b@example.test']);
    const ownerA = userA.id, ownerB = userB.id;
    const createdA = await createApiKey(db,ownerA,'Muse');
    const createdB = await createApiKey(db,ownerB,'Muse');
    assert.ok(createdA && createdB);
    const authed = await authenticateApiKey(db,new Request('https://api.example/',{headers:{authorization:'Bearer '+createdA.key}}));
    assert.deepEqual(authed,{id:createdA.id,owner:ownerA});
    const {rows:[used]} = await db.query<{last_used:string|null}>('SELECT last_used FROM api_keys WHERE id=$1',[createdA.id]);
    assert.ok(used.last_used);
    assert.equal((await authenticateApiKey(db,new Request('https://api.example/',{headers:{authorization:'Bearer '+createdB.key}})))?.owner,ownerB);
    assert.equal(await authenticateApiKey(db,new Request('https://api.example/',{headers:{authorization:'Bearer '+generateApiKey().key}})),null);
    assert.equal(await revokeApiKey(db,ownerA,createdA.id),true);
    assert.equal(await authenticateApiKey(db,new Request('https://api.example/',{headers:{authorization:'Bearer '+createdA.key}})),null);
  } finally { await db.close(); }
});

test('listing shows only the owner’s keys without hashes, and revoking another owner’s key fails', async () => {
  const db = await localDatabase();
  try {
    await db.transaction(tx=>createPrivateUser(tx,'key-list-a@example.test','local-test-only-password'));
    await db.transaction(tx=>createPrivateUser(tx,'key-list-b@example.test','local-test-only-password'));
    const {rows:[userA]} = await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',['key-list-a@example.test']);
    const {rows:[userB]} = await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',['key-list-b@example.test']);
    const ownerA = userA.id, ownerB = userB.id;
    const createdA = await createApiKey(db,ownerA,'Muse');
    const createdB = await createApiKey(db,ownerB,'Other');
    assert.ok(createdA && createdB);
    const listed = await listApiKeys(db,ownerA);
    assert.equal(listed.length,1);
    assert.equal(listed[0].name,'Muse');
    assert.equal('key_hash' in listed[0],false);
    assert.equal(await revokeApiKey(db,ownerA,createdB.id),false);
    assert.equal(await revokeApiKey(db,ownerA,'not-a-uuid'),false);
  } finally { await db.close(); }
});

test('migration 005 creates the api_keys table with a unique hash, and health reports it', async () => {
  const sql = await readFile(new URL('../migrations/005_api_keys.sql',import.meta.url),'utf8');
  assert.match(sql,/CREATE TABLE IF NOT EXISTS api_keys \(/);
  assert.match(sql,/key_hash text NOT NULL UNIQUE/);
  assert.match(sql,/revoked timestamptz/);
  const db = await localDatabase();
  try {
    const send = handler(db);
    const health = await send(new Request('http://localhost/v1/health'));
    assert.equal(health.status,200);
    const body = await health.json() as {status:string;demo:boolean;migration:string|null};
    assert.equal(body.status,'ok');
    assert.equal(body.migration,'005_api_keys');
  } finally { await db.close(); }
});

test('an API key reads and writes the ledger, and cannot use session-only routes', async () => {
  const db = await localDatabase();
  try {
    const send = handler(db);
    async function request(path:string,method='GET',data?:object,token?:string) {
      const response = await send(new Request('http://localhost/v1/'+path,{method,body:data?JSON.stringify(data):undefined,headers:token?{Authorization:'Bearer '+token}:{}}));
      const result = response.headers.get('Content-Type')?.includes('json') ? await response.json() : await response.text();
      return {status:response.status,body:result as Record<string,any>};
    }
    const credentials = {username:'api-key-tester@example.test',password:'local-test-only-password'};
    await db.transaction(tx=>createPrivateUser(tx,credentials.username,credentials.password));
    const {rows:[user]} = await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',[credentials.username]);
    const created = await createApiKey(db,user.id,'Muse');
    assert.ok(created);
    const key = created.key;
    const login = await request('auth/sign-in','POST',credentials);
    assert.equal(login.status,200);
    const sessionToken = login.body.access as string;

    // Reads work with the key.
    const ledger = await request('ledger','GET',undefined,key);
    assert.equal(ledger.status,200);
    const initial = ledger.body as Ledger;
    assert.equal(initial.entries.length,0);
    assert.equal((await request('reports','GET',undefined,key)).status,200);
    assert.equal((await request('entries','GET',undefined,key)).status,200);
    assert.equal((await request('export','GET',undefined,key)).status,200);

    // Writes work with the key: an account, then an entry, then a note edit.
    const date = today();
    const account = await request('accounts','POST',{name:'HDFC Savings',opening:100000,opened:date},key);
    assert.equal(account.status,200);
    const category = initial.categories.find(c=>c.name==='Food')!.id;
    const method = initial.methods.find(m=>m.name==='UPI')!.id;
    const entry = await request('entries','POST',{requestId:randomUUID(),kind:'debit',amount:45000,date,accountId:account.body.id,destinationId:null,categoryId:category,methodId:method,merchant:'Swiggy',note:'',refundId:null},key);
    assert.equal(entry.status,200);
    const saved = entry.body as Entry;
    assert.equal(saved.merchant,'Swiggy');
    const noted = await request('entry-notes/'+saved.id,'PATCH',{version:saved.version,note:'Lunch'},key);
    assert.equal(noted.status,200);
    assert.equal((noted.body as Entry).version,2);
    const deleted = await request('entries/'+saved.id,'DELETE',{version:2},key);
    assert.equal(deleted.status,200);
    assert.equal(((await request('ledger','GET',undefined,key)).body as Ledger).entries.length,0);

    // Session-only routes reject the key, while the session still works.
    assert.equal((await request('siri/key','GET',undefined,key)).status,401);
    assert.equal((await request('auth/sign-out','POST',{},key)).status,401);
    assert.equal((await request('auth/password','POST',{current:credentials.password,password:'a-different-private-password'},key)).status,401);
    assert.equal((await request('auth/codes','POST',{current:credentials.password},key)).status,401);
    assert.equal((await request('ai/ask','POST',{text:'how much did I spend?'},key)).status,401);
    assert.equal((await request('ledger','GET',undefined,sessionToken)).status,200);
    assert.equal((await request('siri/key','GET',undefined,sessionToken)).status,200);

    // Unknown and revoked keys are rejected, and the key is scoped to its owner.
    assert.equal((await request('ledger','GET',undefined,generateApiKey().key)).status,401);
    assert.equal(await revokeApiKey(db,user.id,created.id),true);
    assert.equal((await request('ledger','GET',undefined,key)).status,401);
    assert.equal((await request('ledger','GET',undefined,sessionToken)).status,200);
  } finally { await db.close(); }
});

test('failed API-key attempts are throttled', async () => {
  const db = await localDatabase();
  try {
    const send = handler(db);
    const bad = generateApiKey().key;
    let status = 0;
    for(let i=0;i<41;i++) {
      const response = await send(new Request('http://localhost/v1/ledger',{headers:{Authorization:'Bearer '+bad}}));
      status = response.status;
    }
    assert.equal(status,429);
  } finally { await db.close(); }
});
