-- Monthly payroll settlement for player-owned companies.
CREATE TABLE IF NOT EXISTS business_payroll_runs (
 id BIGSERIAL PRIMARY KEY,
 business_id BIGINT NOT NULL REFERENCES city_businesses(id) ON DELETE CASCADE,
 payroll_month DATE NOT NULL,
 total_paid BIGINT NOT NULL CHECK(total_paid>=0),
 paid_by_player_id BIGINT NOT NULL REFERENCES players(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(business_id,payroll_month)
);
