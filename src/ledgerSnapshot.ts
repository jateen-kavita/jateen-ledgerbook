import {
  AESSealedData, AESEncryptionKey, CryptoDigestAlgorithm, aesDecryptAsync,
  aesEncryptAsync, digestStringAsync,
} from 'expo-crypto';
import {File, Paths} from 'expo-file-system';
import {Platform} from 'react-native';
import type {Ledger} from '../shared/ledger';
import {origin, readSecure, writeSecure} from './client';

async function snapshotLocation(userId:string) {
  const scope = await digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify([origin, userId]));
  const keyName = `ledgerbook.snapshot.v1.${scope}`;
  return {keyName, file:new File(Paths.cache, keyName)};
}

// Keep reads and writes ordered, including when sign-out deletes a pending snapshot.
let pending:Promise<unknown> = Promise.resolve();
function queued<T>(operation:()=>Promise<T>):Promise<T> {
  const next = pending.then(operation);
  pending = next.catch(()=>{});
  return next;
}

export async function readLedgerSnapshot(userId:string):Promise<Ledger|null> {
  if (Platform.OS === 'web') return null;
  return queued(async()=>{
    const {keyName, file} = await snapshotLocation(userId);
    if (!file.exists) return null;
    const [encoded, bytes] = await Promise.all([readSecure(keyName), file.bytes()]);
    if (!encoded) return null;
    const key = await AESEncryptionKey.import(encoded, 'base64');
    const data = await aesDecryptAsync(AESSealedData.fromCombined(bytes), key);
    return JSON.parse(new TextDecoder().decode(data)) as Ledger;
  });
}

export async function writeLedgerSnapshot(userId:string, ledger:Ledger) {
  if (Platform.OS === 'web') return;
  return queued(async()=>{
    const {keyName, file} = await snapshotLocation(userId);
    const encoded = await readSecure(keyName);
    const key = encoded ? await AESEncryptionKey.import(encoded, 'base64') : await AESEncryptionKey.generate();
    if (!encoded) await writeSecure(keyName, await key.encoded('base64'));
    const sealed = await aesEncryptAsync(new TextEncoder().encode(JSON.stringify(ledger)), key);
    await file.write(await sealed.combined());
  });
}

export async function clearLedgerSnapshot(userId:string) {
  if (Platform.OS === 'web') return;
  return queued(async()=>{
    const {keyName, file} = await snapshotLocation(userId);
    try {
      await writeSecure(keyName, null);
    } finally {
      if (file.exists) file.delete();
    }
  });
}
