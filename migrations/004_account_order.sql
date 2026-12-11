-- Display order for bank accounts, like categories and payment methods already have.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ordering int NOT NULL DEFAULT 0;
UPDATE accounts AS account SET ordering = ranked.position
FROM (SELECT owner, id, row_number() OVER (PARTITION BY owner ORDER BY name, id)::int AS position FROM accounts) AS ranked
WHERE account.owner = ranked.owner AND account.id = ranked.id;
