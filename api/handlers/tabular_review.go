package handlers

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
)

// ── Types ────────────────────────────────────────────────────────────────────

type TabularReview struct {
	ID        string    `json:"id"`
	UserID    string    `json:"user_id"`
	Title     string    `json:"title"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type TabularReviewDocument struct {
	ID        string    `json:"id"`
	ReviewID  string    `json:"review_id"`
	Name      string    `json:"name"`
	FileURL   string    `json:"file_url"`
	FileType  string    `json:"file_type"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"created_at"`
}

type TabularReviewColumn struct {
	ID       string `json:"id"`
	ReviewID string `json:"review_id"`
	Name     string `json:"name"`
	Prompt   string `json:"prompt"`
	Position int    `json:"position"`
}

type TabularReviewCell struct {
	ID         string `json:"id"`
	DocumentID string `json:"document_id"`
	ColumnID   string `json:"column_id"`
	Value      string `json:"value"`
	Citation   string `json:"citation"`
	Status     string `json:"status"`
}

type TabularReviewFull struct {
	TabularReview
	Documents []TabularReviewDocument `json:"documents"`
	Columns   []TabularReviewColumn   `json:"columns"`
	Cells     []TabularReviewCell     `json:"cells"`
}

// ── Handlers ─────────────────────────────────────────────────────────────────

// POST /tabular-reviews
func CreateTabularReview(c *gin.Context) {
	userID, _ := c.Get("user_id")

	var req struct {
		Title string `json:"title" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Title is required"})
		return
	}

	var review TabularReview
	err := database.DB.QueryRow(`
		INSERT INTO tabular_reviews (user_id, title)
		VALUES ($1, $2)
		RETURNING id, user_id, title, status, created_at, updated_at`,
		userID, req.Title,
	).Scan(&review.ID, &review.UserID, &review.Title, &review.Status, &review.CreatedAt, &review.UpdatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create review"})
		return
	}

	c.JSON(http.StatusCreated, review)
}

// GET /tabular-reviews
func ListTabularReviews(c *gin.Context) {
	userID, _ := c.Get("user_id")

	rows, err := database.DB.Query(`
		SELECT id, user_id, title, status, created_at, updated_at
		FROM tabular_reviews
		WHERE user_id = $1
		ORDER BY created_at DESC`, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch reviews"})
		return
	}
	defer rows.Close()

	var reviews []TabularReview
	for rows.Next() {
		var r TabularReview
		rows.Scan(&r.ID, &r.UserID, &r.Title, &r.Status, &r.CreatedAt, &r.UpdatedAt)
		reviews = append(reviews, r)
	}
	if reviews == nil {
		reviews = []TabularReview{}
	}
	c.JSON(http.StatusOK, gin.H{"reviews": reviews})
}

// GET /tabular-reviews/:id
func GetTabularReview(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid review ID"})
		return
	}

	var full TabularReviewFull

	// Review
	err := database.DB.QueryRow(`
		SELECT id, user_id, title, status, created_at, updated_at
		FROM tabular_reviews
		WHERE id = $1 AND user_id = $2`, id, userID,
	).Scan(&full.ID, &full.UserID, &full.Title, &full.Status, &full.CreatedAt, &full.UpdatedAt)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Review not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch review"})
		return
	}

	// Documents
	docRows, _ := database.DB.Query(`
		SELECT id, review_id, name, file_url, file_type, status, created_at
		FROM tabular_review_documents
		WHERE review_id = $1 AND user_id = $2
		ORDER BY created_at ASC`, id, userID)
	defer docRows.Close()
	for docRows.Next() {
		var d TabularReviewDocument
		docRows.Scan(&d.ID, &d.ReviewID, &d.Name, &d.FileURL, &d.FileType, &d.Status, &d.CreatedAt)
		full.Documents = append(full.Documents, d)
	}
	if full.Documents == nil {
		full.Documents = []TabularReviewDocument{}
	}

	// Columns
	colRows, _ := database.DB.Query(`
		SELECT id, review_id, name, prompt, position
		FROM tabular_review_columns
		WHERE review_id = $1 AND user_id = $2
		ORDER BY position ASC`, id, userID)
	defer colRows.Close()
	for colRows.Next() {
		var col TabularReviewColumn
		colRows.Scan(&col.ID, &col.ReviewID, &col.Name, &col.Prompt, &col.Position)
		full.Columns = append(full.Columns, col)
	}
	if full.Columns == nil {
		full.Columns = []TabularReviewColumn{}
	}

	// Cells
	cellRows, _ := database.DB.Query(`
		SELECT id, document_id, column_id, COALESCE(value,''), COALESCE(citation,''), status
		FROM tabular_review_cells
		WHERE review_id = $1 AND user_id = $2`, id, userID)
	defer cellRows.Close()
	for cellRows.Next() {
		var cell TabularReviewCell
		cellRows.Scan(&cell.ID, &cell.DocumentID, &cell.ColumnID, &cell.Value, &cell.Citation, &cell.Status)
		full.Cells = append(full.Cells, cell)
	}
	if full.Cells == nil {
		full.Cells = []TabularReviewCell{}
	}

	c.JSON(http.StatusOK, full)
}

