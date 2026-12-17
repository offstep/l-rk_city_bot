-- LÜRK CITY: scheduled player-credit installments, payment ledger and late fees.
ALTER TABLE city_player_loans
  ADD COLUMN IF NOT EXISTS term_days SMALLINT NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS installment_count SMALLINT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS penalty_balance BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS defaulted_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='city_player_loans_term_days_check') THEN
    ALTER TABLE city_player_loans ADD CONSTRAINT city_player_loans_term_days_check CHECK (term_days IN (7,14,30));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='city_player_loans_penalty_balance_check') THEN
    ALTER TABLE city_player_loans ADD CONSTRAINT city_player_loans_penalty_balance_check CHECK (penalty_balance >= 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS city_player_loan_installments (
  loan_id BIGINT NOT NULL REFERENCES city_player_loans(id) ON DELETE CASCADE,
  installment_no SMALLINT NOT NULL CHECK (installment_no > 0),
  amount_due BIGINT NOT NULL CHECK (amount_due > 0),
  amount_paid BIGINT NOT NULL DEFAULT 0 CHECK (amount_paid >= 0 AND amount_paid <= amount_due),
  due_at TIMESTAMPTZ NOT NULL,
  penalty_accrued BIGINT NOT NULL DEFAULT 0 CHECK (penalty_accrued >= 0),
  penalty_paid BIGINT NOT NULL DEFAULT 0 CHECK (penalty_paid >= 0 AND penalty_paid <= penalty_accrued),
  penalty_days_charged INTEGER NOT NULL DEFAULT 0 CHECK (penalty_days_charged >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (loan_id, installment_no)
);
CREATE INDEX IF NOT EXISTS city_player_loan_installments_due_idx
  ON city_player_loan_installments(loan_id,due_at) WHERE status='pending';

CREATE TABLE IF NOT EXISTS city_player_loan_payments (
  id BIGSERIAL PRIMARY KEY,
  loan_id BIGINT NOT NULL REFERENCES city_player_loans(id) ON DELETE CASCADE,
  player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  amount BIGINT NOT NULL CHECK (amount > 0),
  penalty_paid BIGINT NOT NULL DEFAULT 0 CHECK (penalty_paid >= 0),
  installment_paid BIGINT NOT NULL DEFAULT 0 CHECK (installment_paid >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS city_player_loan_payments_player_idx
  ON city_player_loan_payments(player_id,created_at DESC);

-- Preserve older loans: their remaining balance becomes one final scheduled installment.
INSERT INTO city_player_loan_installments(loan_id,installment_no,amount_due,due_at)
SELECT id,1,remaining,due_at FROM city_player_loans
WHERE remaining > 0
ON CONFLICT(loan_id,installment_no) DO NOTHING;
