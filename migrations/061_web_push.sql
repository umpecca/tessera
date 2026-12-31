CREATE TABLE IF NOT EXISTS web_push_keys (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  private_key TEXT NOT NULL,
  public_key TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS web_push_devices (
  sign_in_id TEXT PRIMARY KEY REFERENCES auth_sign_ins(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  commands INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS web_push_owner ON web_push_devices(owner_id);
