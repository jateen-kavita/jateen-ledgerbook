import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {handler} from '../server/handler';
import {localDatabase} from '../server/local-db';
import {bankReference,noteReference,paymentTime} from '../server/records';
import {createApiKey,createPrivateUser} from '../server/security';
import {today,type Entry,type Ledger} from '../shared/ledger';

test('UPI numbers are read from notes only when labelled and unambiguous',()=>{
  assert.equal(noteReference('RuPay CC UPI ref 672217835731, VPA ****5548@unitype'),'672217835731');
  assert.equal(noteReference('UPI Ref No: 672217835731'),'672217835731');
  assert.equal(noteReference('UPI transaction reference number is unknown'),undefined);
  assert.equal(noteReference('RRN 672217835731'),'672217835731');
  assert.equal(noteReference('Order 672217835731'),undefined);
  assert.equal(noteReference('UPI ref 6722178357312'),undefined);
  assert.equal(noteReference('UPI ref 672217835731 and UPI ref 672217835732'),undefined);
  assert.equal(bankReference(' 6722 1783 5731 '),'672217835731');
  assert.equal(bankReference('hdfcn52026122212'),'HDFCN52026122212');
  assert.equal(bankReference(''),undefined);
  for(const bad of ['abc','ABCDEFGH','672217835731!',{},'1'.repeat(23)])assert.throws(()=>bankReference(bad));
});

test('payment times are read as India time on the entry date and never in the future',()=>{
  const now=new Date('2026-12-22T09:48:00Z'); // 3:18 PM in India
  assert.equal(paymentTime('13:05','2026-12-22',now),'2026-12-22T07:35:00.000Z');
  assert.equal(paymentTime('1:05 PM','2026-12-22',now),'2026-12-22T07:35:00.000Z');
  assert.equal(paymentTime('12:00 am','2026-12-22',now),'2026-12-21T18:30:00.000Z');
  assert.equal(paymentTime('12:30 pm','2026-12-22',now),'2026-12-22T07:00:00.000Z');
  assert.equal(paymentTime('23:59:30','2026-12-21',now),'2026-12-21T18:29:30.000Z');
  assert.equal(paymentTime(undefined,'2026-12-22',now),undefined);
  for(const bad of ['24:00','13:60','13:05 PM','0:10 am','1pm','2026-12-22T13:05',1305,'15:30'])assert.throws(()=>paymentTime(bad,'2026-12-22',now),String(bad));
});

test('an entry added by Muse shows the bank’s transaction number',async()=>{
  const db=await localDatabase();
  try {
    const send=handler(db);
    await db.transaction(tx=>createPrivateUser(tx,'ref-tester@example.test','local-test-only-password'));
    const {rows:[user]}=await db.query<{id:string}>('SELECT id FROM users WHERE username=$1',['ref-tester@example.test']);
    const key=(await createApiKey(db,user.id,'Muse'))!.key;
    async function call<T>(path:string,method='GET',data?:object,status=200) {
      const response=await send(new Request('http://localhost/v1/'+path,{method,body:data?JSON.stringify(data):undefined,headers:{Authorization:'Bearer '+key}}));
      const result=await response.json();
      assert.equal(response.status,status,JSON.stringify(result));
      return result as T;
    }
    const ledger=await call<Ledger>('ledger');
    const base={kind:'debit',amount:1000,date:today(),accountId:null,destinationId:null,refundId:null,merchant:'Office-Chai',note:'',
      categoryId:ledger.categories.find(x=>x.name==='Food')!.id,methodId:ledger.methods.find(x=>x.name==='Cash')!.id};
    const add=(extra:object,status=200)=>call<Entry>('entries','POST',{...base,requestId:randomUUID(),...extra},status);

    // The number Muse already writes in the note is enough; typed entries still get a generated code.
    const noted=await add({note:'RuPay CC UPI ref 672217835731, VPA ****5548@unitype'});
    assert.equal(noted.reference,'672217835731');
    // The iPhone app only reads the time from a full ISO timestamp.
    assert.match(noted.created,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.ok(Math.abs(Date.now()-Date.parse(noted.created))<60_000);
    assert.match((await add({})).reference,/^RL-[0-9A-F]{12}$/);
    // Mentioning a used number in another note never blocks the save.
    assert.match((await add({note:'UPI ref 672217835731'})).reference,/^RL-/);

    // A payment time puts yesterday's payment on its own day, and edits keep it unless a new one is sent.
    const yesterday=today(new Date(Date.now()-86_400_000));
    const timed=await add({date:yesterday,time:'21:15'});
    assert.equal(timed.created,new Date(yesterday+'T21:15:00+05:30').toISOString());
    assert.equal((await call<Entry>('entries/'+timed.id,'PATCH',{...base,date:yesterday,version:1})).created,timed.created);
    assert.equal((await call<Entry>('entries/'+timed.id,'PATCH',{...base,date:yesterday,version:2,time:'9:40 PM'})).created,new Date(yesterday+'T21:40:00+05:30').toISOString());
    await add({date:yesterday,time:'late'},400);

    // The dedicated field wins, survives a retry, and refuses the same payment twice.
    const requestId=randomUUID();
    const sent=await add({requestId,reference:'672217835799',note:'UPI ref 111111111111'});
    assert.equal(sent.reference,'672217835799');
    assert.equal((await add({requestId,reference:'672217835799',note:'UPI ref 111111111111'})).id,sent.id);
    await add({reference:'672217835799'},409);
    await add({reference:'no!'},400);

    // Editing keeps it (sent back or left out), and an older entry can be given its real number.
    const kept=await call<Entry>('entries/'+sent.id,'PATCH',{...base,amount:1200,version:1});
    assert.equal(kept.reference,'672217835799');
    const old=await add({});
    const same=await call<Entry>('entries/'+old.id,'PATCH',{...base,version:1,reference:old.reference});
    assert.equal(same.reference,old.reference);
    assert.equal((await call<Entry>('entries/'+old.id,'PATCH',{...base,version:2,reference:'672217835700'})).reference,'672217835700');
    await call('entries/'+old.id,'PATCH',{...base,version:3,reference:'672217835799'},409);

    // After a delete, the same payment can be logged again.
    await call('entries/'+sent.id,'DELETE',{version:2});
    assert.equal((await add({reference:'672217835799'})).reference,'672217835799');
  } finally {await db.close();}
});
