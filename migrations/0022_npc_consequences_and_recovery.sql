-- Persistent consequences for dangerous NPC encounters. Death is recoverable, but costly.
ALTER TABLE players
 ADD COLUMN IF NOT EXISTS death_count INTEGER NOT NULL DEFAULT 0 CHECK (death_count >= 0),
 ADD COLUMN IF NOT EXISTS last_death_at TIMESTAMPTZ,
 ADD COLUMN IF NOT EXISTS recovery_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS npc_incidents (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
 incident_type TEXT NOT NULL CHECK (incident_type IN ('robbed','tortured','killed')),
 cash_lost BIGINT NOT NULL DEFAULT 0 CHECK (cash_lost >= 0),
 bank_lost BIGINT NOT NULL DEFAULT 0 CHECK (bank_lost >= 0),
 details TEXT NOT NULL,
 recovery_until TIMESTAMPTZ NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS npc_incidents_player_created_idx ON npc_incidents(player_id,created_at DESC);
