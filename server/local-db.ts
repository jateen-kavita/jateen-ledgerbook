import { PGlite } from '@electric-sql/pglite';
import { migrate, type Database, type Query } from './db';

export async function localDatabase(directory?: string): Promise<Database & { close: () => Promise<void> }> {
  const engine = await PGlite.create(directory);
  function adapt(connection: Pick<PGlite, 'query' | 'exec'>): Query {
    return {
      async query<T extends object>(sql: string, params?: unknown[]) {
        if (params === undefined && sql.includes(';')) {
          await connection.exec(sql);
          return { rows: [] as T[] };
        }
        return connection.query<T>(sql, params);
      },
    };
  }
  const database = {
    ...adapt(engine),
    transaction: <T>(work: (query: Query) => Promise<T>) =>
      engine.transaction(tx => work(adapt(tx))),
    close: () => engine.close(),
  };
  await migrate(database);
  return database;
}
