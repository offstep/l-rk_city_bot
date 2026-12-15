-- NPC economy and reputation so autonomous interventions can alter the city.
ALTER TABLE npc_characters
 ADD COLUMN IF NOT EXISTS wealth BIGINT NOT NULL DEFAULT 5000 CHECK (wealth >= 0),
 ADD COLUMN IF NOT EXISTS reputation INTEGER NOT NULL DEFAULT 50 CHECK (reputation BETWEEN 0 AND 100),
 ADD COLUMN IF NOT EXISTS last_action_at TIMESTAMPTZ;
