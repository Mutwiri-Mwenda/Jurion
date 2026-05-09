package database

import (
	"database/sql"
	"fmt"
	"log"
	"time"

	"github.com/lsk/api/config"
	_ "github.com/lib/pq"
)

var DB *sql.DB

func Connect() {
	dsn := fmt.Sprintf(
		"host=%s port=%s dbname=%s user=%s password=%s sslmode=disable",
		config.App.DBHost,
		config.App.DBPort,
		config.App.DBName,
		config.App.DBUser,
		config.App.DBPassword,
	)

	var err error
	DB, err = sql.Open("postgres", dsn)
	if err != nil {
		log.Fatalf("Failed to open database: %v", err)
	}

	// Connection pool settings
	DB.SetMaxOpenConns(25)
	DB.SetMaxIdleConns(5)
	DB.SetConnMaxLifetime(5 * time.Minute)
	DB.SetConnMaxIdleTime(1 * time.Minute)

	if err = DB.Ping(); err != nil {
		log.Fatalf("Failed to ping database: %v", err)
	}

	log.Println("Database connected successfully")
	RunBillingMigration()
	RunFirmMigration()
	RunPortalMigration()
	RunKnowledgeMigration()
	RunGazetteMigration()
	RunIntakeMigration()
}

// RunBillingMigration creates/fixes the billing tables to support free/starter/pro plans.
// Safe to run on every startup — all statements are idempotent.
func RunBillingMigration() {
	steps := []struct {
		name string
		sql  string
	}{
		{
			"drop old users.plan check constraint",
			`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_plan_check`,
		},
		{
			"add new users.plan check constraint",
			`ALTER TABLE users ADD CONSTRAINT users_plan_check
			 CHECK (plan IN ('free','starter','pro','student','advocate','firm','enterprise'))`,
		},
		{
			"set users.plan default to free",
			`ALTER TABLE users ALTER COLUMN plan SET DEFAULT 'free'`,
		},
		{
			"migrate legacy plan values to free",
			`UPDATE users SET plan = 'free' WHERE plan IN ('student','advocate','firm','enterprise')`,
		},
		{
			"create plans table",
			`CREATE TABLE IF NOT EXISTS plans (
				id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				name        VARCHAR(50) NOT NULL UNIQUE,
				code        VARCHAR(50) NOT NULL UNIQUE,
				amount      INTEGER NOT NULL DEFAULT 0,
				interval    VARCHAR(20) NOT NULL DEFAULT 'monthly',
				description TEXT,
				is_active   BOOLEAN NOT NULL DEFAULT TRUE,
				created_at  TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
		{
			"seed free plan",
			`INSERT INTO plans (name, code, amount, interval, description)
			 VALUES ('free','FREE',0,'monthly','Free forever')
			 ON CONFLICT (code) DO NOTHING`,
		},
		{
			"seed starter plan",
			`INSERT INTO plans (name, code, amount, interval, description)
			 VALUES ('starter','STARTER',300000,'monthly','KES 3,000/mo')
			 ON CONFLICT (code) DO NOTHING`,
		},
		{
			"seed pro plan",
			`INSERT INTO plans (name, code, amount, interval, description)
			 VALUES ('pro','PRO',500000,'monthly','KES 5,000/mo')
			 ON CONFLICT (code) DO NOTHING`,
		},
		{
			"drop old subscriptions table",
			`DROP TABLE IF EXISTS subscriptions CASCADE`,
		},
		{
			"create new subscriptions table",
			`CREATE TABLE IF NOT EXISTS subscriptions (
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
			)`,
		},
		{
			"create billing_payments table",
			`CREATE TABLE IF NOT EXISTS billing_payments (
				id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
				paystack_ref TEXT UNIQUE NOT NULL,
				amount       INTEGER NOT NULL DEFAULT 0,
				currency     VARCHAR(5) NOT NULL DEFAULT 'KES',
				status       VARCHAR(20) NOT NULL DEFAULT 'success',
				paid_at      TIMESTAMP NOT NULL DEFAULT NOW(),
				created_at   TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
	}

	for _, step := range steps {
		if _, err := DB.Exec(step.sql); err != nil {
			log.Printf("⚠️  migration [%s]: %v", step.name, err)
		} else {
			log.Printf("✅ migration [%s]", step.name)
		}
	}
}

// RunFirmMigration adds firm-based RBAC schema. Safe to run on every startup — all statements are idempotent.
func RunFirmMigration() {
	steps := []struct {
		name string
		sql  string
	}{
		{
			"create firms table",
			`CREATE TABLE IF NOT EXISTS firms (
				id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				name       TEXT NOT NULL,
				owner_id   UUID REFERENCES users(id),
				plan       VARCHAR(20) DEFAULT 'free',
				created_at TIMESTAMP NOT NULL DEFAULT now()
			)`,
		},
		{
			"firms: make email nullable",
			`ALTER TABLE firms ALTER COLUMN email DROP NOT NULL`,
		},
		{
			"firms: add owner_id column if missing",
			`ALTER TABLE firms ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id)`,
		},
		{
			"firms: drop old plan check constraint",
			`ALTER TABLE firms DROP CONSTRAINT IF EXISTS firms_plan_check`,
		},
		{
			"firms: add permissive plan check constraint",
			`DO $$ BEGIN
				ALTER TABLE firms ADD CONSTRAINT firms_plan_check
				  CHECK (plan IN ('free','starter','pro','firm','enterprise','advocate'));
			 EXCEPTION WHEN duplicate_object THEN NULL;
			 END $$`,
		},
		{
			"add firm_role to users",
			`ALTER TABLE users ADD COLUMN IF NOT EXISTS firm_role VARCHAR(20) DEFAULT 'owner'`,
		},
		{
			"add firm_role check constraint",
			`DO $$ BEGIN
				ALTER TABLE users ADD CONSTRAINT users_firm_role_check
				  CHECK (firm_role IN ('owner','senior_associate','associate'));
			 EXCEPTION WHEN duplicate_object THEN NULL;
			 END $$`,
		},
		{
			"add invited_by to users",
			`ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_by UUID REFERENCES users(id)`,
		},
		{
			"add invite_token to users",
			`ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_token TEXT`,
		},
		{
			"add invite_expires to users",
			`ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_expires TIMESTAMP`,
		},
		{
			"add assigned_to to matters",
			`ALTER TABLE matters ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id)`,
		},
		{
			"add firm_id to matters",
			`ALTER TABLE matters ADD COLUMN IF NOT EXISTS firm_id UUID REFERENCES firms(id)`,
		},
		{
			"add firm_id to invoices",
			`ALTER TABLE invoices ADD COLUMN IF NOT EXISTS firm_id UUID REFERENCES firms(id)`,
		},
	}

	for _, step := range steps {
		if _, err := DB.Exec(step.sql); err != nil {
			log.Printf("⚠️  firm migration [%s]: %v", step.name, err)
		} else {
			log.Printf("✅ firm migration [%s]", step.name)
		}
	}
}

// RunPortalMigration adds client portal schema. Safe to run on every startup.
func RunPortalMigration() {
	steps := []struct {
		name string
		sql  string
	}{
		{"add portal_password to clients", `ALTER TABLE clients ADD COLUMN IF NOT EXISTS portal_password TEXT`},
		{"add portal_token to clients", `ALTER TABLE clients ADD COLUMN IF NOT EXISTS portal_token TEXT`},
		{"add portal_token_expires to clients", `ALTER TABLE clients ADD COLUMN IF NOT EXISTS portal_token_expires TIMESTAMP`},
		{"add portal_last_login to clients", `ALTER TABLE clients ADD COLUMN IF NOT EXISTS portal_last_login TIMESTAMP`},
		{"add portal_invite_token to clients", `ALTER TABLE clients ADD COLUMN IF NOT EXISTS portal_invite_token TEXT`},
		{"add portal_invite_expires to clients", `ALTER TABLE clients ADD COLUMN IF NOT EXISTS portal_invite_expires TIMESTAMP`},
		{"create client_messages table", `CREATE TABLE IF NOT EXISTS client_messages (
			id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			client_id  UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
			user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			sender     VARCHAR(10) NOT NULL CHECK (sender IN ('client','advocate')),
			message    TEXT NOT NULL,
			read       BOOLEAN NOT NULL DEFAULT FALSE,
			created_at TIMESTAMP NOT NULL DEFAULT NOW()
		)`},
		{"create client_documents table", `CREATE TABLE IF NOT EXISTS client_documents (
			id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			client_id  UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
			user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			matter_id  UUID REFERENCES matters(id) ON DELETE SET NULL,
			name       TEXT NOT NULL,
			file_url   TEXT NOT NULL,
			file_size  BIGINT,
			file_type  TEXT,
			created_at TIMESTAMP NOT NULL DEFAULT NOW()
		)`},
	}
	for _, step := range steps {
		if _, err := DB.Exec(step.sql); err != nil {
			log.Printf("⚠️  portal migration [%s]: %v", step.name, err)
		} else {
			log.Printf("✅ portal migration [%s]", step.name)
		}
	}
}

// RunKnowledgeMigration adds the document_chunks table for firm knowledge base RAG.
func RunKnowledgeMigration() {
	steps := []struct {
		name string
		sql  string
	}{
		{
			"create document_chunks table",
			`CREATE TABLE IF NOT EXISTS document_chunks (
				id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				document_id  UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
				user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
				firm_id      UUID REFERENCES firms(id) ON DELETE CASCADE,
				chunk_index  INTEGER NOT NULL DEFAULT 0,
				chunk_text   TEXT NOT NULL,
				embedding    vector(1536),
				created_at   TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
		{
			"document_chunks: index on document_id",
			`CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id ON document_chunks(document_id)`,
		},
		{
			"document_chunks: index on user_id",
			`CREATE INDEX IF NOT EXISTS idx_document_chunks_user_id ON document_chunks(user_id)`,
		},
		{
			"document_chunks: index on firm_id",
			`CREATE INDEX IF NOT EXISTS idx_document_chunks_firm_id ON document_chunks(firm_id)`,
		},
	}
	for _, step := range steps {
		if _, err := DB.Exec(step.sql); err != nil {
			log.Printf("⚠️  knowledge migration [%s]: %v", step.name, err)
		} else {
			log.Printf("✅ knowledge migration [%s]", step.name)
		}
	}
}

// RunGazetteMigration adds tables for Kenya Gazette notices as a searchable source.
func RunGazetteMigration() {
	steps := []struct {
		name string
		sql  string
	}{
		{
			"create gazette_notices table",
			`CREATE TABLE IF NOT EXISTS gazette_notices (
				id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				notice_number TEXT,
				title        TEXT NOT NULL,
				gazette_type VARCHAR(50),
				volume       VARCHAR(20),
				issue_number VARCHAR(20),
				published_date DATE,
				url          TEXT,
				full_text    TEXT,
				created_at   TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
		{
			"create gazette_chunks table",
			`CREATE TABLE IF NOT EXISTS gazette_chunks (
				id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				notice_id   UUID NOT NULL REFERENCES gazette_notices(id) ON DELETE CASCADE,
				chunk_index INTEGER NOT NULL DEFAULT 0,
				chunk_text  TEXT NOT NULL,
				embedding   vector(1536),
				created_at  TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
		{
			"gazette_chunks: index on notice_id",
			`CREATE INDEX IF NOT EXISTS idx_gazette_chunks_notice_id ON gazette_chunks(notice_id)`,
		},
	}
	for _, step := range steps {
		if _, err := DB.Exec(step.sql); err != nil {
			log.Printf("⚠️  gazette migration [%s]: %v", step.name, err)
		} else {
			log.Printf("✅ gazette migration [%s]", step.name)
		}
	}
}

// RunIntakeMigration adds tables for client intake forms.
func RunIntakeMigration() {
	steps := []struct {
		name string
		sql  string
	}{
		{
			"create intake_forms table",
			`CREATE TABLE IF NOT EXISTS intake_forms (
				id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
				firm_id     UUID REFERENCES firms(id) ON DELETE CASCADE,
				title       TEXT NOT NULL,
				description TEXT,
				slug        TEXT NOT NULL UNIQUE,
				is_active   BOOLEAN NOT NULL DEFAULT TRUE,
				created_at  TIMESTAMP NOT NULL DEFAULT NOW(),
				updated_at  TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
		{
			"create intake_fields table",
			`CREATE TABLE IF NOT EXISTS intake_fields (
				id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				form_id      UUID NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
				label        TEXT NOT NULL,
				field_type   VARCHAR(20) NOT NULL DEFAULT 'text',
				is_required  BOOLEAN NOT NULL DEFAULT FALSE,
				position     INTEGER NOT NULL DEFAULT 0,
				options      TEXT,
				created_at   TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
		{
			"create intake_submissions table",
			`CREATE TABLE IF NOT EXISTS intake_submissions (
				id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				form_id      UUID NOT NULL REFERENCES intake_forms(id) ON DELETE CASCADE,
				submitter_name  TEXT,
				submitter_email TEXT,
				submitter_phone TEXT,
				status       VARCHAR(20) NOT NULL DEFAULT 'new',
				converted_client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
				submitted_at TIMESTAMP NOT NULL DEFAULT NOW()
			)`,
		},
		{
			"create intake_submission_values table",
			`CREATE TABLE IF NOT EXISTS intake_submission_values (
				id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
				submission_id UUID NOT NULL REFERENCES intake_submissions(id) ON DELETE CASCADE,
				field_id      UUID NOT NULL REFERENCES intake_fields(id) ON DELETE CASCADE,
				value         TEXT
			)`,
		},
	}
	for _, step := range steps {
		if _, err := DB.Exec(step.sql); err != nil {
			log.Printf("⚠️  intake migration [%s]: %v", step.name, err)
		} else {
			log.Printf("✅ intake migration [%s]", step.name)
		}
	}
}

func Close() {
	if DB != nil {
		DB.Close()
		log.Println("Database connection closed")
	}
}