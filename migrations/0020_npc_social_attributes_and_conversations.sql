-- Extend the existing strength/intelligence attributes and persist NPC conversations.
ALTER TABLE players
  ALTER COLUMN strength SET DEFAULT 10,
  ALTER COLUMN intelligence SET DEFAULT 10,
  ADD COLUMN IF NOT EXISTS charisma INTEGER NOT NULL DEFAULT 10 CHECK (charisma BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS discipline INTEGER NOT NULL DEFAULT 10 CHECK (discipline BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS street_smarts INTEGER NOT NULL DEFAULT 10 CHECK (street_smarts BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS endurance INTEGER NOT NULL DEFAULT 10 CHECK (endurance BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS perception INTEGER NOT NULL DEFAULT 10 CHECK (perception BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS negotiation INTEGER NOT NULL DEFAULT 10 CHECK (negotiation BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS leadership INTEGER NOT NULL DEFAULT 10 CHECK (leadership BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS dexterity INTEGER NOT NULL DEFAULT 10 CHECK (dexterity BETWEEN 0 AND 100);
UPDATE players SET strength=10 WHERE strength=0;
UPDATE players SET intelligence=10 WHERE intelligence=0;
CREATE TABLE IF NOT EXISTS npc_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  encounter_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  action TEXT,
  outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS npc_conversations_player_open_idx
  ON npc_conversations(player_id,created_at DESC) WHERE status='open';
