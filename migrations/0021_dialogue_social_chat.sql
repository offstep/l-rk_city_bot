-- Persistent conversations with NPCs and private player-to-player messages.
CREATE TABLE IF NOT EXISTS npc_dialogue_state (
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  affinity INTEGER NOT NULL DEFAULT 0 CHECK (affinity BETWEEN -100 AND 100),
  last_topic TEXT,
  last_player_message TEXT,
  last_npc_reply TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (player_id,npc_id)
);
CREATE TABLE IF NOT EXISTS npc_dialogue_messages (
  id BIGSERIAL PRIMARY KEY,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  speaker TEXT NOT NULL CHECK (speaker IN ('player','npc')),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  intent TEXT NOT NULL,
  topic TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS npc_dialogue_history_idx
  ON npc_dialogue_messages(player_id,npc_id,created_at DESC);
CREATE TABLE IF NOT EXISTS player_messages (
  id BIGSERIAL PRIMARY KEY,
  sender_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  receiver_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  CHECK (sender_id <> receiver_id)
);
CREATE INDEX IF NOT EXISTS player_messages_inbox_idx
  ON player_messages(receiver_id,created_at DESC);
CREATE INDEX IF NOT EXISTS player_messages_rate_idx
  ON player_messages(sender_id,created_at DESC);