// DELETE /tabular-reviews/:id
func DeleteTabularReview(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	res, err := database.DB.Exec(`DELETE FROM tabular_reviews WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to delete review"})
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Review not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Review deleted"})
}

// POST /tabular-reviews/:id/documents  (multipart upload)
func UploadTabularReviewDocument(c *gin.Context) {
	userID, _ := c.Get("user_id")
	reviewID := c.Param("id")

	// Verify review belongs to user
	var exists bool
	database.DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM tabular_reviews WHERE id=$1 AND user_id=$2)`,
		reviewID, userID).Scan(&exists)
	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"error": "Review not found"})
		return
	}

	form, err := c.MultipartForm()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid form data"})
		return
	}

	files := form.File["documents"]
	if len(files) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No documents provided"})
		return
	}

	var uploaded []TabularReviewDocument

	for _, fh := range files {
		doc, err := processAndStoreDocument(fh, reviewID, fmt.Sprintf("%v", userID))
		if err != nil {
			log.Printf("Failed to process %s: %v", fh.Filename, err)
			continue
		}
		uploaded = append(uploaded, *doc)
	}

	if uploaded == nil {
		uploaded = []TabularReviewDocument{}
	}

	c.JSON(http.StatusCreated, gin.H{"documents": uploaded})
}

// processAndStoreDocument handles file storage + text extraction
func processAndStoreDocument(fh *multipart.FileHeader, reviewID, userID string) (*TabularReviewDocument, error) {
	file, err := fh.Open()
	if err != nil {
		return nil, err
	}
	defer file.Close()

	data, err := io.ReadAll(file)
	if err != nil {
		return nil, err
	}

	ext := strings.ToLower(filepath.Ext(fh.Filename))
	fileType := detectFileType(ext)

	// Save to uploads dir (reuse your existing upload path)
	uploadDir := os.Getenv("UPLOAD_DIR")
	if uploadDir == "" {
		uploadDir = "./uploads"
	}
	os.MkdirAll(uploadDir, 0755)

	fileName := fmt.Sprintf("tr_%s_%s%s", reviewID[:8], uuid.New().String()[:8], ext)
	filePath := filepath.Join(uploadDir, fileName)
	if err := os.WriteFile(filePath, data, 0644); err != nil {
		return nil, err
	}

	// Extract text based on file type
	extractedText, err := extractText(data, fileType, filePath)
	if err != nil {
		log.Printf("Text extraction failed for %s: %v", fh.Filename, err)
		extractedText = "" // store anyway, mark as failed
	}

	status := "ready"
	if extractedText == "" {
		status = "failed"
	}

	var doc TabularReviewDocument
	err = database.DB.QueryRow(`
		INSERT INTO tabular_review_documents
			(review_id, user_id, name, file_url, file_type, extracted_text, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, review_id, name, file_url, file_type, status, created_at`,
		reviewID, userID, fh.Filename, filePath, fileType, extractedText, status,
	).Scan(&doc.ID, &doc.ReviewID, &doc.Name, &doc.FileURL, &doc.FileType, &doc.Status, &doc.CreatedAt)
	if err != nil {
		return nil, err
	}

	return &doc, nil
}

func detectFileType(ext string) string {
	switch ext {
	case ".pdf":
		return "pdf"
	case ".docx", ".doc":
		return "docx"
	case ".png", ".jpg", ".jpeg", ".tiff", ".bmp":
		return "image"
	default:
		return "unknown"
	}
}

// extractText routes to the correct extractor
func extractText(data []byte, fileType, filePath string) (string, error) {
	switch fileType {
	case "pdf":
		return extractPDFText(filePath)
	case "docx":
		return extractDOCXText(filePath)
	case "image":
		return extractImageTextOCR(filePath)
	default:
		return "", fmt.Errorf("unsupported file type")
	}
}

