-- Four permanent social worlds, local districts within each world, and player professions.
ALTER TABLE districts ADD COLUMN IF NOT EXISTS world_class TEXT;
UPDATE districts SET world_class = CASE
 WHEN slug IN ('underground','belgrade','douala','bamenda','molenbeek') THEN 'underworld'
 WHEN slug IN ('monaco','chelsea','marrakech','cocody','paname') THEN 'high_society'
 WHEN slug IN ('the-district','central','lyon','madrid','harbor','industrial') THEN 'corporate'
 WHEN slug IN ('babi','oldtown') THEN 'citizen'
 ELSE 'citizen' END;
ALTER TABLE districts ALTER COLUMN world_class SET NOT NULL;
ALTER TABLE districts ADD CONSTRAINT districts_world_class_check CHECK (world_class IN ('underworld','high_society','corporate','citizen'));
ALTER TABLE players ADD COLUMN IF NOT EXISTS world_class TEXT;
UPDATE players p SET world_class=d.world_class FROM districts d WHERE p.home_world_id=d.id AND p.world_class IS NULL;
ALTER TABLE players ADD CONSTRAINT players_world_class_check CHECK (world_class IS NULL OR world_class IN ('underworld','high_society','corporate','citizen'));
CREATE OR REPLACE FUNCTION enforce_player_world_lock()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE home_class TEXT; target_class TEXT;
BEGIN
 IF OLD.home_world_id IS NOT NULL AND NEW.home_world_id IS DISTINCT FROM OLD.home_world_id THEN RAISE EXCEPTION 'A citizen cannot change their selected world'; END IF;
 IF NEW.home_world_id IS NOT NULL THEN
  SELECT world_class INTO home_class FROM districts WHERE id=NEW.home_world_id;
  IF NEW.world_class IS DISTINCT FROM home_class THEN RAISE EXCEPTION 'A citizen cannot change their social world'; END IF;
  SELECT world_class INTO target_class FROM districts WHERE id=NEW.district_id;
  IF target_class IS DISTINCT FROM home_class THEN RAISE EXCEPTION 'A citizen cannot leave their selected social world'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_enforce_player_world_lock ON players;
CREATE TRIGGER trg_enforce_player_world_lock BEFORE UPDATE OF home_world_id,district_id,world_class ON players FOR EACH ROW EXECUTE FUNCTION enforce_player_world_lock();
CREATE TABLE IF NOT EXISTS player_professions (
 player_id BIGINT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 profession TEXT NOT NULL CHECK (profession IN ('lawyer','doctor','journalist','trader','mechanic','security')),
 professional_level INTEGER NOT NULL DEFAULT 1 CHECK (professional_level BETWEEN 1 AND 20),
 professional_xp BIGINT NOT NULL DEFAULT 0 CHECK (professional_xp >= 0),
 last_task_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE court_cases ADD COLUMN IF NOT EXISTS defense_lawyer_player_id BIGINT REFERENCES players(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS court_cases_defense_lawyer_idx ON court_cases(defense_lawyer_player_id,status) WHERE defense_lawyer_player_id IS NOT NULL;
