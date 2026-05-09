package handlers

import (
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
)

const UPLOAD_DIR = "../uploads"

func init() {
	os.MkdirAll(UPLOAD_DIR, 0755)
}

// extractTextFromFile extracts plain text from a file for embedding.
// Reuses the same approach as tabular_review.go.
func extractTextFromFile(filePath, mimeType string) string {
	ext := strings.ToLower(filepath.Ext(filePath))
	switch ext {
	case ".pdf":
		out, err := exec.Command("pdftotext", "-layout", filePath, "-").Output()
		if err == nil {
			return strings.TrimSpace(string(out))
		}
	case ".txt", ".md":
		b, err := os.ReadFile(filePath)
		if err == nil {
			return strings.TrimSpace(string(b))
		}
	case ".docx":
		script := `
import sys
try:
    import docx
    doc = docx.Document(sys.argv[1])
    print('\n'.join(p.text for p in doc.paragraphs))
except Exception as e:
    print('', end='')
`
		out, err := exec.Command("python3", "-c", script, filePath).Output()
		if err == nil {
			return strings.TrimSpace(string(out))
		}
	}
	return ""
}

// chunkText splits text into overlapping chunks of ~800 chars each.
func chunkText(text string, chunkSize, overlap int) []string {
	if len(text) == 0 {
		return nil
	}
	var chunks []string
	start := 0
	for start < len(text) {
		end := start + chunkSize
		if end > len(text) {
			end = len(text)
		}
		chunks = append(chunks, text[start:end])
		if end == len(text) {
			break
		}
		start += chunkSize - overlap
	}
	return chunks
}

// indexDocumentInBackground extracts text from the uploaded file, chunks it,
// embeds each chunk, and stores in document_chunks for knowledge base search.
func indexDocumentInBackground(docID, filePath, mimeType, userID, firmID string) {
	text := extractTextFromFile(filePath, mimeType)
	if text == "" {
		return
	}

	chunks := chunkText(text, 800, 100)

	// Delete any existing chunks for this document (re-index safe)
	database.DB.Exec(`DELETE FROM document_chunks WHERE document_id = $1`, docID)

	for i, chunk := range chunks {
		emb, err := helpers.GetEmbedding(chunk)
		if err != nil {
			log.Printf("embedding chunk %d for doc %s: %v", i, docID, err)
			continue
		}
		embStr := embeddingToString(emb)
		var fID interface{}
		if firmID != "" {
			fID = firmID
		}
		database.DB.Exec(`
			INSERT INTO document_chunks (document_id, user_id, firm_id, chunk_index, chunk_text, embedding)
			VALUES ($1, $2, $3, $4, $5, $6::vector)`,
			docID, userID, fID, i, chunk, embStr,
		)
	}
	log.Printf("indexed %d chunks for document %s", len(chunks), docID)
}

func ListDocuments(c *gin.Context) {
	userID   := c.MustGet("user_id")
	matterID := c.Query("matter_id")

	query := `SELECT id::text, COALESCE(matter_id::text,''), file_url, name, COALESCE(file_size,0), COALESCE(file_type,'application/octet-stream'), uploaded_at
		FROM documents WHERE user_id = $1`
	args := []interface{}{userID}
	if matterID != "" {
		query += ` AND matter_id = $2`
		args = append(args, matterID)
	}
	query += ` ORDER BY uploaded_at DESC`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	type Document struct {
		ID           string `json:"id"`
		MatterID     string `json:"matter_id"`
		Filename     string `json:"filename"`
		OriginalName string `json:"original_name"`
		FileSize     int64  `json:"file_size"`
		MimeType     string `json:"mime_type"`
		CreatedAt    string `json:"created_at"`
	}
	var docs []Document
	for rows.Next() {
		var d Document
		var createdAt interface{}
		rows.Scan(&d.ID, &d.MatterID, &d.Filename, &d.OriginalName, &d.FileSize, &d.MimeType, &createdAt)
		if createdAt != nil {
			d.CreatedAt = fmt.Sprintf("%v", createdAt)
		}
		docs = append(docs, d)
	}
	if docs == nil { docs = []Document{} }
	c.JSON(http.StatusOK, gin.H{"documents": docs})
}

func UploadDocument(c *gin.Context) {
	userID   := c.MustGet("user_id")
	matterID := c.PostForm("matter_id")

	file, header, err := c.Request.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No file uploaded"})
		return
	}
	defer file.Close()

	// Max 50MB
	if header.Size > 50*1024*1024 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "File too large (max 50MB)"})
		return
	}

	// Generate unique filename
	ext      := filepath.Ext(header.Filename)
	filename := fmt.Sprintf("%s%s", uuid.New().String(), ext)
	path     := filepath.Join(UPLOAD_DIR, filename)

	dst, err := os.Create(path)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save file"})
		return
	}
	defer dst.Close()
	io.Copy(dst, file)

	// Detect mime type
	mimeType := header.Header.Get("Content-Type")
	if mimeType == "" { mimeType = "application/octet-stream" }

	var id string
	err = database.DB.QueryRow(`
		INSERT INTO documents (user_id, matter_id, file_url, name, file_size, file_type)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		userID, nullStr(matterID), filename, header.Filename, header.Size, mimeType,
	).Scan(&id)
	if err != nil {
		os.Remove(path)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save document"})
		return
	}

	// Resolve firm_id for knowledge base scoping
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)
	userIDStr := fmt.Sprintf("%v", userID)

	// Index in background — non-blocking
	go indexDocumentInBackground(id, path, mimeType, userIDStr, firmIDStr)

	c.JSON(http.StatusOK, gin.H{"id": id, "filename": filename, "original_name": header.Filename})
}

func DownloadDocument(c *gin.Context) {
	userID := c.MustGet("user_id")
	id     := c.Param("id")

	var filename, originalName, mimeType string
	err := database.DB.QueryRow(`
		SELECT file_url, name, COALESCE(file_type,'application/octet-stream') FROM documents
		WHERE id = $1 AND user_id = $2`, id, userID,
	).Scan(&filename, &originalName, &mimeType)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Document not found"})
		return
	}

	path := filepath.Join(UPLOAD_DIR, filename)
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, originalName))
	c.Header("Content-Type", mimeType)
	c.File(path)
}

func DeleteDocument(c *gin.Context) {
	userID := c.MustGet("user_id")
	id     := c.Param("id")

	var filename string
	err := database.DB.QueryRow(`
		DELETE FROM documents WHERE id = $1 AND user_id = $2 RETURNING file_url`,
		id, userID,
	).Scan(&filename)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Document not found"})
		return
	}

	os.Remove(filepath.Join(UPLOAD_DIR, filename))
	c.JSON(http.StatusOK, gin.H{"message": "Document deleted"})
}