// extractPDFText uses pdftotext (poppler) — fast and accurate
func extractPDFText(filePath string) (string, error) {
	out, err := exec.Command("pdftotext", "-layout", filePath, "-").Output()
	if err != nil {
		// fallback: try strings command for basic extraction
		out, err = exec.Command("strings", filePath).Output()
		if err != nil {
			return "", err
		}
	}
	return strings.TrimSpace(string(out)), nil
}

// extractDOCXText uses docx2txt or python-docx via python
func extractDOCXText(filePath string) (string, error) {
	// Try python-docx first
	script := fmt.Sprintf(`
import docx
doc = docx.Document('%s')
print('\n'.join([p.text for p in doc.paragraphs]))
`, filePath)
	out, err := exec.Command("python3", "-c", script).Output()
	if err != nil {
		// fallback: unzip and read word/document.xml
		out, err = exec.Command("sh", "-c",
			fmt.Sprintf("unzip -p '%s' word/document.xml | sed 's/<[^>]*>//g'", filePath)).Output()
		if err != nil {
			return "", err
		}
	}
	return strings.TrimSpace(string(out)), nil
}

// extractImageTextOCR uses tesseract
func extractImageTextOCR(filePath string) (string, error) {
	out, err := exec.Command("tesseract", filePath, "stdout", "-l", "eng").Output()
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(out)), nil
}

// POST /tabular-reviews/:id/columns
func AddTabularReviewColumn(c *gin.Context) {
	userID, _ := c.Get("user_id")
	reviewID := c.Param("id")

	var req struct {
		Name     string `json:"name" binding:"required"`
		Prompt   string `json:"prompt" binding:"required"`
		Position int    `json:"position"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Name and prompt are required"})
		return
	}

	// Verify ownership
	var exists bool
	database.DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM tabular_reviews WHERE id=$1 AND user_id=$2)`,
		reviewID, userID).Scan(&exists)
	if !exists {
		c.JSON(http.StatusNotFound, gin.H{"error": "Review not found"})
		return
	}

	var col TabularReviewColumn
	err := database.DB.QueryRow(`
		INSERT INTO tabular_review_columns (review_id, user_id, name, prompt, position)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, review_id, name, prompt, position`,
		reviewID, userID, req.Name, req.Prompt, req.Position,
	).Scan(&col.ID, &col.ReviewID, &col.Name, &col.Prompt, &col.Position)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to add column"})
		return
	}

	c.JSON(http.StatusCreated, col)
}

// DELETE /tabular-reviews/:id/columns/:col_id
func DeleteTabularReviewColumn(c *gin.Context) {
	userID, _ := c.Get("user_id")
	colID := c.Param("col_id")
	database.DB.Exec(`DELETE FROM tabular_review_columns WHERE id=$1 AND user_id=$2`, colID, userID)
	c.JSON(http.StatusOK, gin.H{"message": "Column deleted"})
}

// POST /tabular-reviews/:id/extract  — triggers AI extraction for all docs × columns
func ExtractTabularReview(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")

	// Mark as processing
	database.DB.Exec(`UPDATE tabular_reviews SET status='processing', updated_at=NOW() WHERE id=$1 AND user_id=$2`, id, userID)

	// Load documents
	docRows, err := database.DB.Query(`
		SELECT id, extracted_text FROM tabular_review_documents
		WHERE review_id=$1 AND user_id=$2 AND status='ready'`, id, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load documents"})
		return
	}
	defer docRows.Close()

	type docEntry struct {
		ID   string
		Text string
	}
	var docs []docEntry
	for docRows.Next() {
		var d docEntry
		docRows.Scan(&d.ID, &d.Text)
		docs = append(docs, d)
	}

	// Load columns
	colRows, err := database.DB.Query(`
		SELECT id, name, prompt FROM tabular_review_columns
		WHERE review_id=$1 AND user_id=$2 ORDER BY position ASC`, id, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to load columns"})
		return
	}
	defer colRows.Close()

	type colEntry struct {
		ID     string
		Name   string
		Prompt string
	}
	var cols []colEntry
	for colRows.Next() {
		var col colEntry
		colRows.Scan(&col.ID, &col.Name, &col.Prompt)
		cols = append(cols, col)
	}

	if len(docs) == 0 || len(cols) == 0 {
		database.DB.Exec(`UPDATE tabular_reviews SET status='draft', updated_at=NOW() WHERE id=$1`, id)
		c.JSON(http.StatusBadRequest, gin.H{"error": "Need at least one document and one column"})
		return
	}

	// Run extraction async
	go func() {
		userIDStr := fmt.Sprintf("%v", userID)
		for _, doc := range docs {
			for _, col := range cols {
				// Upsert cell as processing
				var cellID string
				database.DB.QueryRow(`
					INSERT INTO tabular_review_cells (review_id, document_id, column_id, user_id, status)
					VALUES ($1,$2,$3,$4,'processing')
					ON CONFLICT (document_id, column_id) DO UPDATE SET status='processing'
					RETURNING id`, id, doc.ID, col.ID, userIDStr,
				).Scan(&cellID)

				value, citation, err := extractCellWithAI(doc.Text, col.Name, col.Prompt)
				if err != nil {
					database.DB.Exec(`
						UPDATE tabular_review_cells SET status='failed', value='' WHERE id=$1`, cellID)
					continue
				}

				database.DB.Exec(`
					UPDATE tabular_review_cells
					SET value=$1, citation=$2, status='done'
					WHERE id=$3`, value, citation, cellID)
			}
		}
		database.DB.Exec(`UPDATE tabular_reviews SET status='complete', updated_at=NOW() WHERE id=$1`, id)
	}()

	c.JSON(http.StatusAccepted, gin.H{"message": "Extraction started", "status": "processing"})
}

