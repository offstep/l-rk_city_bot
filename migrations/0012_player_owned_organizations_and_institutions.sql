-- Player-founded organizations and civic/financial institutions.
CREATE TABLE IF NOT EXISTS player_organizations (
 id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE,
 organization_type TEXT NOT NULL CHECK (organization_type IN ('gang','corporation','association')),
 description TEXT NOT NULL, founder_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE RESTRICT,
 district_id BIGINT REFERENCES districts(id) ON DELETE SET NULL,
 treasury BIGINT NOT NULL DEFAULT 0 CHECK (treasury >= 0),
 reputation INTEGER NOT NULL DEFAULT 10 CHECK (reputation BETWEEN 0 AND 100),
 recruiting BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS organization_members (
 organization_id BIGINT NOT NULL REFERENCES player_organizations(id) ON DELETE CASCADE,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('founder','leader','member')),
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (organization_id, player_id)
);
CREATE INDEX IF NOT EXISTS idx_organization_members_player ON organization_members(player_id);
CREATE TABLE IF NOT EXISTS city_institutions (
 id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE,
 institution_type TEXT NOT NULL CHECK (institution_type IN ('bank','exchange','media','security','hospital','university')),
 description TEXT NOT NULL, owner_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE RESTRICT,
 district_id BIGINT REFERENCES districts(id) ON DELETE SET NULL,
 capital BIGINT NOT NULL DEFAULT 0 CHECK (capital >= 0), reputation INTEGER NOT NULL DEFAULT 10 CHECK (reputation BETWEEN 0 AND 100),
 status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_city_institutions_type ON city_institutions(institution_type,status);
