-- ============================================================
-- JURION DATABASE SCHEMA
-- AI-Powered Legal Research & Practice Management
-- Production Grade | Secure | Kenya Market
-- ============================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS vector;       -- AI embeddings
CREATE EXTENSION IF NOT EXISTS pg_trgm;      -- Full text search
CREATE EXTENSION IF NOT EXISTS pgcrypto;     -- Password hashing + encryption
CREATE EXTENSION IF NOT EXISTS "uuid-ossp"; -- UUID generation

-- ============================================================
-- FIRMS (Law firms - top of hierarchy)
-- ============================================================
CREATE TABLE firms (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name            TEXT NOT NULL,
    email           TEXT UNIQUE NOT NULL,
    phone           TEXT,
    address         TEXT,
    county          TEXT,                          -- Kenya: which of 47 counties
    plan            VARCHAR(20) NOT NULL DEFAULT 'firm'
                    CHECK (plan IN ('firm', 'enterprise')),
    max_users       INTEGER NOT NULL DEFAULT 5,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    trial_ends_at   TIMESTAMP,
    subscription_starts_at TIMESTAMP,
    subscription_ends_at   TIMESTAMP,
    mpesa_paybill   TEXT,                          -- Firm's M-Pesa paybill number
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- USERS (Advocates, students, firm members)
-- ============================================================
CREATE TABLE users (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firm_id             UUID REFERENCES firms(id) ON DELETE SET NULL,
    email               TEXT UNIQUE NOT NULL,
    password_hash       TEXT NOT NULL,             -- bcrypt hashed, never plain text
    full_name           TEXT NOT NULL,
    phone               TEXT,
    role                VARCHAR(20) NOT NULL DEFAULT 'advocate'
                        CHECK (role IN ('advocate', 'student', 'firm_admin', 'super_admin')),
    plan                VARCHAR(20) NOT NULL DEFAULT 'student'
                        CHECK (plan IN ('student', 'advocate', 'firm', 'enterprise')),
    lsk_number          TEXT,                      -- Law Society of Kenya number
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    is_email_verified   BOOLEAN NOT NULL DEFAULT FALSE,
    email_verify_token  TEXT,
    password_reset_token TEXT,
    password_reset_expires TIMESTAMP,
    two_factor_enabled  BOOLEAN NOT NULL DEFAULT FALSE,
    two_factor_secret   TEXT,                      -- Encrypted TOTP secret
    last_login_at       TIMESTAMP,
    last_login_ip       INET,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until        TIMESTAMP,                 -- Account lockout after failed attempts
    google_id           TEXT,                      -- Google OAuth sub identifier
    trial_ends_at       TIMESTAMP,
    subscription_ends_at TIMESTAMP,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SESSIONS (JWT token tracking for revocation)
-- ============================================================
CREATE TABLE sessions (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,              -- SHA256 hash of JWT token
    ip_address  INET,
    user_agent  TEXT,
    expires_at  TIMESTAMP NOT NULL,
    revoked     BOOLEAN NOT NULL DEFAULT FALSE,
    revoked_at  TIMESTAMP,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- JUDGMENTS (All scraped Kenyan court cases)
-- ============================================================
CREATE TABLE judgments (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    url         TEXT UNIQUE NOT NULL,              -- Source URL on kenyalaw.org
    court_code  VARCHAR(20) NOT NULL
                CHECK (court_code IN (
                    'KESC',    -- Supreme Court
                    'KECA',    -- Court of Appeal
                    'KEHC',    -- High Court
                    'KEELRC',  -- Employment & Labour Relations Court
                    'KEELC',   -- Environment & Land Court
                    'KEMC',    -- Magistrate Court
                    'KEKC',    -- Kadhis Court
                    'SCC'      -- Small Claims Court
                )),
    title       TEXT NOT NULL,
    citation    TEXT,                              -- Standard legal citation
    date        DATE,
    judges      TEXT[],                            -- Array of judge names
    parties     TEXT,                              -- Parties in the case
    full_text   TEXT,                              -- Complete judgment text
    summary     TEXT,                              -- AI generated summary
    legal_areas TEXT[],                            -- land, employment, criminal, etc
    word_count  INTEGER,
    is_embedded BOOLEAN NOT NULL DEFAULT FALSE,
    url_verified BOOLEAN NOT NULL DEFAULT TRUE,    -- Is source URL still live
    url_verified_at TIMESTAMP DEFAULT NOW(),
    created_at  TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- JUDGMENT CHUNKS (For RAG - AI semantic search)
-- ============================================================
CREATE TABLE judgment_chunks (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    judgment_id     UUID NOT NULL REFERENCES judgments(id) ON DELETE CASCADE,
    chunk_index     INTEGER NOT NULL,
    chunk_text      TEXT NOT NULL,
    embedding       vector(1536),                  -- OpenAI text-embedding-3-small
    token_count     INTEGER,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE(judgment_id, chunk_index)
);

-- ============================================================
-- LEGISLATION (Constitution + Acts of Parliament)
-- ============================================================
CREATE TABLE legislation (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    url         TEXT UNIQUE NOT NULL,
    type        VARCHAR(20) NOT NULL
                CHECK (type IN ('constitution', 'act', 'regulation', 'gazette')),
    title       TEXT NOT NULL,
    chapter     TEXT,                              -- Chapter number for Acts
    year        INTEGER,
    full_text   TEXT,
    is_embedded BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- LEGISLATION CHUNKS (For RAG on Acts + Constitution)
-- ============================================================
CREATE TABLE legislation_chunks (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    legislation_id  UUID NOT NULL REFERENCES legislation(id) ON DELETE CASCADE,
    chunk_index     INTEGER NOT NULL,
    chunk_text      TEXT NOT NULL,
    embedding       vector(1536),
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE(legislation_id, chunk_index)
);

-- ============================================================
-- JUDGE PROFILES (Judge intelligence feature)
-- ============================================================
CREATE TABLE judges (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    full_name       TEXT NOT NULL UNIQUE,
    court_code      VARCHAR(20),
    station         TEXT,                          -- Nairobi, Mombasa, Kisumu etc
    appointment_date DATE,
    total_judgments INTEGER DEFAULT 0,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- CLIENTS (Law firm client records)
-- ============================================================
CREATE TABLE clients (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firm_id         UUID REFERENCES firms(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name       TEXT NOT NULL,
    email           TEXT,
    phone           TEXT,
    id_number       TEXT,                          -- National ID or passport
    address         TEXT,
    county          TEXT,
    client_type     VARCHAR(20) DEFAULT 'individual'
                    CHECK (client_type IN ('individual', 'company', 'ngo')),
    company_name    TEXT,
    kra_pin         TEXT,                          -- Kenya Revenue Authority PIN
    notes           TEXT,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    portal_access   BOOLEAN NOT NULL DEFAULT FALSE, -- Has client portal login
    portal_email    TEXT,                           -- Client portal login email
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- MATTERS (Case files)
-- ============================================================
CREATE TABLE matters (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    firm_id         UUID REFERENCES firms(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_id       UUID REFERENCES clients(id) ON DELETE SET NULL,
    title           TEXT NOT NULL,
    description     TEXT,
    case_number     TEXT,
    court           TEXT,
    court_station   TEXT,                          -- Milimani, Mombasa, Kisumu
    matter_type     VARCHAR(50)
                    CHECK (matter_type IN (
                        'litigation', 'conveyancing', 'employment',
                        'family', 'criminal', 'constitutional',
                        'commercial', 'land', 'probate', 'advisory'
                    )),
    status          VARCHAR(30) NOT NULL DEFAULT 'active'
                    CHECK (status IN (
                        'intake', 'active', 'hearing',
                        'judgment', 'appeal', 'closed', 'archived'
                    )),
    priority        VARCHAR(10) DEFAULT 'normal'
                    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    filing_date     DATE,
    next_hearing    DATE,
    judgment_date   DATE,
    opposing_party  TEXT,
    opposing_counsel TEXT,
    estimated_value DECIMAL(15,2),                 -- Matter value in KES
    retainer_amount DECIMAL(15,2),                 -- Agreed retainer in KES
    is_legal_aid    BOOLEAN NOT NULL DEFAULT FALSE, -- Pro bono or legal aid matter
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- MATTER ASSIGNMENTS (Multiple lawyers on one matter)
-- ============================================================
CREATE TABLE matter_assignments (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    matter_id   UUID NOT NULL REFERENCES matters(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role        VARCHAR(30) DEFAULT 'advocate'
                CHECK (role IN ('lead', 'advocate', 'paralegal', 'clerk')),
    assigned_at TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE(matter_id, user_id)
);

-- ============================================================
-- DOCUMENTS (Files attached to matters)
-- ============================================================
CREATE TABLE documents (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    matter_id       UUID REFERENCES matters(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    file_url        TEXT NOT NULL,                 -- Cloudflare R2 URL
    file_size       BIGINT,
    file_type       TEXT,
    document_type   VARCHAR(50)
                    CHECK (document_type IN (
                        'pleading', 'affidavit', 'exhibit',
                        'correspondence', 'court_order', 'judgment',
                        'contract', 'invoice', 'other'
                    )),
    version         INTEGER NOT NULL DEFAULT 1,
    is_confidential BOOLEAN NOT NULL DEFAULT TRUE,
    shared_with_client BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_at     TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TASKS (Matter task management)
-- ============================================================
CREATE TABLE tasks (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    matter_id   UUID REFERENCES matters(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    title       TEXT NOT NULL,
    description TEXT,
    priority    VARCHAR(10) DEFAULT 'normal'
                CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    status      VARCHAR(20) DEFAULT 'pending'
                CHECK (status IN ('pending', 'in_progress', 'done', 'cancelled')),
    due_date    TIMESTAMP,
    completed_at TIMESTAMP,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- CALENDAR EVENTS (Court dates + deadlines)
-- ============================================================
CREATE TABLE calendar_events (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    matter_id       UUID REFERENCES matters(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    description     TEXT,
    event_date      TIMESTAMP NOT NULL,
    end_date        TIMESTAMP,
    event_type      VARCHAR(30)
                    CHECK (event_type IN (
                        'hearing', 'mention', 'ruling', 'deadline',
                        'client_meeting', 'filing', 'other'
                    )),
    court           TEXT,
    court_station   TEXT,
    reminder_7day   BOOLEAN NOT NULL DEFAULT FALSE,
    reminder_1day   BOOLEAN NOT NULL DEFAULT FALSE,
    reminder_morning BOOLEAN NOT NULL DEFAULT FALSE,
    whatsapp_sent   BOOLEAN NOT NULL DEFAULT FALSE,
    sms_sent        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INVOICES (Billing)
-- ============================================================
CREATE TABLE invoices (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_number  TEXT UNIQUE NOT NULL,          -- INV-2024-001
    matter_id       UUID REFERENCES matters(id) ON DELETE SET NULL,
    client_id       UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subtotal        DECIMAL(15,2) NOT NULL DEFAULT 0,
    tax_amount      DECIMAL(15,2) NOT NULL DEFAULT 0,  -- VAT 16%
    total_amount    DECIMAL(15,2) NOT NULL DEFAULT 0,
    amount_paid     DECIMAL(15,2) NOT NULL DEFAULT 0,
    currency        VARCHAR(3) NOT NULL DEFAULT 'KES',
    status          VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (status IN (
                        'draft', 'sent', 'viewed',
                        'partial', 'paid', 'overdue', 'cancelled'
                    )),
    due_date        DATE,
    notes           TEXT,
    sent_at         TIMESTAMP,
    viewed_at       TIMESTAMP,
    paid_at         TIMESTAMP,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INVOICE ITEMS (Line items on invoices)
-- ============================================================
CREATE TABLE invoice_items (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id  UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    quantity    DECIMAL(10,2) NOT NULL DEFAULT 1,
    unit_price  DECIMAL(15,2) NOT NULL,
    amount      DECIMAL(15,2) NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- PAYMENTS (M-Pesa and other payment records)
-- ============================================================
CREATE TABLE payments (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    invoice_id      UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    amount          DECIMAL(15,2) NOT NULL,
    currency        VARCHAR(3) NOT NULL DEFAULT 'KES',
    method          VARCHAR(20) NOT NULL DEFAULT 'mpesa'
                    CHECK (method IN ('mpesa', 'bank', 'cash', 'card')),
    mpesa_code      TEXT UNIQUE,                   -- M-Pesa transaction code
    mpesa_phone     TEXT,                          -- Phone number that paid
    mpesa_name      TEXT,                          -- Name from M-Pesa
    status          VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
    paid_at         TIMESTAMP,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TIME ENTRIES (Billable hours tracking)
-- ============================================================
CREATE TABLE time_entries (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    matter_id   UUID NOT NULL REFERENCES matters(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    hours       DECIMAL(5,2) NOT NULL,
    rate        DECIMAL(10,2) NOT NULL,            -- Hourly rate in KES
    amount      DECIMAL(15,2) NOT NULL,
    is_billable BOOLEAN NOT NULL DEFAULT TRUE,
    is_invoiced BOOLEAN NOT NULL DEFAULT FALSE,
    entry_date  DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- EXPENSES (Matter disbursements)
-- ============================================================
CREATE TABLE expenses (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    matter_id   UUID NOT NULL REFERENCES matters(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    amount      DECIMAL(15,2) NOT NULL,
    currency    VARCHAR(3) NOT NULL DEFAULT 'KES',
    category    VARCHAR(50)
                CHECK (category IN (
                    'filing_fee', 'court_fee', 'travel',
                    'printing', 'search_fee', 'advocate_fee', 'other'
                )),
    receipt_url TEXT,                              -- Cloudflare R2 URL
    is_billable BOOLEAN NOT NULL DEFAULT TRUE,
    is_invoiced BOOLEAN NOT NULL DEFAULT FALSE,
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SEARCHES (AI search history)
-- ============================================================
CREATE TABLE searches (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    query           TEXT NOT NULL,
    court_filter    TEXT[],
    date_from       DATE,
    date_to         DATE,
    results_count   INTEGER,
    response_time_ms INTEGER,
    saved           BOOLEAN NOT NULL DEFAULT FALSE,
    saved_name      TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- CHAT HISTORY (AI conversation history)
-- ============================================================
CREATE TABLE chat_messages (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    matter_id   UUID REFERENCES matters(id) ON DELETE SET NULL,
    session_id  UUID NOT NULL,                     -- Groups messages into conversations
    role        VARCHAR(10) NOT NULL
                CHECK (role IN ('user', 'assistant')),
    content     TEXT NOT NULL,
    sources     JSONB,                             -- Array of case citations used
    tokens_used INTEGER,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SUBSCRIPTIONS (Payment and plan tracking)
-- ============================================================
CREATE TABLE subscriptions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
    firm_id         UUID REFERENCES firms(id) ON DELETE CASCADE,
    plan            VARCHAR(20) NOT NULL
                    CHECK (plan IN ('student', 'advocate', 'firm', 'enterprise')),
    status          VARCHAR(20) NOT NULL DEFAULT 'active'
                    CHECK (status IN ('trial', 'active', 'past_due', 'cancelled')),
    amount          DECIMAL(10,2) NOT NULL,        -- Monthly amount in KES
    billing_cycle   VARCHAR(10) DEFAULT 'monthly'
                    CHECK (billing_cycle IN ('monthly', 'annual')),
    starts_at       TIMESTAMP NOT NULL DEFAULT NOW(),
    ends_at         TIMESTAMP,
    cancelled_at    TIMESTAMP,
    mpesa_phone     TEXT,                          -- Phone for recurring billing
    created_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP NOT NULL DEFAULT NOW(),
    CHECK (user_id IS NOT NULL OR firm_id IS NOT NULL)
);

-- ============================================================
-- NOTIFICATIONS (WhatsApp + SMS + email queue)
-- ============================================================
CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        VARCHAR(30) NOT NULL
                CHECK (type IN (
                    'hearing_reminder', 'deadline_reminder',
                    'invoice_sent', 'payment_received',
                    'case_update', 'task_assigned', 'system'
                )),
    channel     VARCHAR(10) NOT NULL
                CHECK (channel IN ('whatsapp', 'sms', 'email', 'push')),
    recipient   TEXT NOT NULL,                     -- Phone or email
    subject     TEXT,
    body        TEXT NOT NULL,
    status      VARCHAR(10) NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'sent', 'failed')),
    sent_at     TIMESTAMP,
    error       TEXT,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- AUDIT LOGS (Security trail - every action recorded)
-- ============================================================
CREATE TABLE audit_logs (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    action      TEXT NOT NULL,                     -- create, read, update, delete
    resource    TEXT NOT NULL,                     -- table name
    resource_id UUID,                              -- ID of affected record
    old_values  JSONB,                             -- Before state
    new_values  JSONB,                             -- After state
    ip_address  INET,
    user_agent  TEXT,
    created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ROW LEVEL SECURITY (Users only see their own firm's data)
-- ============================================================
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE matters ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- PERFORMANCE INDEXES
-- ============================================================

-- Judgments
CREATE INDEX idx_judgments_court ON judgments(court_code);
CREATE INDEX idx_judgments_date ON judgments(date DESC);
CREATE INDEX idx_judgments_embedded ON judgments(is_embedded) WHERE is_embedded = FALSE;
CREATE INDEX idx_judgments_title_trgm ON judgments USING gin(title gin_trgm_ops);
CREATE INDEX idx_judgments_legal_areas ON judgments USING gin(legal_areas);
CREATE INDEX idx_judgments_judges ON judgments USING gin(judges);

-- Chunks (most important - used for every AI search)
CREATE INDEX idx_chunks_judgment ON judgment_chunks(judgment_id);
CREATE INDEX idx_chunks_embedding ON judgment_chunks
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Legislation chunks
CREATE INDEX idx_leg_chunks_embedding ON legislation_chunks
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 10);

-- Users
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_firm ON users(firm_id);
CREATE INDEX idx_users_plan ON users(plan);

-- Sessions
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_token ON sessions(token_hash);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

-- Matters
CREATE INDEX idx_matters_user ON matters(user_id);
CREATE INDEX idx_matters_firm ON matters(firm_id);
CREATE INDEX idx_matters_client ON matters(client_id);
CREATE INDEX idx_matters_status ON matters(status);
CREATE INDEX idx_matters_next_hearing ON matters(next_hearing);

-- Calendar
CREATE INDEX idx_calendar_user ON calendar_events(user_id);
CREATE INDEX idx_calendar_date ON calendar_events(event_date);
CREATE INDEX idx_calendar_reminders ON calendar_events(reminder_7day, reminder_1day)
    WHERE whatsapp_sent = FALSE;

-- Invoices
CREATE INDEX idx_invoices_client ON invoices(client_id);
CREATE INDEX idx_invoices_status ON invoices(status);
CREATE INDEX idx_invoices_due ON invoices(due_date) WHERE status != 'paid';

-- Payments
CREATE INDEX idx_payments_invoice ON payments(invoice_id);
CREATE INDEX idx_payments_mpesa ON payments(mpesa_code);

-- Searches
CREATE INDEX idx_searches_user ON searches(user_id);
CREATE INDEX idx_searches_created ON searches(created_at DESC);

-- Chat
CREATE INDEX idx_chat_user ON chat_messages(user_id);
CREATE INDEX idx_chat_session ON chat_messages(session_id);

-- Audit
CREATE INDEX idx_audit_user ON audit_logs(user_id);
CREATE INDEX idx_audit_resource ON audit_logs(resource, resource_id);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);

-- Notifications
CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_status ON notifications(status) WHERE status = 'pending';

-- ============================================================
-- UPDATED_AT TRIGGER (Auto-update timestamps)
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_firms_updated_at
    BEFORE UPDATE ON firms
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_judgments_updated_at
    BEFORE UPDATE ON judgments
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_matters_updated_at
    BEFORE UPDATE ON matters
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_clients_updated_at
    BEFORE UPDATE ON clients
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_invoices_updated_at
    BEFORE UPDATE ON invoices
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_tasks_updated_at
    BEFORE UPDATE ON tasks
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_calendar_updated_at
    BEFORE UPDATE ON calendar_events
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_subscriptions_updated_at
    BEFORE UPDATE ON subscriptions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- INVOICE NUMBER GENERATOR
-- ============================================================
CREATE SEQUENCE invoice_number_seq START 1;

CREATE OR REPLACE FUNCTION generate_invoice_number()
RETURNS TRIGGER AS $$
BEGIN
    NEW.invoice_number = 'JUR-' || TO_CHAR(NOW(), 'YYYY') || '-' ||
                         LPAD(nextval('invoice_number_seq')::TEXT, 5, '0');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_invoice_number
    BEFORE INSERT ON invoices
    FOR EACH ROW
    WHEN (NEW.invoice_number IS NULL OR NEW.invoice_number = '')
    EXECUTE FUNCTION generate_invoice_number();
