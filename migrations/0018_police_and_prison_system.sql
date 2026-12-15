-- Police, wanted notices and timed detention for LÜRK CITY.
ALTER TABLE players
 ADD COLUMN IF NOT EXISTS jailed_until TIMESTAMPTZ,
 ADD COLUMN IF NOT EXISTS jail_reason TEXT,
 ADD COLUMN IF NOT EXISTS jail_count INTEGER NOT NULL DEFAULT 0 CHECK (jail_count>=0),
 ADD COLUMN IF NOT EXISTS last_police_check_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS police_cases (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 case_type TEXT NOT NULL CHECK (case_type IN ('investigation','arrest','release','fine','surrender')),
 wanted_level SMALLINT NOT NULL DEFAULT 0 CHECK (wanted_level BETWEEN 0 AND 5),
 summary TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS police_cases_player_created_idx ON police_cases(player_id,created_at DESC);
CREATE INDEX IF NOT EXISTS players_jailed_until_idx ON players(jailed_until) WHERE jailed_until IS NOT NULL;
