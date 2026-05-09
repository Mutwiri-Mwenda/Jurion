package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
)

type SearchRequest struct {
	Query    string   `json:"query"     binding:"required,min=3"`
	Courts   []string `json:"courts"`
	DateFrom string   `json:"date_from"`
	DateTo   string   `json:"date_to"`
	Limit    int      `json:"limit"`
}

type ChatRequest struct {
	Query     string `json:"query"      binding:"required,min=3"`
	SessionID string `json:"session_id"`
	MatterID  string `json:"matter_id"`
}

type JudgmentResult struct {
	ID         string  `json:"id"`
	URL        string  `json:"url"`
	CourtCode  string  `json:"court_code"`
	Title      string  `json:"title"`
	Citation   string  `json:"citation,omitempty"`
	Date       string  `json:"date,omitempty"`
	Summary    string  `json:"summary,omitempty"`
	Similarity float64 `json:"similarity"`
}

// embeddingToString converts float64 slice to postgres vector string
func embeddingToString(emb []float64) string {
	parts := make([]string, len(emb))
	for i, v := range emb {
		parts[i] = fmt.Sprintf("%f", v)
	}
	return "[" + strings.Join(parts, ",") + "]"
}

// Search performs semantic search over Kenyan judgments
func Search(c *gin.Context) {
	var req SearchRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	userID, _ := c.Get("user_id")

	// Get embedding for the search query
	embedding, err := helpers.GetEmbedding(req.Query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process search query"})
		return
	}

	embStr := embeddingToString(embedding)

	limit := req.Limit
	if limit <= 0 || limit > 20 {
		limit = 10
	}

	// Build query with optional filters
	query := `
		SELECT DISTINCT ON (j.id)
			j.id, j.url, j.court_code, j.title,
			COALESCE(j.citation, ''),
			COALESCE(j.date::text, ''),
			COALESCE(j.summary, ''),
			1 - (jc.embedding <=> $1::vector) AS similarity
		FROM judgment_chunks jc
		JOIN judgments j ON j.id = jc.judgment_id
		WHERE 1 - (jc.embedding <=> $1::vector) > 0.3`

	args := []interface{}{embStr}
	argIdx := 2

	// Filter by courts
	if len(req.Courts) > 0 {
		placeholders := make([]string, len(req.Courts))
		for i, court := range req.Courts {
			placeholders[i] = fmt.Sprintf("$%d", argIdx)
			args = append(args, court)
			argIdx++
		}
		query += fmt.Sprintf(" AND j.court_code IN (%s)", strings.Join(placeholders, ","))
	}

	// Filter by date range
	if req.DateFrom != "" {
		query += fmt.Sprintf(" AND j.date >= $%d", argIdx)
		args = append(args, req.DateFrom)
		argIdx++
	}
	if req.DateTo != "" {
		query += fmt.Sprintf(" AND j.date <= $%d", argIdx)
		args = append(args, req.DateTo)
		argIdx++
	}

	query += fmt.Sprintf(`
		ORDER BY j.id, similarity DESC
		LIMIT $%d`, argIdx)
	args = append(args, limit)

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Search failed"})
		return
	}
	defer rows.Close()

	var results []JudgmentResult
	for rows.Next() {
		var j JudgmentResult
		rows.Scan(
			&j.ID, &j.URL, &j.CourtCode, &j.Title,
			&j.Citation, &j.Date, &j.Summary, &j.Similarity,
		)
		results = append(results, j)
	}

	if results == nil {
		results = []JudgmentResult{}
	}

	// Log search to history
	database.DB.Exec(`
		INSERT INTO searches (user_id, query, court_filter, results_count)
		VALUES ($1, $2, $3, $4)`,
		userID, req.Query, req.Courts, len(results),
	)

	c.JSON(http.StatusOK, gin.H{
		"query":   req.Query,
		"results": results,
		"count":   len(results),
	})
}

