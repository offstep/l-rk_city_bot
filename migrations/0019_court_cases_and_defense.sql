-- Court cases, defense choices and criminal records for LÜRK CITY.
CREATE TABLE IF NOT EXISTS court_cases (
 id BIGSERIAL PRIMARY KEY,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 police_case_id BIGINT REFERENCES police_cases(id) ON DELETE SET NULL,
 charge TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','decided')),
 plea TEXT CHECK (plea IN ('guilty','contest')),
 lawyer_hired BOOLEAN NOT NULL DEFAULT FALSE,
 hearing_at TIMESTAMPTZ NOT NULL DEFAULT NOW()+INTERVAL '10 minutes',
 verdict TEXT CHECK (verdict IN ('acquitted','guilty','settled')),
 fine_amount BIGINT NOT NULL DEFAULT 0 CHECK (fine_amount>=0),
 sentence_minutes INTEGER NOT NULL DEFAULT 0 CHECK (sentence_minutes>=0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 decided_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS court_cases_player_created_idx ON court_cases(player_id,created_at DESC);
CREATE INDEX IF NOT EXISTS court_cases_pending_hearing_idx ON court_cases(hearing_at) WHERE status='pending';