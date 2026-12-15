-- LÜRK CITY simulation: distinct social paths, corporate operations, cartel contracts.
ALTER TABLE player_organizations DROP CONSTRAINT IF EXISTS player_organizations_organization_type_check;
ALTER TABLE player_organizations ADD CONSTRAINT player_organizations_organization_type_check
 CHECK (organization_type IN ('gang','cartel','mafia','corporation','association'));
ALTER TABLE players ADD COLUMN IF NOT EXISTS social_path TEXT NOT NULL DEFAULT 'corporate'
 CHECK (social_path IN ('corporate','high_society','underworld'));
ALTER TABLE city_businesses
 ADD COLUMN IF NOT EXISTS valuation BIGINT NOT NULL DEFAULT 0 CHECK (valuation>=0),
 ADD COLUMN IF NOT EXISTS employee_count INTEGER NOT NULL DEFAULT 0 CHECK (employee_count>=0),
 ADD COLUMN IF NOT EXISTS monthly_revenue BIGINT NOT NULL DEFAULT 0 CHECK (monthly_revenue>=0),
 ADD COLUMN IF NOT EXISTS monthly_expenses BIGINT NOT NULL DEFAULT 0 CHECK (monthly_expenses>=0),
 ADD COLUMN IF NOT EXISTS business_level INTEGER NOT NULL DEFAULT 1 CHECK (business_level BETWEEN 1 AND 100),
 ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS business_employees (
 id BIGSERIAL PRIMARY KEY, business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 player_id BIGINT REFERENCES players(id) ON DELETE SET NULL, employee_name TEXT NOT NULL,
 job_title TEXT NOT NULL, salary BIGINT NOT NULL CHECK(salary>=0),
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','fired','resigned')),
 hired_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS business_investments (
 id BIGSERIAL PRIMARY KEY, business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 investor_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 amount BIGINT NOT NULL CHECK(amount>0), equity_percent NUMERIC(7,4) NOT NULL DEFAULT 0 CHECK(equity_percent BETWEEN 0 AND 100),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS business_partnerships (
 id BIGSERIAL PRIMARY KEY, business_a_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 business_b_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 terms TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'proposed' CHECK(status IN ('proposed','active','rejected','ended')),
 proposed_by_player_id BIGINT NOT NULL REFERENCES players(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(business_a_id<>business_b_id)
);
CREATE TABLE IF NOT EXISTS business_projects (
 id BIGSERIAL PRIMARY KEY, business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 title TEXT NOT NULL, description TEXT NOT NULL, required_capital BIGINT NOT NULL CHECK(required_capital>0),
 invested_capital BIGINT NOT NULL DEFAULT 0 CHECK(invested_capital>=0),
 status TEXT NOT NULL DEFAULT 'fundraising' CHECK(status IN ('fundraising','active','completed','failed')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS criminal_contracts (
 id BIGSERIAL PRIMARY KEY, client_player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 target_description TEXT NOT NULL, contract_type TEXT NOT NULL CHECK(contract_type IN ('sabotage','theft','surveillance','extraction','intimidation','elimination')),
 brief TEXT NOT NULL, budget BIGINT NOT NULL CHECK(budget>0), status TEXT NOT NULL DEFAULT 'open'
 CHECK(status IN ('open','negotiating','accepted','in_progress','completed','cancelled','failed')),
 accepted_provider_org_id BIGINT REFERENCES player_organizations(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS criminal_contract_offers (
 id BIGSERIAL PRIMARY KEY, contract_id BIGINT NOT NULL REFERENCES criminal_contracts(id) ON DELETE CASCADE,
 organization_id BIGINT NOT NULL REFERENCES player_organizations(id) ON DELETE CASCADE,
 offered_price BIGINT NOT NULL CHECK(offered_price>0), proposal TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','countered','accepted','rejected','withdrawn')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS criminal_missions (
 id BIGSERIAL PRIMARY KEY, contract_id BIGINT NOT NULL UNIQUE REFERENCES criminal_contracts(id) ON DELETE CASCADE,
 organization_id BIGINT NOT NULL REFERENCES player_organizations(id) ON DELETE CASCADE,
 current_stage INTEGER NOT NULL DEFAULT 1 CHECK(current_stage BETWEEN 1 AND 6),
 status TEXT NOT NULL DEFAULT 'briefing' CHECK(status IN ('briefing','preparation','infiltration','execution','escape','debrief','completed','failed')),
 progress INTEGER NOT NULL DEFAULT 0 CHECK(progress BETWEEN 0 AND 100),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS criminal_mission_steps (
 id BIGSERIAL PRIMARY KEY, mission_id BIGINT NOT NULL REFERENCES criminal_missions(id) ON DELETE CASCADE,
 stage INTEGER NOT NULL CHECK(stage BETWEEN 1 AND 6), title TEXT NOT NULL, narrative TEXT NOT NULL,
 choice_a TEXT NOT NULL, choice_b TEXT NOT NULL, risk INTEGER NOT NULL DEFAULT 1 CHECK(risk BETWEEN 1 AND 5),
 UNIQUE(mission_id,stage)
);
CREATE INDEX IF NOT EXISTS idx_business_employees_business ON business_employees(business_id,status);
CREATE INDEX IF NOT EXISTS idx_criminal_contracts_status ON criminal_contracts(status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contract_offers_contract ON criminal_contract_offers(contract_id,status);
