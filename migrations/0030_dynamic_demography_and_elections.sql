-- Dynamic demographic simulation and elected government for LÜRK CITY.
ALTER TABLE city_population_pools
  ADD COLUMN IF NOT EXISTS births_total BIGINT NOT NULL DEFAULT 0 CHECK (births_total >= 0),
  ADD COLUMN IF NOT EXISTS deaths_total BIGINT NOT NULL DEFAULT 0 CHECK (deaths_total >= 0),
  ADD COLUMN IF NOT EXISTS net_migration BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_demographic_tick TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS city_demographic_events (
  id BIGSERIAL PRIMARY KEY,
  district_id BIGINT NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('births','deaths','migration_in','migration_out')),
  amount BIGINT NOT NULL CHECK (amount > 0),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS idx_city_demographic_events_time ON city_demographic_events(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_city_demographic_events_district ON city_demographic_events(district_id,occurred_at DESC);

CREATE TABLE IF NOT EXISTS city_elections (
  id BIGSERIAL PRIMARY KEY,
  office_type TEXT NOT NULL CHECK (office_type IN ('president','legislative','district_chief')),
  district_id BIGINT REFERENCES districts(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'registration' CHECK (status IN ('registration','voting','completed','cancelled')),
  registration_ends_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '24 hours',
  voting_ends_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '48 hours',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CHECK ((office_type='district_chief' AND district_id IS NOT NULL) OR (office_type<>'district_chief' AND district_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_city_elections_open_scope
  ON city_elections(office_type,COALESCE(district_id,0))
  WHERE status IN ('registration','voting');

CREATE TABLE IF NOT EXISTS city_election_candidates (
  id BIGSERIAL PRIMARY KEY,
  election_id BIGINT NOT NULL REFERENCES city_elections(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  platform TEXT NOT NULL DEFAULT 'Programme à présenter',
  votes BIGINT NOT NULL DEFAULT 0 CHECK (votes >= 0),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(election_id,player_id)
);
CREATE INDEX IF NOT EXISTS idx_city_election_candidates_votes ON city_election_candidates(election_id,votes DESC);

CREATE TABLE IF NOT EXISTS city_election_votes (
  election_id BIGINT NOT NULL REFERENCES city_elections(id) ON DELETE CASCADE,
  voter_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  candidate_id BIGINT NOT NULL REFERENCES city_election_candidates(id) ON DELETE CASCADE,
  voted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(election_id,voter_player_id)
);

CREATE TABLE IF NOT EXISTS city_government_offices (
  id BIGSERIAL PRIMARY KEY,
  office_type TEXT NOT NULL CHECK (office_type IN ('president','legislative','district_chief')),
  district_id BIGINT REFERENCES districts(id) ON DELETE CASCADE,
  seat_number SMALLINT,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  election_id BIGINT REFERENCES city_elections(id) ON DELETE SET NULL,
  term_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  term_ends_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '90 days',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  CHECK ((office_type='district_chief' AND district_id IS NOT NULL AND seat_number IS NULL)
      OR (office_type='legislative' AND district_id IS NULL AND seat_number BETWEEN 1 AND 12)
      OR (office_type='president' AND district_id IS NULL AND seat_number IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_city_office_president_active ON city_government_offices(office_type) WHERE active AND office_type='president';
CREATE UNIQUE INDEX IF NOT EXISTS idx_city_office_legislative_seat_active ON city_government_offices(seat_number) WHERE active AND office_type='legislative';
CREATE UNIQUE INDEX IF NOT EXISTS idx_city_office_district_active ON city_government_offices(district_id) WHERE active AND office_type='district_chief';
CREATE INDEX IF NOT EXISTS idx_city_offices_player_active ON city_government_offices(player_id) WHERE active;

CREATE TABLE IF NOT EXISTS city_government_actions (
  id BIGSERIAL PRIMARY KEY,
  office_id BIGINT NOT NULL REFERENCES city_government_offices(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('presidential_decree','legislative_bill','district_plan')),
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
