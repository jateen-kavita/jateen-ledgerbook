import {readFile} from 'node:fs/promises';
import {URL} from 'node:url';
import {Pool} from '@neondatabase/serverless';

export interface Query {
  query<T extends object = Record<string,any>>(sql:string, params?:any[]):Promise<{rows:T[];rowCount?:number|null}>;
}
export interface Database extends Query {
  transaction<T>(work:(query:Query)=>Promise<T>):Promise<T>;
}
export function neonDatabase(url:string):Database & {close:()=>Promise<void>} {
  const connection = new URL(url);
  connection.searchParams.set('sslmode','verify-full');
  const pool = new Pool({connectionString:connection.href,max:4,connectionTimeoutMillis:8000,idleTimeoutMillis:5000});
  pool.on('error',()=>{});
  return {
    close:()=>pool.end(),
    query: (sql, params) => pool.query(sql,params),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work({query:(sql,params)=>client.query(sql,params)});
        await client.query('COMMIT');
        return result;
      } catch(error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    },
  };
}
const migrations = ['001_initial','002_card_tracking','003_card_activity','004_account_order','005_api_keys'];
export async function migrate(db:Database) {
  await db.transaction(async tx=>{
    await tx.query('SELECT pg_advisory_xact_lock(80202601)');
    await tx.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied timestamptz DEFAULT now())');
    for(const name of migrations) {
      if((await tx.query('SELECT name FROM migrations WHERE name=$1',[name])).rows.length) continue;
      await tx.query(await readFile(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
      await tx.query('INSERT INTO migrations(name) VALUES($1)',[name]);
    }
  });
}
