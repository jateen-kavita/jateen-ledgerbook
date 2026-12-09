WITH activity AS (
  SELECT owner, method_id, SUM(CASE
    WHEN kind = 'debit' THEN amount
    WHEN kind IN ('refund', 'settlement') THEN -amount
    ELSE 0
  END) AS total
  FROM entries
  WHERE deleted IS NULL AND method_id IS NOT NULL
  GROUP BY owner, method_id
)
UPDATE methods AS method
SET card = jsonb_set(method.card, '{activityAtSave}', to_jsonb(COALESCE((
  SELECT activity.total FROM activity
  WHERE activity.owner = method.owner AND activity.method_id = method.id
), 0)))
WHERE method.kind = 'card' AND method.card IS NOT NULL AND NOT (method.card ? 'activityAtSave');
