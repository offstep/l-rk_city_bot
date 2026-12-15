-- LÜRK CITY: fictional robbery, cybercrime and planned heist gameplay.
CREATE TABLE IF NOT EXISTS player_crime_operations (
  id BIGSERIAL PRIMARY KEY,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  crime_type TEXT NOT NULL CHECK (crime_type IN ('robbery','cyber','heist')),
  target_label TEXT NOT NULL,
  current_stage SMALLINT NOT NULL DEFAULT 1 CHECK (current_stage BETWEEN 1 AND 3),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','success','failed','abandoned')),
  risk_score SMALLINT NOT NULL DEFAULT 1 CHECK (risk_score BETWEEN 1 AND 5),
  payout BIGINT NOT NULL DEFAULT 0,
  last_choice TEXT,
  outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS player_crime_operations_player_created_idx
  ON player_crime_operations(player_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS player_crime_operations_one_active_idx
  ON player_crime_operations(player_id) WHERE status = 'active';
