-- API keys for clients that cannot do the app's username/password sign-in
-- (Muse is the first). A key is shown once at creation; only its SHA-256
-- hash is stored, like a session token. Keys authenticate the ledger,
-- reports, entries and export reads and the entries, accounts and
-- preferences writes only. They cannot change a password, request recovery
-- codes, sign out a session, change the Siri Shortcut key, or use the AI
-- draft/ask endpoints.
CREATE TABLE IF NOT EXISTS api_keys (
  owner uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  key_hash text NOT NULL UNIQUE,
  created timestamptz NOT NULL DEFAULT now(),
  last_used timestamptz,
  revoked timestamptz
);
CREATE INDEX IF NOT EXISTS api_keys_owner_idx ON api_keys(owner, created DESC);
