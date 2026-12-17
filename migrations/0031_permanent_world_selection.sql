-- Every citizen must select one starting world. The choice is permanent.
ALTER TABLE players
  ADD COLUMN IF NOT EXISTS home_world_id BIGINT REFERENCES districts(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_players_home_world ON players(home_world_id);

CREATE OR REPLACE FUNCTION enforce_player_world_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.home_world_id IS NOT NULL
     AND NEW.home_world_id IS DISTINCT FROM OLD.home_world_id THEN
    RAISE EXCEPTION 'A citizen cannot change their selected world';
  END IF;

  IF NEW.home_world_id IS NOT NULL
     AND NEW.district_id IS DISTINCT FROM NEW.home_world_id THEN
    RAISE EXCEPTION 'A citizen cannot leave their selected world';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_player_world_lock ON players;
CREATE TRIGGER trg_enforce_player_world_lock
BEFORE UPDATE OF home_world_id, district_id ON players
FOR EACH ROW
EXECUTE FUNCTION enforce_player_world_lock();
