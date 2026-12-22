-- Accounts. The password never gets here: `verifier` is a keyed hash of what the
-- browser made from it (src/lib/account.ts), and `recovery` of the recovery code.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  verifier TEXT NOT NULL,
  recovery TEXT NOT NULL,
  -- Goes up by one with each change to a record; devices ask for what's after theirs.
  seq INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  -- The AI provider, keys and models, encrypted.
  ai TEXT,
  -- The code word it used, as a keyed hash: a new word closes it to those who had the old one.
  word TEXT
);

CREATE TABLE sessions (
  -- A hash of the token, so a copy of this table opens nothing.
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  app INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Papers, sources, chats, named versions and scanned files, as the app wrote them.
CREATE TABLE records (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  doc_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  gone INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL DEFAULT 0,
  -- Small ones are here; big ones are in R2 under `file`.
  body TEXT,
  file TEXT,
  PRIMARY KEY (user_id, kind, id)
) WITHOUT ROWID;
CREATE UNIQUE INDEX records_seq ON records (user_id, seq);

-- What the shared AI key has spent, in millionths of a dollar. user_id '*' is everyone.
CREATE TABLE spend (
  user_id TEXT NOT NULL,
  month TEXT NOT NULL,
  micros INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, month)
) WITHOUT ROWID;

-- Counts tries at signing in and the like, to slow down guessing. Kept for a day or two.
CREATE TABLE tries (
  what TEXT NOT NULL,
  slot INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (what, slot)
) WITHOUT ROWID;
