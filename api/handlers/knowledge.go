package handlers

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
)

// SearchKnowledge performs semantic search over the firm's own uploaded documents.
func SearchKnowledge(c *gin.Context) {
	var req struct {
		Query    string `json:"query" binding:"required,min=3"`
		MatterID string `json:"matter_id"`
		Limit    int    `json:"limit"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	userID, _ := c.Get("user_id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	limit := req.Limit
	if limit <= 0 || limit > 20 {
		limit = 10
	}

	embedding, err := helpers.GetEmbedding(req.Query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process query"})
		return
	}
	embStr := embeddingToString(embedding)

	// Search within firm docs if firm exists, otherwise personal docs only
	var query string
	var args []interface{}
	if firmIDStr != "" {
		query = `
			SELECT DISTINCT ON (d.id)
				d.id::text, d.name, COALESCE(d.matter_id::text,''),
				dc.chunk_text,
				1 - (dc.embedding <=> $1::vector) AS similarity
			FROM document_chunks dc
			JOIN documents d ON d.id = dc.document_id
			WHERE dc.firm_id = $2
			  AND 1 - (dc.embedding <=> $1::vector) > 0.25
			ORDER BY d.id, similarity DESC
			LIMIT $3`
		args = []interface{}{embStr, firmIDStr, limit}
	} else {
		query = `
			SELECT DISTINCT ON (d.id)
				d.id::text, d.name, COALESCE(d.matter_id::text,''),
				dc.chunk_text,
				1 - (dc.embedding <=> $1::vector) AS similarity
			FROM document_chunks dc
			JOIN documents d ON d.id = dc.document_id
			WHERE dc.user_id = $2
			  AND 1 - (dc.embedding <=> $1::vector) > 0.25
			ORDER BY d.id, similarity DESC
			LIMIT $3`
		args = []interface{}{embStr, userID, limit}
	}

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Search failed"})
		return
	}
	defer rows.Close()

	type KnowledgeResult struct {
		DocumentID string  `json:"document_id"`
		Name       string  `json:"name"`
		MatterID   string  `json:"matter_id"`
		Excerpt    string  `json:"excerpt"`
		Similarity float64 `json:"similarity"`
	}

	var results []KnowledgeResult
	for rows.Next() {
		var r KnowledgeResult
		rows.Scan(&r.DocumentID, &r.Name, &r.MatterID, &r.Excerpt, &r.Similarity)
		results = append(results, r)
	}
	if results == nil {
		results = []KnowledgeResult{}
	}

	c.JSON(http.StatusOK, gin.H{"results": results, "count": len(results)})
}

// KnowledgeChat answers questions using RAG over the firm's own documents.
func KnowledgeChat(c *gin.Context) {
	var req struct {
		Query    string `json:"query" binding:"required,min=3"`
		MatterID string `json:"matter_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	userID, _ := c.Get("user_id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	model := c.GetString("ai_model")
	if model == "" {
		model = "gpt-4o-mini"
	}
	maxTokens := c.GetInt("ai_max_tokens")
	if maxTokens == 0 {
		maxTokens = 3000
	}

	embedding, err := helpers.GetEmbedding(req.Query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process query"})
		return
	}
	embStr := embeddingToString(embedding)

	// Retrieve top 6 most relevant chunks from firm documents
	var query string
	var args []interface{}
	if firmIDStr != "" {
		query = `
			SELECT d.id::text, d.name, dc.chunk_text,
			       1 - (dc.embedding <=> $1::vector) AS similarity
			FROM document_chunks dc
			JOIN documents d ON d.id = dc.document_id
			WHERE dc.firm_id = $2
			ORDER BY dc.embedding <=> $1::vector
			LIMIT 6`
		args = []interface{}{embStr, firmIDStr}
	} else {
		query = `
			SELECT d.id::text, d.name, dc.chunk_text,
			       1 - (dc.embedding <=> $1::vector) AS similarity
			FROM document_chunks dc
			JOIN documents d ON d.id = dc.document_id
			WHERE dc.user_id = $2
			ORDER BY dc.embedding <=> $1::vector
			LIMIT 6`
		args = []interface{}{embStr, userID}
	}

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to retrieve documents"})
		return
	}
	defer rows.Close()

	type Source struct {
		DocumentID string  `json:"document_id"`
		Name       string  `json:"name"`
		Similarity float64 `json:"similarity"`
	}
	var sources []Source
	var contextParts []string

	for rows.Next() {
		var s Source
		var chunkText string
		rows.Scan(&s.DocumentID, &s.Name, &chunkText, &s.Similarity)
		sources = append(sources, s)
		contextParts = append(contextParts, fmt.Sprintf("DOCUMENT: %s\n\nEXCERPT:\n%s", s.Name, chunkText))
	}

	if len(sources) == 0 {
		c.JSON(http.StatusOK, gin.H{
			"answer":  "No relevant documents found in your knowledge base. Upload documents to start searching your firm's files.",
			"sources": []Source{},
		})
		return
	}

	systemPrompt := `You are a legal assistant helping a Kenyan advocate search their firm's own documents.

YOUR JOB: Answer the advocate's question using ONLY the document excerpts provided below.

RULES:
1. Only use information from the provided document excerpts
2. Always cite the document name when referencing it (e.g., "According to [Document Name]...")
3. If the excerpts don't fully answer the question, say so and note what is available
4. Use clear, professional legal language
5. Do not add information beyond what is in the excerpts

FIRM DOCUMENTS CONTEXT:
` + strings.Join(contextParts, "\n\n---\n\n")

	answer, _, err := helpers.GetChatCompletion(systemPrompt, []helpers.ChatMessage{}, req.Query, model, maxTokens)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate response"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"answer":  answer,
		"sources": sources,
	})
}

// ReindexDocument re-processes and re-embeds a specific document.
// Useful when a document was uploaded before indexing was available.
func ReindexDocument(c *gin.Context) {
	userID, _ := c.Get("user_id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)
	docID := c.Param("id")

	var fileURL, mimeType string
	err := database.DB.QueryRow(`
		SELECT file_url, COALESCE(file_type,'') FROM documents
		WHERE id = $1 AND user_id = $2`, docID, userID,
	).Scan(&fileURL, &mimeType)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Document not found"})
		return
	}

	filePath := UPLOAD_DIR + "/" + fileURL
	userIDStr := fmt.Sprintf("%v", userID)
	go indexDocumentInBackground(docID, filePath, mimeType, userIDStr, firmIDStr)

	c.JSON(http.StatusOK, gin.H{"message": "Reindexing started"})
}
