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

func Close() {
	if DB != nil {
		DB.Close()
		log.Println("Database connection closed")
	}
}