// extractCellWithAI calls Claude API to extract a single cell value
func extractCellWithAI(docText, columnName, columnPrompt string) (string, string, error) {
	apiKey := os.Getenv("ANTHROPIC_API_KEY")
	if apiKey == "" {
		return "", "", fmt.Errorf("ANTHROPIC_API_KEY not set")
	}

	// Truncate doc text to fit context (keep first 12k chars)
	text := docText
	if len(text) > 12000 {
		text = text[:12000] + "\n...[truncated]"
	}

	prompt := fmt.Sprintf(`You are a legal document analyst. Extract the following from the document below.

EXTRACTION TASK: %s
INSTRUCTION: %s

DOCUMENT:
%s

Respond in this exact JSON format only, no other text:
{
  "value": "the extracted value, or 'Not found' if not present",
  "citation": "the exact quote from the document that supports this value, or empty string if not found"
}`, columnName, columnPrompt, text)

	reqBody, _ := json.Marshal(map[string]interface{}{
		"model":      "claude-opus-4-5",
		"max_tokens": 500,
		"messages": []map[string]string{
			{"role": "user", "content": prompt},
		},
	})

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, "POST", "https://api.anthropic.com/v1/messages", bytes.NewReader(reqBody))
	if err != nil {
		return "", "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-api-key", apiKey)
	req.Header.Set("anthropic-version", "2023-06-01")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", "", err
	}
	defer resp.Body.Close()

	var apiResp struct {
		Content []struct {
			Text string `json:"text"`
		} `json:"content"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&apiResp); err != nil {
		return "", "", err
	}
	if len(apiResp.Content) == 0 {
		return "", "", fmt.Errorf("empty response from AI")
	}

	var result struct {
		Value    string `json:"value"`
		Citation string `json:"citation"`
	}
	rawText := strings.TrimSpace(apiResp.Content[0].Text)
	// Strip markdown code fences if present
	rawText = strings.TrimPrefix(rawText, "```json")
	rawText = strings.TrimPrefix(rawText, "```")
	rawText = strings.TrimSuffix(rawText, "```")
	rawText = strings.TrimSpace(rawText)

	if err := json.Unmarshal([]byte(rawText), &result); err != nil {
		return rawText, "", nil // return raw if JSON parse fails
	}

	return result.Value, result.Citation, nil
}

// GET /tabular-reviews/:id/status  — poll extraction progress
func GetTabularReviewStatus(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")

	var status string
	database.DB.QueryRow(`SELECT status FROM tabular_reviews WHERE id=$1 AND user_id=$2`, id, userID).Scan(&status)

	var total, done, failed int
	database.DB.QueryRow(`SELECT COUNT(*) FROM tabular_review_cells WHERE review_id=$1`, id).Scan(&total)
	database.DB.QueryRow(`SELECT COUNT(*) FROM tabular_review_cells WHERE review_id=$1 AND status='done'`, id).Scan(&done)
	database.DB.QueryRow(`SELECT COUNT(*) FROM tabular_review_cells WHERE review_id=$1 AND status='failed'`, id).Scan(&failed)

	c.JSON(http.StatusOK, gin.H{
		"status": status,
		"total":  total,
		"done":   done,
		"failed": failed,
	})
}