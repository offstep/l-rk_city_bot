-- Free movement, living-city simulation, mayor/prime-minister elections and costly world transfers.
ALTER TABLE districts
 ADD COLUMN IF NOT EXISTS development_level SMALLINT NOT NULL DEFAULT 20 CHECK(development_level BETWEEN 0 AND 100),
 ADD COLUMN IF NOT EXISTS city_growth_rate NUMERIC(6,3) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS last_economic_tick TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS city_economic_events(
 id BIGSERIAL PRIMARY KEY,
 district_id BIGINT NOT NULL REFERENCES districts(id) ON DELETE CASCADE,
 event_type TEXT NOT NULL,
 security_delta SMALLINT NOT NULL DEFAULT 0,
 crime_delta SMALLINT NOT NULL DEFAULT 0,
 economy_delta SMALLINT NOT NULL DEFAULT 0,
 development_delta SMALLINT NOT NULL DEFAULT 0,
 details JSONB NOT NULL DEFAULT '{}'::jsonb,
 occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_city_economic_events_district_time ON city_economic_events(district_id,occurred_at DESC);

ALTER TABLE players DROP CONSTRAINT IF EXISTS players_social_path_check;\nALTER TABLE players ADD CONSTRAINT players_social_path_check CHECK (social_path IN ('corporate','high_society','underworld','citizen'));\nALTER TABLE players ADD COLUMN IF NOT EXISTS world_change_target TEXT;
ALTER TABLE players ADD COLUMN IF NOT EXISTS world_change_ready_at TIMESTAMPTZ;\nALTER TABLE players ADD COLUMN IF NOT EXISTS world_change_sentence_hours INTEGER;\nALTER TABLE players ADD COLUMN IF NOT EXISTS world_change_cartel_leader BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS player_world_transfers(
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 from_world TEXT NOT NULL,
 to_world TEXT NOT NULL,
 sentence_hours INTEGER NOT NULL,
 cartel_leader BOOLEAN NOT NULL DEFAULT FALSE,
 assets_confiscated JSONB NOT NULL DEFAULT '{}'::jsonb,
 transferred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Free movement is allowed. Only the social-world identity remains protected.
CREATE OR REPLACE FUNCTION enforce_player_world_lock()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.home_world_id IS NOT NULL AND NEW.home_world_id IS DISTINCT FROM OLD.home_world_id
    AND current_setting('app.world_transfer',true) IS DISTINCT FROM 'true' THEN
  RAISE EXCEPTION 'World identity can only change through the prison transfer process';
 END IF;
 IF OLD.world_class IS NOT NULL AND NEW.world_class IS DISTINCT FROM OLD.world_class
    AND current_setting('app.world_transfer',true) IS DISTINCT FROM 'true' THEN
  RAISE EXCEPTION 'World identity can only change through the prison transfer process';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_enforce_player_world_lock ON players;
CREATE TRIGGER trg_enforce_player_world_lock
 BEFORE UPDATE OF home_world_id,world_class,district_id ON players
 FOR EACH ROW EXECUTE FUNCTION enforce_player_world_lock();

-- Professions are expanded with additional playable careers.
ALTER TABLE player_professions DROP CONSTRAINT IF EXISTS player_professions_profession_check;
ALTER TABLE player_professions ADD CONSTRAINT player_professions_profession_check CHECK (profession IN
 ('lawyer','doctor','journalist','trader','mechanic','security','nurse','teacher','engineer','developer','chef','driver','real_estate','accountant','police','architect'));

-- Expand civic offices and elections to mayors and prime ministers.
ALTER TABLE city_elections ADD COLUMN IF NOT EXISTS world_class TEXT;
ALTER TABLE city_elections DROP CONSTRAINT IF EXISTS city_elections_office_type_check;
ALTER TABLE city_elections ADD CONSTRAINT city_elections_office_type_check CHECK (office_type IN ('president','legislative','district_chief','mayor','prime_minister'));
ALTER TABLE city_elections DROP CONSTRAINT IF EXISTS city_elections_check;
ALTER TABLE city_elections ADD CONSTRAINT city_elections_scope_check CHECK (
 (office_type IN ('mayor','district_chief') AND district_id IS NOT NULL AND world_class IS NULL)
 OR (office_type='prime_minister' AND district_id IS NULL AND world_class IN ('underworld','high_society','corporate','citizen'))
 OR (office_type IN ('president','legislative') AND district_id IS NULL AND world_class IS NULL)
);
DROP INDEX IF EXISTS idx_city_elections_open_scope;
CREATE UNIQUE INDEX idx_city_elections_open_scope
 ON city_elections(office_type,COALESCE(district_id,0),COALESCE(world_class,''))
 WHERE status IN ('registration','voting');

ALTER TABLE city_government_offices ADD COLUMN IF NOT EXISTS world_class TEXT;
ALTER TABLE city_government_offices DROP CONSTRAINT IF EXISTS city_government_offices_office_type_check;
ALTER TABLE city_government_offices ADD CONSTRAINT city_government_offices_office_type_check CHECK (office_type IN ('president','legislative','district_chief','mayor','prime_minister'));
ALTER TABLE city_government_offices DROP CONSTRAINT IF EXISTS city_government_offices_check;
ALTER TABLE city_government_offices ADD CONSTRAINT city_government_offices_scope_check CHECK (
 (office_type IN ('district_chief','mayor') AND district_id IS NOT NULL AND seat_number IS NULL AND world_class IS NULL)
 OR (office_type='prime_minister' AND district_id IS NULL AND seat_number IS NULL AND world_class IN ('underworld','high_society','corporate','citizen'))
 OR (office_type='legislative' AND district_id IS NULL AND seat_number BETWEEN 1 AND 12 AND world_class IS NULL)
 OR (office_type='president' AND district_id IS NULL AND seat_number IS NULL AND world_class IS NULL)
);
DROP INDEX IF EXISTS idx_city_office_district_active;\nCREATE UNIQUE INDEX IF NOT EXISTS idx_city_office_district_type_active ON city_government_offices(office_type,district_id) WHERE active AND office_type IN ('district_chief','mayor');\nCREATE UNIQUE INDEX IF NOT EXISTS idx_city_office_prime_minister_active
 ON city_government_offices(world_class) WHERE active AND office_type='prime_minister';

ALTER TABLE city_government_actions DROP CONSTRAINT IF EXISTS city_government_actions_action_type_check;
ALTER TABLE city_government_actions ADD CONSTRAINT city_government_actions_action_type_check
 CHECK(action_type IN ('presidential_decree','legislative_bill','district_plan','government_program'));
