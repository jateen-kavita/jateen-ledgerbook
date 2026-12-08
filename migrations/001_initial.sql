CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY, username text UNIQUE NOT NULL, password_hash text NOT NULL, active boolean NOT NULL DEFAULT true,
  default_id uuid, reporting_timezone text NOT NULL DEFAULT 'Asia/Kolkata'
);
CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES users(id), refresh_hash text UNIQUE NOT NULL,
  access_hash text UNIQUE NOT NULL, refresh_until timestamptz NOT NULL, access_until timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_owner_idx ON sessions(owner);
CREATE TABLE IF NOT EXISTS attempts (
  scope text PRIMARY KEY, count integer NOT NULL, resets timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS recovery_codes (
  owner uuid NOT NULL REFERENCES users(id), hash text NOT NULL, issued timestamptz NOT NULL DEFAULT now(),
  used timestamptz, PRIMARY KEY(owner,hash)
);
CREATE TABLE IF NOT EXISTS accounts (
  owner uuid NOT NULL REFERENCES users(id), id uuid NOT NULL, name text NOT NULL, suffix text NOT NULL DEFAULT '',
  opening bigint NOT NULL, opened date NOT NULL, archived boolean NOT NULL DEFAULT false, version int NOT NULL DEFAULT 1,
  PRIMARY KEY(owner,id)
);
CREATE TABLE IF NOT EXISTS categories (
  owner uuid NOT NULL REFERENCES users(id), id uuid NOT NULL, name text NOT NULL, kind text NOT NULL CHECK (kind IN ('debit','credit')),
  color text NOT NULL, archived boolean NOT NULL DEFAULT false, ordering int NOT NULL DEFAULT 0, PRIMARY KEY(owner,id)
);
CREATE TABLE IF NOT EXISTS methods (
  owner uuid NOT NULL REFERENCES users(id), id uuid NOT NULL, name text NOT NULL, kind text NOT NULL CHECK (kind IN ('bank','card','cash')),
  archived boolean NOT NULL DEFAULT false, ordering int NOT NULL DEFAULT 0, PRIMARY KEY(owner,id)
);
CREATE TABLE IF NOT EXISTS entries (
  owner uuid NOT NULL REFERENCES users(id), id uuid NOT NULL, reference text UNIQUE NOT NULL, version int NOT NULL DEFAULT 1,
  kind text NOT NULL CHECK (kind IN ('debit','credit','transfer','refund','settlement')), amount bigint NOT NULL CHECK(amount > 0),
  date date NOT NULL, created timestamptz NOT NULL DEFAULT now(), updated timestamptz NOT NULL DEFAULT now(), deleted timestamptz,
  account_id uuid, destination_id uuid, category_id uuid, method_id uuid, refund_id uuid,
  merchant text NOT NULL DEFAULT '', note text NOT NULL DEFAULT '',
  PRIMARY KEY(owner,id),
  FOREIGN KEY(owner,account_id) REFERENCES accounts(owner,id),
  FOREIGN KEY(owner,destination_id) REFERENCES accounts(owner,id),
  FOREIGN KEY(owner,category_id) REFERENCES categories(owner,id),
  FOREIGN KEY(owner,method_id) REFERENCES methods(owner,id),
  FOREIGN KEY(owner,refund_id) REFERENCES entries(owner,id),
  CHECK(kind <> 'transfer' OR (account_id IS NOT NULL AND destination_id IS NOT NULL AND account_id <> destination_id))
);
CREATE INDEX IF NOT EXISTS entries_ledger_idx ON entries(owner,date DESC,created DESC) WHERE deleted IS NULL;
CREATE INDEX IF NOT EXISTS entries_account_idx ON entries(owner,account_id,date);
CREATE INDEX IF NOT EXISTS entries_dest_idx ON entries(owner,destination_id,date);
CREATE INDEX IF NOT EXISTS entries_category_idx ON entries(owner,category_id,date);
CREATE INDEX IF NOT EXISTS entries_method_idx ON entries(owner,method_id,date);
CREATE TABLE IF NOT EXISTS requests (
  owner uuid NOT NULL REFERENCES users(id), id uuid NOT NULL, payload_hash text NOT NULL,
  result jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(owner,id)
);
