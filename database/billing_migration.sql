-- ============================================================
-- BILLING MIGRATION
-- Run this once against your Postgres database:
--   psql $DATABASE_URL -f database/billing_migration.sql
-- ============================================================

-- 1. Relax users.plan CHECK to allow free/starter/pro
-- ============================================================
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_plan_check;
ALTER TABLE users ADD CONSTRAINT users_plan_check
    CHECK (plan IN ('free', 'starter', 'pro', 'student', 'advocate', 'firm', 'enterprise'));
ALTER TABLE users ALTER COLUMN plan SET DEFAULT 'free';
-- Migrate legacy plan values to 'free'
UPDATE users SET plan = 'free' WHERE plan IN ('student', 'advocate', 'firm', 'enterprise');


-- 2. Plans table
-- ============================================================
CREATE TABLE IF NOT EXISTS plans (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name        VARCHAR(50) NOT NULL UNIQUE,
    code        VARCHAR(50) NOT NULL UNIQUE,
    amount      INTEGER NOT NULL DEFAULT 0,   -- in smallest currency unit (cents/kobo)
    interval    VARCHAR(20) NOT NULL DEFAULT 'monthly',
    description TEXT,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Seed plans (amounts in KES × 100 because Paystack uses kobo)
-- Adjust codes to match what you created in your Paystack dashboard
INSERT INTO plans (name, code, amount, interval, description) VALUES
    ('free',    'FREE',    0,       'monthly', 'Free forever'),
    ('starter', 'STARTER', 300000,  'monthly', 'For growing practices — KES 3,000/mo'),
    ('pro',     'PRO',     500000,  'monthly', 'Full feature access — KES 5,000/mo')
ON CONFLICT (code) DO NOTHING;


-- 3. Drop & recreate subscriptions to match billing code
-- ============================================================
DROP TABLE IF EXISTS subscriptions CASCADE;

CREATE TABLE subscriptions (
    id                   UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id              UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    plan_id              UUID REFERENCES plans(id),
    plan_name            VARCHAR(50) NOT NULL DEFAULT 'free',
    status               VARCHAR(20) NOT NULL DEFAULT 'active',
    amount               INTEGER NOT NULL DEFAULT 0,
    paystack_sub_code    TEXT,
    current_period_start TIMESTAMP NOT NULL DEFAULT NOW(),
    current_period_end   TIMESTAMP,
    cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
    created_at           TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at
    BEFORE UPDATE ON subscriptions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- 4. Billing payments (separate from invoice payments)
-- ============================================================
CREATE TABLE IF NOT EXISTS billing_payments (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
    paystack_ref TEXT UNIQUE NOT NULL,
    amount       INTEGER NOT NULL DEFAULT 0,
    currency     VARCHAR(5) NOT NULL DEFAULT 'KES',
    status       VARCHAR(20) NOT NULL DEFAULT 'success',
    paid_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at   TIMESTAMP NOT NULL DEFAULT NOW()
);
