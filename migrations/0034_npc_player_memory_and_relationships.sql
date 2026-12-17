-- Persistent player-specific NPC relationships and long-term episodic memory.
CREATE TABLE IF NOT EXISTS npc_player_relationships (
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
 trust SMALLINT NOT NULL DEFAULT 0 CHECK (trust BETWEEN -100 AND 100),
 respect SMALLINT NOT NULL DEFAULT 0 CHECK (respect BETWEEN -100 AND 100),
 affinity SMALLINT NOT NULL DEFAULT 0 CHECK (affinity BETWEEN -100 AND 100),
 fear SMALLINT NOT NULL DEFAULT 0 CHECK (fear BETWEEN 0 AND 100),
 familiarity SMALLINT NOT NULL DEFAULT 0 CHECK (familiarity BETWEEN 0 AND 100),
 interaction_count INTEGER NOT NULL DEFAULT 0 CHECK (interaction_count >= 0),
 last_interaction_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(player_id,npc_id)
);
CREATE INDEX IF NOT EXISTS npc_player_relationships_npc_recent_idx
 ON npc_player_relationships(npc_id,last_interaction_at DESC);

CREATE TABLE IF NOT EXISTS npc_player_memories (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
 memory_type TEXT NOT NULL CHECK (memory_type IN ('question','confidence','offer','challenge','cooperation','business','commitment')),
 summary TEXT NOT NULL,
 importance SMALLINT NOT NULL DEFAULT 1 CHECK (importance BETWEEN 1 AND 5),
 metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 last_recalled_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS npc_player_memories_recall_idx
 ON npc_player_memories(player_id,npc_id,importance DESC,created_at DESC);
