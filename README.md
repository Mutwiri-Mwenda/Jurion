cat > ~/Desktop/lsk/README.md << 'EOF'
# Jurion

Full-stack SaaS platform for Kenyan legal practice. Combines AI-powered case law research with end-to-end practice management — matters, clients, invoicing, document drafting, and a client-facing portal.

Built as a vertical solution for the Kenyan legal market: Kenya-specific court data, KES billing, M-Pesa payment flows, and document templates grounded in Kenyan statute.

## Architecture

┌─────────────────┐     ┌──────────────────────────┐     ┌─────────────────┐
│   Next.js 15    │────▶│   Go API (Gin)           │────▶│   PostgreSQL    │
│   TypeScript    │     │   JWT + Google OAuth     │     │   + pgvector    │
│   Tailwind CSS  │     │   Rate limiting, audit   │     │   92K judgments │
└─────────────────┘     └──────────────────────────┘     └─────────────────┘
│
┌─────────┴─────────┐
│  Anthropic Claude  │
│  Research synth    │
│  Document drafting │
└───────────────────┘


## Core Modules

**Research Engine**
- pgvector cosine similarity search across 92,805 embedded Kenyan court judgments
- Simultaneous retrieval from case law and legislation chunks
- Claude API synthesis with source attribution and in-app paragraph-level citation viewer
- Courts covered: KEHC, KECA, KESC, KEELRC, KEELC, KEMC

**Practice Management**
- Matter lifecycle with case reference numbers, multi-party tracking (defendant, plaintiff, respondent, appellant etc.), status and court assignment
- Client profiles with matter aggregation, outstanding balance rollup and National ID lookup
- Invoice generation with line items, M-Pesa payment recording, and case-reference-prefixed invoice numbering via PostgreSQL trigger
- Calendar with court date types (hearing, mention, deadline) linked to matters

**AI Document Generation**
- 8 Kenyan legal document templates: Demand Letter, Plaint, Affidavit, Notice to Quit, Employment Contract, Settlement Agreement, Witness Statement, Grounds of Appeal
- Structured prompt templates grounded in Kenyan statute (Companies Act, Employment Act 2007, Civil Procedure Act, Land Act etc.)

**Client Portal**
- Separate auth system (token-based) with advocate-controlled access provisioning
- Clients view matters, invoices, upcoming court dates and shared documents
- In-app messaging between advocate and client

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, TypeScript, Tailwind CSS |
| Backend | Go 1.22, Gin, JWT auth |
| Database | PostgreSQL 15, pgvector (1536-dim embeddings) |
| AI | Anthropic Claude API (claude-sonnet) |
| Embeddings | OpenAI text-embedding-3-small |
| Auth | JWT sessions + Google OAuth 2.0 |

## Data Pipeline

Court judgments scraped from Kenya Law using Playwright (headless Chromium). Text chunked, embedded via OpenAI API and stored as pgvector vectors. Legislation loaded from PDF with the same pipeline.

## API

35 REST endpoints across: auth, dashboard, clients, matters, invoices, tasks, calendar, notes, documents, financials, research, drafting, portal, billing.

All handlers scoped by `user_id`. Row-level security enforced at query level.

## Running Locally

```bash
# API
cd api && go run main.go        # :8080

# Frontend
cd frontend && npm run dev      # :3000
```

Requires: PostgreSQL with pgvector extension, Anthropic API key, OpenAI API key, Google OAuth credentials.