// Chat answers legal questions using RAG over Kenyan judgments
func Chat(c *gin.Context) {
	var req ChatRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	userID, _ := c.Get("user_id")

	// Read plan-based AI config set by AIChatLimits middleware
	model := c.GetString("ai_model")
	if model == "" {
		model = "gpt-4o-mini"
	}
	maxTokens := c.GetInt("ai_max_tokens")
	if maxTokens == 0 {
		maxTokens = 2000
	}

	// Generate session ID if not provided
	sessionID := req.SessionID
	if sessionID == "" {
		// New session — check monthly session quota before proceeding
		monthLimit := c.GetInt("ai_monthly_sessions_limit")
		if monthLimit == 0 {
			monthLimit = 10
		}
		now := time.Now().UTC()
		monthStart := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
		var sessionCount int
		database.DB.QueryRow(`
			SELECT COUNT(DISTINCT session_id) FROM chat_messages
			WHERE user_id = $1 AND created_at >= $2`,
			userID, monthStart,
		).Scan(&sessionCount)
		if sessionCount >= monthLimit {
			c.JSON(http.StatusTooManyRequests, gin.H{
				"error":       "Monthly AI session limit reached for your plan",
				"limit":       monthLimit,
				"used":        sessionCount,
				"upgrade_url": "/billing",
			})
			return
		}
		sessionID = uuid.New().String()
	}

	// Get embedding for the query
	embedding, err := helpers.GetEmbedding(req.Query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process query"})
		return
	}

	embStr := embeddingToString(embedding)

	// Retrieve top 8 most relevant case chunks
	rows, err := database.DB.Query(`
		SELECT
			j.title,
			j.court_code,
			COALESCE(j.date::text, 'Unknown'),
			j.url,
			COALESCE(j.citation, ''),
			jc.chunk_text,
			1 - (jc.embedding <=> $1::vector) AS similarity
		FROM judgment_chunks jc
		JOIN judgments j ON j.id = jc.judgment_id
		ORDER BY jc.embedding <=> $1::vector
		LIMIT 8`,
		embStr,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to retrieve cases"})
		return
	}
	defer rows.Close()

	type Source struct {
		ID         string  `json:"id"`
		Title      string  `json:"title"`
		CourtCode  string  `json:"court_code"`
		Date       string  `json:"date"`
		URL        string  `json:"url"`
		Citation   string  `json:"citation"`
		Similarity float64 `json:"similarity"`
	}

	var sources []Source
	var contextParts []string

	for rows.Next() {
		var s Source
		var chunkText string
		rows.Scan(
			&s.Title, &s.CourtCode, &s.Date,
			&s.URL, &s.Citation, &chunkText, &s.Similarity,
		)
		sources = append(sources, s)
		contextParts = append(contextParts, fmt.Sprintf(
			"CASE: %s\nCOURT: %s\nDATE: %s\nCITATION: %s\nSOURCE: %s\n\nEXCERPT:\n%s",
			s.Title, s.CourtCode, s.Date, s.Citation, s.URL, chunkText,
		))
	}

	if len(sources) == 0 {
		c.JSON(http.StatusOK, gin.H{
			"answer":     "I could not find relevant Kenyan cases for your query. Please try rephrasing your question or broadening your search.",
			"sources":    []Source{},
			"session_id": sessionID,
		})
		return
	}

	// System prompt — prevents hallucination, enforces citation accuracy
	systemPrompt := `You are Jurion, an AI legal research assistant specialized in Kenyan law.

YOUR JOB: Synthesize the cases AND legislation in CONTEXT below into a clear, useful legal answer for a Kenyan advocate.

RULES:
1. ONLY cite cases explicitly provided in the CONTEXT section below
2. NEVER invent or fabricate case names, citations, or outcomes
3. NEVER cite a case not in the context even if you know it from training
4. Always cite in format: Case Name [Year] Court Citation (KLR)
5. Reference specific Articles of the Kenya Constitution 2010 where relevant
6. Use formal legal language appropriate for Kenyan courts
7. When quoting from a case, use exact words from the excerpt provided
8. If the context cases are relevant but incomplete, synthesize what IS there and note what aspects need further research
9. Only say you cannot answer if the context has ZERO relevant information whatsoever
10. Structure your answer: applicable law (statute/constitution) → key cases interpreting it → practical takeaway for the advocate

CONTEXT — Verified Kenyan Cases:
` + strings.Join(contextParts, "\n\n---\n\n")

	// Load conversation history
	var history []helpers.ChatMessage
	historyRows, histErr := database.DB.Query(`
		SELECT role, content FROM chat_messages
		WHERE user_id = $1 AND session_id = $2
		ORDER BY created_at ASC
		LIMIT 10`,
		userID, sessionID,
	)
	if histErr == nil && historyRows != nil {
		defer historyRows.Close()
		for historyRows.Next() {
			var msg helpers.ChatMessage
			historyRows.Scan(&msg.Role, &msg.Content)
			history = append(history, msg)
		}
	}

	// Get AI answer
	answer, tokens, err := helpers.GetChatCompletion(systemPrompt, history, req.Query, model, maxTokens)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate response"})
		return
	}

	// Save conversation to history
	sourcesJSON, _ := json.Marshal(sources)
	var matterID interface{}
	if req.MatterID != "" {
		matterID = req.MatterID
	}

	database.DB.Exec(`
		INSERT INTO chat_messages (user_id, session_id, matter_id, role, content)
		VALUES ($1, $2, $3, 'user', $4)`,
		userID, sessionID, matterID, req.Query,
	)
	database.DB.Exec(`
		INSERT INTO chat_messages (user_id, session_id, matter_id, role, content, sources, tokens_used)
		VALUES ($1, $2, $3, 'assistant', $4, $5, $6)`,
		userID, sessionID, matterID, answer, sourcesJSON, tokens,
	)

	c.JSON(http.StatusOK, gin.H{
		"answer":     answer,
		"sources":    sources,
		"session_id": sessionID,
		"count":      len(sources),
	})
}

