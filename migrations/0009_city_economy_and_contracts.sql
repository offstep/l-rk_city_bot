-- Player-to-player, NPC and company payments plus replayable solo contracts.
CREATE TABLE IF NOT EXISTS city_transactions (
 id BIGSERIAL PRIMARY KEY,
 sender_player_id BIGINT REFERENCES players(id) ON DELETE SET NULL,
 recipient_player_id BIGINT REFERENCES players(id) ON DELETE SET NULL,
 recipient_npc_id TEXT REFERENCES npc_characters(id) ON DELETE SET NULL,
 recipient_business_id BIGINT REFERENCES city_businesses(id) ON DELETE SET NULL,
 amount BIGINT NOT NULL CHECK(amount>0),
 transaction_type TEXT NOT NULL CHECK(transaction_type IN ('player_transfer','npc_payment','business_payment','contract_reward')),
 memo TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK (num_nonnulls(recipient_player_id,recipient_npc_id,recipient_business_id)=1)
);
CREATE INDEX IF NOT EXISTS idx_city_transactions_sender ON city_transactions(sender_player_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_city_transactions_player_recipient ON city_transactions(recipient_player_id,created_at DESC);
ALTER TABLE city_businesses ADD COLUMN IF NOT EXISTS treasury BIGINT NOT NULL DEFAULT 0 CHECK(treasury>=0);
CREATE UNIQUE INDEX IF NOT EXISTS idx_players_username_ci ON players(LOWER(username)) WHERE username IS NOT NULL;
CREATE TABLE IF NOT EXISTS player_contracts (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 contract_code TEXT NOT NULL,
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 action_type TEXT NOT NULL,
 target_count INTEGER NOT NULL CHECK(target_count>0),
 reward BIGINT NOT NULL CHECK(reward>0),
 assigned_on DATE NOT NULL DEFAULT CURRENT_DATE,
 claimed_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(player_id,contract_code,assigned_on)
);
CREATE INDEX IF NOT EXISTS idx_player_contracts_player_day ON player_contracts(player_id,assigned_on);
