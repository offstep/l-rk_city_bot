CREATE TABLE IF NOT EXISTS players (
  id BIGSERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL UNIQUE,
  username TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT,
  display_name TEXT NOT NULL,
  cash BIGINT NOT NULL DEFAULT 1000 CHECK (cash >= 0),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  experience BIGINT NOT NULL DEFAULT 0 CHECK (experience >= 0),
  reputation INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS districts (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  security_level INTEGER NOT NULL DEFAULT 50 CHECK (security_level BETWEEN 0 AND 100),
  crime_level INTEGER NOT NULL DEFAULT 10 CHECK (crime_level BETWEEN 0 AND 100),
  economic_activity INTEGER NOT NULL DEFAULT 10 CHECK (economic_activity BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS world_state (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  day_number BIGINT NOT NULL DEFAULT 1,
  world_status TEXT NOT NULL DEFAULT 'calm',
  last_simulated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO world_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS world_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  district_id BIGINT REFERENCES districts(id) ON DELETE SET NULL,
  severity SMALLINT NOT NULL DEFAULT 1 CHECK (severity BETWEEN 1 AND 5),
  source_type TEXT NOT NULL DEFAULT 'system',
  status TEXT NOT NULL DEFAULT 'active',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_world_events_created_at ON world_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_world_events_status ON world_events (status, created_at DESC);

CREATE TABLE IF NOT EXISTS player_actions (
  id BIGSERIAL PRIMARY KEY,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_actions_player_created ON player_actions (player_id, created_at DESC);

INSERT INTO districts (slug, name, description, security_level, crime_level, economic_activity) VALUES
  ('central', 'Central', 'Centre administratif et financier de la ville.', 80, 15, 90),
  ('harbor', 'Harbor', 'Zone portuaire, logistique et commerce.', 55, 35, 75),
  ('oldtown', 'Old Town', 'Quartier historique aux réseaux d’influence anciens.', 45, 40, 35),
  ('industrial', 'Industrial', 'Usines, entrepôts et activités de production.', 60, 30, 65),
  ('underground', 'Underground', 'Secteur clandestin difficile à surveiller.', 20, 85, 25)
ON CONFLICT (slug) DO NOTHING;
