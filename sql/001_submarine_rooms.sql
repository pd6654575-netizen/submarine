CREATE TABLE IF NOT EXISTS submarine_rooms (
  code TEXT PRIMARY KEY,
  visibility TEXT NOT NULL DEFAULT 'public',
  status TEXT NOT NULL DEFAULT 'lobby',
  version INTEGER NOT NULL DEFAULT 1,
  state JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submarine_rooms_public_lobby
  ON submarine_rooms (visibility, status, updated_at DESC);
