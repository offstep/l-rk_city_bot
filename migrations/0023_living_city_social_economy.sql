-- LÜRK CITY: living social classes, player hiring, public shares and autonomous NPC finance.
ALTER TABLE players
  ADD COLUMN IF NOT EXISTS social_class TEXT NOT NULL DEFAULT 'citizen'
    CHECK (social_class IN ('citizen','executive','underworld'));

UPDATE players
SET social_class = CASE
  WHEN social_path = 'underworld' THEN 'underworld'
  WHEN social_path = 'high_society' THEN 'executive'
  ELSE 'citizen'
END
WHERE social_class = 'citizen';

ALTER TABLE city_businesses
  ADD COLUMN IF NOT EXISTS total_shares BIGINT NOT NULL DEFAULT 100000 CHECK (total_shares > 0),
  ADD COLUMN IF NOT EXISTS share_price BIGINT NOT NULL DEFAULT 100 CHECK (share_price > 0);

CREATE TABLE IF NOT EXISTS player_hire_offers (
  id BIGSERIAL PRIMARY KEY,
  business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
  employer_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  employee_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  role_title TEXT NOT NULL,
  salary BIGINT NOT NULL CHECK (salary > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '3 days',
  CHECK (employer_player_id <> employee_player_id)
);
CREATE INDEX IF NOT EXISTS player_hire_offers_employee_idx
  ON player_hire_offers(employee_player_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS player_crime_team_invites (
  id BIGSERIAL PRIMARY KEY,
  operation_id BIGINT NOT NULL REFERENCES player_crime_operations(id) ON DELETE CASCADE,
  inviter_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  invitee_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (inviter_player_id <> invitee_player_id),
  UNIQUE(operation_id,invitee_player_id)
);
CREATE TABLE IF NOT EXISTS player_crime_team_members (
  operation_id BIGINT NOT NULL REFERENCES player_crime_operations(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'associate',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(operation_id,player_id)
);

CREATE TABLE IF NOT EXISTS player_stock_holdings (
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
  shares BIGINT NOT NULL CHECK (shares > 0),
  average_cost BIGINT NOT NULL CHECK (average_cost > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(player_id,business_id)
);
CREATE TABLE IF NOT EXISTS npc_stock_holdings (
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
  shares BIGINT NOT NULL CHECK (shares > 0),
  average_cost BIGINT NOT NULL CHECK (average_cost > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(npc_id,business_id)
);
CREATE TABLE IF NOT EXISTS npc_bank_accounts (
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  institution_id BIGINT NOT NULL REFERENCES city_institutions(id) ON DELETE CASCADE,
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(npc_id,institution_id)
);
CREATE TABLE IF NOT EXISTS npc_economic_activity (
  id BIGSERIAL PRIMARY KEY,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('bank_deposit','bank_withdrawal','share_purchase','share_sale','hire','investment')),
  institution_id BIGINT REFERENCES city_institutions(id) ON DELETE SET NULL,
  business_id BIGINT REFERENCES city_businesses(id) ON DELETE SET NULL,
  amount BIGINT NOT NULL DEFAULT 0 CHECK (amount >= 0),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS npc_economic_activity_created_idx
  ON npc_economic_activity(created_at DESC);
