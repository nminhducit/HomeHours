-- Runs again with every update, on the data families already have. So only add to it, always with IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS ran (key TEXT PRIMARY KEY, at INTEGER NOT NULL); -- timed jobs and alerts already done

CREATE TABLE IF NOT EXISTS parent (
  chat INTEGER PRIMARY KEY, name TEXT NOT NULL, added INTEGER NOT NULL,
  child INTEGER -- the child this parent last talked about, when there are several
);

CREATE TABLE IF NOT EXISTS device (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  secret_hash TEXT NOT NULL, remove_key TEXT NOT NULL,
  added INTEGER NOT NULL, seen INTEGER NOT NULL, -- last contact
  online INTEGER NOT NULL DEFAULT 1, -- 0 after a normal goodbye, or once its silence was reported
  offset INTEGER NOT NULL DEFAULT 420, -- minutes ahead of UTC
  version TEXT NOT NULL DEFAULT '',
  net TEXT NOT NULL DEFAULT '{}', -- {country, asn, org, ok, trusted: ["AS123"]}
  checks TEXT NOT NULL DEFAULT '[]' -- weak spots the PC found in itself, as sentences
);

CREATE TABLE IF NOT EXISTS child (
  id INTEGER PRIMARY KEY AUTOINCREMENT, device INTEGER NOT NULL, sid TEXT NOT NULL, name TEXT NOT NULL,
  rules TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1,
  applied INTEGER NOT NULL DEFAULT 0, -- the rev the PC works with
  state TEXT NOT NULL DEFAULT '{}', -- {mode, left, app, title, play, study, at}
  UNIQUE (device, sid)
);

CREATE TABLE IF NOT EXISTS usage (
  child INTEGER NOT NULL, seq INTEGER NOT NULL, -- numbered by the PC, so that sending a row twice is harmless
  day TEXT NOT NULL, start TEXT NOT NULL, stop TEXT NOT NULL, -- local date and HH:MM:SS
  mode TEXT NOT NULL, -- study | play | extra
  app TEXT NOT NULL, title TEXT NOT NULL,
  PRIMARY KEY (child, seq)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS usage_day ON usage (child, day);

CREATE TABLE IF NOT EXISTS event (
  id INTEGER PRIMARY KEY AUTOINCREMENT, device INTEGER NOT NULL, child INTEGER, seq INTEGER NOT NULL,
  day TEXT NOT NULL, time TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL,
  UNIQUE (device, seq)
);
CREATE INDEX IF NOT EXISTS event_day ON event (day);

CREATE TABLE IF NOT EXISTS ask (
  id INTEGER PRIMARY KEY AUTOINCREMENT, child INTEGER NOT NULL, seq INTEGER NOT NULL,
  kind TEXT NOT NULL, -- time | site | app
  what TEXT NOT NULL, -- {minutes, reason} | {site, reason} | {id, name}
  at INTEGER NOT NULL, answer TEXT, answered_by TEXT,
  messages TEXT NOT NULL DEFAULT '[]', -- [[chat, message]], to close the question for every parent
  UNIQUE (child, seq)
);

CREATE TABLE IF NOT EXISTS notice ( -- waiting to be shown on the child's screen
  id INTEGER PRIMARY KEY AUTOINCREMENT, child INTEGER NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS undo (id INTEGER PRIMARY KEY AUTOINCREMENT, child INTEGER NOT NULL, rules TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS code (code TEXT PRIMARY KEY, kind TEXT NOT NULL, chat INTEGER, until INTEGER NOT NULL); -- kind: pair | invite | login
CREATE TABLE IF NOT EXISTS session (hash TEXT PRIMARY KEY, chat INTEGER NOT NULL, until INTEGER NOT NULL);
