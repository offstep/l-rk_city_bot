-- Persistent daily routines, current NPC locations and episodic memory.
CREATE TABLE IF NOT EXISTS npc_routine_states (
  npc_id TEXT PRIMARY KEY REFERENCES npc_characters(id) ON DELETE CASCADE,
  home_district_slug TEXT NOT NULL DEFAULT 'central',
  work_district_slug TEXT NOT NULL DEFAULT 'central',
  current_district_slug TEXT NOT NULL DEFAULT 'central',
  current_activity TEXT NOT NULL DEFAULT 'home',
  mood TEXT NOT NULL DEFAULT 'tranquille',
  energy SMALLINT NOT NULL DEFAULT 80 CHECK (energy BETWEEN 0 AND 100),
  last_tick_hour TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO npc_routine_states(npc_id,home_district_slug,work_district_slug,current_district_slug,current_activity,mood,energy)
SELECT id,
       COALESCE(NULLIF(district_slug,''),'central'),
       CASE
         WHEN category IN ('business','corporate') THEN 'financial-district'
         WHEN category='authority' THEN 'downtown'
         WHEN category='underworld' THEN 'black-alley'
         WHEN category='media' THEN 'downtown'
         WHEN category='cyber' THEN 'industrial-zone'
         ELSE COALESCE(NULLIF(district_slug,''),'central')
       END,
       COALESCE(NULLIF(district_slug,''),'central'),'home','tranquille',80
FROM npc_characters
ON CONFLICT(npc_id) DO NOTHING;
CREATE INDEX IF NOT EXISTS npc_routine_location_idx ON npc_routine_states(current_district_slug,current_activity);

CREATE TABLE IF NOT EXISTS npc_memory_events (
  id BIGSERIAL PRIMARY KEY,
  npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  player_id BIGINT REFERENCES players(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  memory_text TEXT NOT NULL,
  importance SMALLINT NOT NULL DEFAULT 1 CHECK (importance BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS npc_memory_events_lookup_idx
  ON npc_memory_events(npc_id,player_id,created_at DESC);

CREATE TABLE IF NOT EXISTS npc_routine_encounters (
  tick_hour TIMESTAMPTZ NOT NULL,
  npc_a_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  npc_b_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE CASCADE,
  district_slug TEXT NOT NULL,
  activity TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(tick_hour,npc_a_id,npc_b_id),
  CHECK(npc_a_id<npc_b_id)
);
CREATE INDEX IF NOT EXISTS npc_routine_encounters_time_idx ON npc_routine_encounters(created_at DESC);
