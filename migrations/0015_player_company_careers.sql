-- Player-owned company careers, NPC recruiters and earned promotions.
ALTER TABLE business_employees
 ADD COLUMN IF NOT EXISTS career_rank TEXT NOT NULL DEFAULT 'trainee'
 CHECK (career_rank IN ('trainee','junior','employee','supervisor','manager','director')),
 ADD COLUMN IF NOT EXISTS completed_shifts INTEGER NOT NULL DEFAULT 0 CHECK (completed_shifts>=0);
CREATE TABLE IF NOT EXISTS business_openings (
 id BIGSERIAL PRIMARY KEY,
 business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 role_title TEXT NOT NULL,
 salary BIGINT NOT NULL CHECK (salary>0),
 slots INTEGER NOT NULL CHECK (slots BETWEEN 1 AND 100),
 filled_slots INTEGER NOT NULL DEFAULT 0 CHECK (filled_slots>=0 AND filled_slots<=slots),
 min_level INTEGER NOT NULL DEFAULT 1 CHECK (min_level>=1),
 min_reputation INTEGER NOT NULL DEFAULT 0 CHECK (min_reputation>=0),
 min_shifts INTEGER NOT NULL DEFAULT 0 CHECK (min_shifts>=0),
 status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','filled','closed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS business_job_offers (
 id BIGSERIAL PRIMARY KEY,
 opening_id BIGINT NOT NULL REFERENCES business_openings(id) ON DELETE CASCADE,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 recruiter_npc_id TEXT NOT NULL REFERENCES npc_characters(id) ON DELETE RESTRICT,
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','expired')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '7 days',
 UNIQUE(opening_id,player_id)
);
CREATE INDEX IF NOT EXISTS idx_business_openings_status ON business_openings(status,business_id);
CREATE INDEX IF NOT EXISTS idx_business_job_offers_player ON business_job_offers(player_id,status,created_at DESC);