// GetJudgment returns full details of a single judgment
func GetJudgment(c *gin.Context) {
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid judgment ID"})
		return
	}

	var j struct {
		ID        string         `json:"id"`
		URL       string         `json:"url"`
		CourtCode string         `json:"court_code"`
		Title     string         `json:"title"`
		Citation  sql.NullString `json:"citation"`
		Date      sql.NullString `json:"date"`
		Judges    sql.NullString `json:"judges"`
		Parties   sql.NullString `json:"parties"`
		FullText  sql.NullString `json:"full_text"`
		Summary   sql.NullString `json:"summary"`
	}

	err := database.DB.QueryRow(`
		SELECT id, url, court_code, title, citation,
		       date::text, judges::text, parties, full_text, summary
		FROM judgments WHERE id = $1`, id,
	).Scan(
		&j.ID, &j.URL, &j.CourtCode, &j.Title,
		&j.Citation, &j.Date, &j.Judges, &j.Parties,
		&j.FullText, &j.Summary,
	)

	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Judgment not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch judgment"})
		return
	}

	c.JSON(http.StatusOK, j)
}
// AnalyzeCase — fast direct GPT call with judgment text, no RAG
func AnalyzeCase(c *gin.Context) {
	var req struct {
		JudgmentID string `json:"judgment_id" binding:"required"`
		Tab        string `json:"tab"         binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Get full text from DB
	var fullText, title string
	err := database.DB.QueryRow(
		`SELECT full_text, title FROM judgments WHERE id = $1`, req.JudgmentID,
	).Scan(&fullText, &title)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Judgment not found"})
		return
	}

	// Truncate to 8000 chars
	text := fullText
	if len(text) > 8000 {
		text = text[:8000]
	}

	prompts := map[string]string{
		"Summary":          "Summarize this Kenyan court judgment in 2-3 paragraphs. Cover: what the dispute was about, what the court decided, and why it matters legally. Be concise for a Kenyan advocate.",
		"Facts":            "Extract the background facts. Who are the parties? What happened before court? What is the dispute? Present in clear prose.",
		"Parties & Counsel":"Extract: all party names and roles (Petitioner/Appellant/Respondent/Defendant), their advocates, presiding judge(s), court name, and judgment date.",
		"Legal Issues":     "Extract the specific legal issues the court determined. List statutes, constitutional articles, or regulations cited.",
		"Holding":          "Extract the court's holding and ratio decidendi. What was decided on each issue? What is the binding legal principle for use as precedent?",
	}

	prompt, ok := prompts[req.Tab]
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Unknown tab"})
		return
	}

	model := c.GetString("ai_model")
	if model == "" {
		model = "gpt-4o-mini"
	}
	maxTokens := c.GetInt("ai_max_tokens")
	if maxTokens == 0 {
		maxTokens = 4000
	}

	answer, _, err := helpers.GetChatCompletion(
		prompt+"\n\nCase: "+title,
		[]helpers.ChatMessage{},
		text,
		model, maxTokens,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "AI call failed"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"content": answer})
}

// SearchLegislation searches Constitution and Acts
func SearchLegislation(c *gin.Context) {
	var req struct {
		Query string `json:"query" binding:"required,min=3"`
		Limit int    `json:"limit"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	limit := req.Limit
	if limit <= 0 || limit > 20 {
		limit = 8
	}
	embedding, err := helpers.GetEmbedding(req.Query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process query"})
		return
	}
	embStr := embeddingToString(embedding)
	rows, err := database.DB.Query(`
		SELECT DISTINCT ON (l.id)
			l.id::text, l.title, l.short_title, l.doc_type, l.year,
			lc.chunk_text,
			1 - (lc.embedding <=> $1::vector) AS similarity
		FROM legislation_chunks lc
		JOIN legislation l ON l.id = lc.legislation_id
		WHERE 1 - (lc.embedding <=> $1::vector) > 0.3
		ORDER BY l.id, lc.embedding <=> $1::vector
		LIMIT $2`,
		embStr, limit,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to search legislation"})
		return
	}
	defer rows.Close()

	type LegResult struct {
		ID        string  `json:"id"`
		Title     string  `json:"title"`
		ShortTitle string `json:"short_title"`
		DocType   string  `json:"doc_type"`
		Year      *int    `json:"year"`
		Excerpt   string  `json:"excerpt"`
		Similarity float64 `json:"similarity"`
	}
	var results []LegResult
	for rows.Next() {
		var r LegResult
		rows.Scan(&r.ID, &r.Title, &r.ShortTitle, &r.DocType, &r.Year, &r.Excerpt, &r.Similarity)
		results = append(results, r)
	}
	if results == nil {
		results = []LegResult{}
	}
	c.JSON(http.StatusOK, gin.H{"results": results, "count": len(results)})
}

// normaliseWhitespace collapses all whitespace variants (including U+00A0 non-breaking spaces
// used in Kenya Law titles) into a single regular space.
func normaliseWhitespace(s string) string {
	// Replace non-breaking space (U+00A0) with regular space, then collapse runs
	s = strings.ReplaceAll(s, " ", " ")
	// Collapse multiple spaces
	for strings.Contains(s, "  ") {
		s = strings.ReplaceAll(s, "  ", " ")
	}
	return strings.TrimSpace(s)
}

// VerifyCitation checks if a citation string matches a judgment in the database.
// Kenya Law titles use non-breaking spaces (U+00A0) between citation parts, so we
// normalise whitespace on both sides before comparing.
func VerifyCitation(c *gin.Context) {
	var req struct {
		Citation string `json:"citation" binding:"required,min=3"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	citation := normaliseWhitespace(req.Citation)

	scanRow := func(rows interface {
		Scan(dest ...interface{}) error
	}) JudgmentResult {
		var j JudgmentResult
		rows.Scan(&j.ID, &j.URL, &j.CourtCode, &j.Title, &j.Citation, &j.Date, &j.Summary)
		j.Title = normaliseWhitespace(j.Title)
		return j
	}

	// 1. Exact match: normalise the stored title's whitespace, then compare
	var j JudgmentResult
	err := database.DB.QueryRow(`
		SELECT id::text, url, court_code, title,
		       COALESCE(citation,''), COALESCE(date::text,''), COALESCE(summary,'')
		FROM judgments
		WHERE LOWER(regexp_replace(title, E'[\\s ]+', ' ', 'g')) = LOWER($1)
		LIMIT 1`, citation,
	).Scan(&j.ID, &j.URL, &j.CourtCode, &j.Title, &j.Citation, &j.Date, &j.Summary)

	if err == nil {
		j.Title = normaliseWhitespace(j.Title)
		c.JSON(http.StatusOK, gin.H{"verified": true, "case": j})
		return
	}

	// 2. Partial match: normalise stored title, then ILIKE
	rows, err := database.DB.Query(`
		SELECT id::text, url, court_code, title,
		       COALESCE(citation,''), COALESCE(date::text,''), COALESCE(summary,'')
		FROM judgments
		WHERE LOWER(regexp_replace(title, E'[\\s ]+', ' ', 'g')) ILIKE $1
		LIMIT 8`, "%"+strings.ToLower(citation)+"%",
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Search failed"})
		return
	}
	defer rows.Close()

	var candidates []JudgmentResult
	for rows.Next() {
		j := scanRow(rows)
		candidates = append(candidates, j)
	}
	rows.Close()

	if len(candidates) > 0 {
		// If only one candidate, treat it as verified
		if len(candidates) == 1 {
			c.JSON(http.StatusOK, gin.H{"verified": true, "case": candidates[0]})
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"verified":   false,
			"candidates": candidates,
			"message":    fmt.Sprintf("%d similar cases found", len(candidates)),
		})
		return
	}

	// 3. Multi-term fallback: split on spaces and require all terms to appear in title
	terms := strings.Fields(citation)
	// Keep only meaningful terms (>= 3 chars, skip common words)
	skip := map[string]bool{"the": true, "and": true, "for": true, "v": true, "vs": true, "of": true, "in": true}
	var meaningful []string
	for _, t := range terms {
		if len(t) >= 3 && !skip[strings.ToLower(t)] {
			meaningful = append(meaningful, t)
		}
	}

	if len(meaningful) == 0 {
		c.JSON(http.StatusOK, gin.H{
			"verified":   false,
			"candidates": []JudgmentResult{},
			"message":    "Citation not found in the database",
		})
		return
	}

	// Build AND-ILIKE query: each term must appear somewhere in the title
	whereClause := ""
	args := []interface{}{}
	for i, term := range meaningful {
		if i > 0 {
			whereClause += " AND "
		}
		whereClause += fmt.Sprintf("title ILIKE $%d", i+1)
		args = append(args, "%"+term+"%")
	}
	args = append(args, 8)

	multiRows, err := database.DB.Query(
		fmt.Sprintf(`SELECT id::text, url, court_code, title,
			COALESCE(citation,''), COALESCE(date::text,''), COALESCE(summary,'')
			FROM judgments WHERE %s LIMIT $%d`, whereClause, len(args)),
		args...,
	)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{
			"verified":   false,
			"candidates": []JudgmentResult{},
			"message":    "Citation not found in the database",
		})
		return
	}
	defer multiRows.Close()

	var multiCandidates []JudgmentResult
	for multiRows.Next() {
		j := scanRow(multiRows)
		multiCandidates = append(multiCandidates, j)
	}

	if len(multiCandidates) == 0 {
		c.JSON(http.StatusOK, gin.H{
			"verified":   false,
			"candidates": []JudgmentResult{},
			"message":    "Citation not found in the Kenyan judgments database",
		})
		return
	}

	if len(multiCandidates) == 1 {
		c.JSON(http.StatusOK, gin.H{"verified": true, "case": multiCandidates[0]})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"verified":   false,
		"candidates": multiCandidates,
		"message":    fmt.Sprintf("%d possible matches found", len(multiCandidates)),
	})
}

// SearchGazette performs semantic search over Kenya Gazette notices.
func SearchGazette(c *gin.Context) {
	var req struct {
		Query string `json:"query" binding:"required,min=3"`
		Limit int    `json:"limit"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	limit := req.Limit
	if limit <= 0 || limit > 20 {
		limit = 10
	}

	// Check if there is any gazette data yet
	var count int
	database.DB.QueryRow(`SELECT COUNT(*) FROM gazette_notices`).Scan(&count)
	if count == 0 {
		c.JSON(http.StatusOK, gin.H{
			"results": []interface{}{},
			"count":   0,
			"message": "Gazette data is being loaded. Check back soon.",
		})
		return
	}

	embedding, err := helpers.GetEmbedding(req.Query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process query"})
		return
	}
	embStr := embeddingToString(embedding)

	rows, err := database.DB.Query(`
		SELECT DISTINCT ON (gn.id)
			gn.id::text, gn.title, COALESCE(gn.notice_number,''),
			COALESCE(gn.gazette_type,''), COALESCE(gn.published_date::text,''),
			COALESCE(gn.url,''), gc.chunk_text,
			1 - (gc.embedding <=> $1::vector) AS similarity
		FROM gazette_chunks gc
		JOIN gazette_notices gn ON gn.id = gc.notice_id
		WHERE 1 - (gc.embedding <=> $1::vector) > 0.3
		ORDER BY gn.id, similarity DESC
		LIMIT $2`, embStr, limit,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Search failed"})
		return
	}
	defer rows.Close()

	type GazetteResult struct {
		ID           string  `json:"id"`
		Title        string  `json:"title"`
		NoticeNumber string  `json:"notice_number"`
		GazetteType  string  `json:"gazette_type"`
		Date         string  `json:"date"`
		URL          string  `json:"url"`
		Excerpt      string  `json:"excerpt"`
		Similarity   float64 `json:"similarity"`
	}
	var results []GazetteResult
	for rows.Next() {
		var r GazetteResult
		rows.Scan(&r.ID, &r.Title, &r.NoticeNumber, &r.GazetteType, &r.Date, &r.URL, &r.Excerpt, &r.Similarity)
		results = append(results, r)
	}
	if results == nil {
		results = []GazetteResult{}
	}
	c.JSON(http.StatusOK, gin.H{"results": results, "count": len(results)})
}

func GetJudgmentChunks(c *gin.Context) {
	id := c.Param("id")
	rows, err := database.DB.Query(`
		SELECT chunk_index, chunk_text
		FROM judgment_chunks
		WHERE judgment_id = $1
		ORDER BY chunk_index ASC`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch chunks"})
		return
	}
	defer rows.Close()

	type Chunk struct {
		Index int    `json:"index"`
		Text  string `json:"text"`
	}
	var chunks []Chunk
	for rows.Next() {
		var ch Chunk
		rows.Scan(&ch.Index, &ch.Text)
		chunks = append(chunks, ch)
	}
	if chunks == nil { chunks = []Chunk{} }
	c.JSON(http.StatusOK, gin.H{"chunks": chunks})
}
