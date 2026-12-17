-- LÜRK CITY: NPC contacts and auditable fees for fictional criminal banks.
ALTER TABLE city_criminal_banks
 ADD COLUMN IF NOT EXISTS contact_npc_id TEXT REFERENCES npc_characters(id) ON DELETE SET NULL;

UPDATE city_criminal_banks SET contact_npc_id='moth' WHERE name='Le Comptoir Gris' AND contact_npc_id IS NULL;
UPDATE city_criminal_banks SET contact_npc_id='vincenzo' WHERE name='La Chambre Noire' AND contact_npc_id IS NULL;
UPDATE city_criminal_banks SET contact_npc_id='casscrown' WHERE name='Le Consortium' AND contact_npc_id IS NULL;

CREATE TABLE IF NOT EXISTS city_criminal_bank_transactions (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 bank_id SMALLINT NOT NULL REFERENCES city_criminal_banks(id) ON DELETE RESTRICT,
 operation TEXT NOT NULL CHECK (operation IN ('deposit','withdraw')),
 gross_amount BIGINT NOT NULL CHECK (gross_amount > 0),
 fee_amount BIGINT NOT NULL DEFAULT 0 CHECK (fee_amount >= 0 AND fee_amount <= gross_amount),
 net_amount BIGINT NOT NULL CHECK (net_amount > 0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK (gross_amount = net_amount + fee_amount OR operation = 'withdraw')
);
CREATE INDEX IF NOT EXISTS city_criminal_bank_transactions_player_time_idx
 ON city_criminal_bank_transactions(player_id,created_at DESC);
CREATE INDEX IF NOT EXISTS city_criminal_bank_transactions_bank_time_idx
 ON city_criminal_bank_transactions(bank_id,created_at DESC);
