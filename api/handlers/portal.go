package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/config"
	"github.com/lsk/api/database"
	"golang.org/x/crypto/bcrypt"
)

// ── Auth ──────────────────────────────────────────────────────────────────

func PortalLogin(c *gin.Context) {
	var req struct {
		Email    string `json:"email"    binding:"required"`
		Password string `json:"password" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var clientID, hash string
	err := database.DB.QueryRow(`
		SELECT id, portal_password FROM clients
		WHERE portal_email = $1 AND portal_access = true AND portal_invite_token IS NULL`,
		req.Email,
	).Scan(&clientID, &hash)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid email or password"})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid email or password"})
		return
	}

	token := uuid.New().String()
	expires := time.Now().Add(24 * time.Hour)
	database.DB.Exec(`
		UPDATE clients SET portal_token=$1, portal_token_expires=$2, portal_last_login=NOW()
		WHERE id=$3`, token, expires, clientID)

	c.JSON(http.StatusOK, gin.H{"token": token, "client_id": clientID})
}

// PortalInvite generates a token-based invite link for a client.
func PortalInvite(c *gin.Context) {
	userID    := c.MustGet("user_id")
	clientID  := c.Param("id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	var req struct {
		Email string `json:"email" binding:"required,email"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var count int
	if firmIDStr != "" {
		database.DB.QueryRow(`
			SELECT COUNT(*) FROM clients c
			JOIN users u ON u.id = c.user_id
			WHERE c.id=$1 AND (u.firm_id=$2 OR c.user_id=$3)`,
			clientID, firmIDStr, userID,
		).Scan(&count)
	} else {
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM clients WHERE id=$1 AND user_id=$2`, clientID, userID,
		).Scan(&count)
	}
	if count == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Client not found"})
		return
	}

	b := make([]byte, 24)
	rand.Read(b)
	token   := hex.EncodeToString(b)
	expires := time.Now().Add(72 * time.Hour)

	_, err := database.DB.Exec(`
		UPDATE clients SET
			portal_email         = $1,
			portal_access        = true,
			portal_invite_token  = $2,
			portal_invite_expires= $3
		WHERE id = $4`, req.Email, token, expires, clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate invite"})
		return
	}

	inviteURL := fmt.Sprintf("%s/portal/join?token=%s", config.App.FrontendURL, token)
	c.JSON(http.StatusOK, gin.H{"invite_url": inviteURL, "expires_at": expires})
}

// GetPortalInviteInfo returns client + firm info for the join page pre-fill.
func GetPortalInviteInfo(c *gin.Context) {
	token := c.Query("token")
	if token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Token required"})
		return
	}

	var clientName, email, firmName string
	var expires time.Time
	err := database.DB.QueryRow(`
		SELECT c.full_name, COALESCE(c.portal_email,''),
		       COALESCE(f.name, u.full_name || '''s Firm'),
		       c.portal_invite_expires
		FROM clients c
		JOIN users u ON u.id = c.user_id
		LEFT JOIN firms f ON f.id = u.firm_id
		WHERE c.portal_invite_token = $1`, token,
	).Scan(&clientName, &email, &firmName, &expires)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Invalid or expired invite link"})
		return
	}
	if time.Now().After(expires) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invite link has expired"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"client_name": clientName,
		"email":       email,
		"firm_name":   firmName,
	})
}

// PortalActivate lets the client set their password from the invite link.
func PortalActivate(c *gin.Context) {
	var req struct {
		Token    string `json:"token"    binding:"required"`
		Password string `json:"password" binding:"required,min=8"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var clientID string
	var expires time.Time
	err := database.DB.QueryRow(`
		SELECT id, portal_invite_expires FROM clients
		WHERE portal_invite_token = $1`, req.Token,
	).Scan(&clientID, &expires)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid or expired invite link"})
		return
	}
	if time.Now().After(expires) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invite link has expired"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process password"})
		return
	}

	sessionToken := uuid.New().String()
	tokenExpires := time.Now().Add(24 * time.Hour)
	_, err = database.DB.Exec(`
		UPDATE clients SET
			portal_password      = $1,
			portal_invite_token  = NULL,
			portal_invite_expires= NULL,
			portal_token         = $2,
			portal_token_expires = $3,
			portal_last_login    = NOW()
		WHERE id = $4`, string(hash), sessionToken, tokenExpires, clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to activate portal"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"token": sessionToken, "client_id": clientID})
}

// ── Middleware ────────────────────────────────────────────────────────────

func PortalAuthRequired() gin.HandlerFunc {
	return func(c *gin.Context) {
		token := c.GetHeader("X-Portal-Token")
		if token == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Portal token required"})
			c.Abort()
			return
		}
		var clientID, advocateID string
		var expires time.Time
		err := database.DB.QueryRow(`
			SELECT id, user_id, portal_token_expires FROM clients
			WHERE portal_token = $1`, token,
		).Scan(&clientID, &advocateID, &expires)
		if err != nil || time.Now().After(expires) {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid or expired token"})
			c.Abort()
			return
		}
		c.Set("client_id", clientID)
		c.Set("advocate_id", advocateID)
		c.Next()
	}
}

// ── Client-facing portal endpoints ────────────────────────────────────────

func PortalMe(c *gin.Context) {
	clientID := c.MustGet("client_id")
	var client struct {
		ID          string     `json:"id"`
		FullName    string     `json:"full_name"`
		Email       NullString `json:"email"`
		Phone       NullString `json:"phone"`
		CompanyName NullString `json:"company_name"`
		ClientType  NullString `json:"client_type"`
	}
	database.DB.QueryRow(`
		SELECT id::text, full_name, email, phone, company_name, client_type
		FROM clients WHERE id=$1`, clientID,
	).Scan(&client.ID, &client.FullName, &client.Email, &client.Phone, &client.CompanyName, &client.ClientType)
	c.JSON(http.StatusOK, client)
}

func PortalMatters(c *gin.Context) {
	clientID := c.MustGet("client_id")
	rows, err := database.DB.Query(`
		SELECT id::text, title, COALESCE(case_number,''), status,
		       COALESCE(matter_type,''), COALESCE(description,''), created_at
		FROM matters WHERE client_id=$1 ORDER BY created_at DESC`, clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch matters"})
		return
	}
	defer rows.Close()
	type Matter struct {
		ID           string    `json:"id"`
		Title        string    `json:"title"`
		MatterNumber string    `json:"matter_number"`
		Status       string    `json:"status"`
		MatterType   string    `json:"matter_type"`
		Description  string    `json:"description"`
		CreatedAt    time.Time `json:"created_at"`
	}
	var matters []Matter
	for rows.Next() {
		var m Matter
		rows.Scan(&m.ID, &m.Title, &m.MatterNumber, &m.Status, &m.MatterType, &m.Description, &m.CreatedAt)
		matters = append(matters, m)
	}
	if matters == nil {
		matters = []Matter{}
	}
	c.JSON(http.StatusOK, gin.H{"matters": matters})
}

func PortalInvoices(c *gin.Context) {
	clientID := c.MustGet("client_id")
	rows, err := database.DB.Query(`
		SELECT id::text, invoice_number, total_amount, amount_paid,
		       status, due_date, created_at
		FROM invoices WHERE client_id=$1 ORDER BY created_at DESC`, clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch invoices"})
		return
	}
	defer rows.Close()
	type Invoice struct {
		ID            string     `json:"id"`
		InvoiceNumber NullString `json:"invoice_number"`
		TotalAmount   float64    `json:"total_amount"`
		AmountPaid    float64    `json:"amount_paid"`
		Status        string     `json:"status"`
		DueDate       NullString `json:"due_date"`
		CreatedAt     time.Time  `json:"created_at"`
	}
	var invoices []Invoice
	for rows.Next() {
		var i Invoice
		rows.Scan(&i.ID, &i.InvoiceNumber, &i.TotalAmount, &i.AmountPaid, &i.Status, &i.DueDate, &i.CreatedAt)
		invoices = append(invoices, i)
	}
	if invoices == nil {
		invoices = []Invoice{}
	}
	c.JSON(http.StatusOK, gin.H{"invoices": invoices})
}

// PortalDocuments returns both firm-shared docs and client-uploaded docs.
func PortalDocuments(c *gin.Context) {
	clientID   := c.MustGet("client_id")
	advocateID := c.MustGet("advocate_id")

	type Doc struct {
		ID          string    `json:"id"`
		Name        string    `json:"name"`
		FileSize    int64     `json:"file_size"`
		FileType    string    `json:"file_type"`
		UploadedAt  time.Time `json:"uploaded_at"`
		MatterTitle string    `json:"matter_title"`
		Source      string    `json:"source"` // "firm" or "client"
	}
	var docs []Doc

	// Firm-shared documents
	sharedRows, _ := database.DB.Query(`
		SELECT d.id::text, d.name, COALESCE(d.file_size,0),
		       COALESCE(d.file_type,''), d.uploaded_at,
		       COALESCE(m.title,'')
		FROM documents d
		LEFT JOIN matters m ON m.id = d.matter_id
		WHERE d.user_id=$1
		  AND (m.client_id=$2 OR d.matter_id IS NULL)
		  AND COALESCE(d.shared_with_client,false)=true
		ORDER BY d.uploaded_at DESC`, advocateID, clientID)
	if sharedRows != nil {
		defer sharedRows.Close()
		for sharedRows.Next() {
			var d Doc
			d.Source = "firm"
			sharedRows.Scan(&d.ID, &d.Name, &d.FileSize, &d.FileType, &d.UploadedAt, &d.MatterTitle)
			docs = append(docs, d)
		}
	}

	// Client-uploaded documents
	clientRows, _ := database.DB.Query(`
		SELECT cd.id::text, cd.name, COALESCE(cd.file_size,0),
		       COALESCE(cd.file_type,''), cd.created_at,
		       COALESCE(m.title,'')
		FROM client_documents cd
		LEFT JOIN matters m ON m.id = cd.matter_id
		WHERE cd.client_id=$1
		ORDER BY cd.created_at DESC`, clientID)
	if clientRows != nil {
		defer clientRows.Close()
		for clientRows.Next() {
			var d Doc
			d.Source = "client"
			clientRows.Scan(&d.ID, &d.Name, &d.FileSize, &d.FileType, &d.UploadedAt, &d.MatterTitle)
			docs = append(docs, d)
		}
	}

	if docs == nil {
		docs = []Doc{}
	}
	c.JSON(http.StatusOK, gin.H{"documents": docs})
}

// PortalDownloadDocument serves firm-shared or client-uploaded documents to the client.
func PortalDownloadDocument(c *gin.Context) {
	clientID   := c.MustGet("client_id")
	advocateID := c.MustGet("advocate_id")
	docID      := c.Param("id")

	var filename, name, mimeType string

	// Try firm-shared doc
	err := database.DB.QueryRow(`
		SELECT d.file_url, d.name, COALESCE(d.file_type,'application/octet-stream')
		FROM documents d
		LEFT JOIN matters m ON m.id = d.matter_id
		WHERE d.id=$1 AND d.user_id=$2
		  AND (m.client_id=$3 OR d.matter_id IS NULL)
		  AND COALESCE(d.shared_with_client,false)=true`,
		docID, advocateID, clientID,
	).Scan(&filename, &name, &mimeType)

	if err != nil {
		// Try client-uploaded doc
		err = database.DB.QueryRow(`
			SELECT file_url, name, COALESCE(file_type,'application/octet-stream')
			FROM client_documents WHERE id=$1 AND client_id=$2`,
			docID, clientID,
		).Scan(&filename, &name, &mimeType)
		if err != nil {
			c.JSON(http.StatusNotFound, gin.H{"error": "Document not found"})
			return
		}
	}

	path := filepath.Join(UPLOAD_DIR, filename)
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, name))
	c.Header("Content-Type", mimeType)
	c.File(path)
}

// PortalUploadDocument lets a client upload a document visible to the firm.
func PortalUploadDocument(c *gin.Context) {
	clientID   := c.MustGet("client_id")
	advocateID := c.MustGet("advocate_id")

	file, header, err := c.Request.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No file uploaded"})
		return
	}
	defer file.Close()

	if header.Size > 50*1024*1024 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "File too large (max 50MB)"})
		return
	}

	ext      := filepath.Ext(header.Filename)
	filename := fmt.Sprintf("client_%s%s", uuid.New().String(), ext)
	path     := filepath.Join(UPLOAD_DIR, filename)

	dst, err := os.Create(path)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save file"})
		return
	}
	defer dst.Close()
	io.Copy(dst, file)

	mimeType := header.Header.Get("Content-Type")
	if mimeType == "" {
		mimeType = "application/octet-stream"
	}

	var id string
	err = database.DB.QueryRow(`
		INSERT INTO client_documents (client_id, user_id, name, file_url, file_size, file_type)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
		clientID, advocateID, header.Filename, filename, header.Size, mimeType,
	).Scan(&id)
	if err != nil {
		os.Remove(path)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save document"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"id": id, "name": header.Filename})
}

func PortalEvents(c *gin.Context) {
	clientID := c.MustGet("client_id")
	rows, err := database.DB.Query(`
		SELECT e.id::text, e.title, e.event_date, e.event_type, COALESCE(e.court,''),
		       COALESCE(m.title,'')
		FROM calendar_events e
		LEFT JOIN matters m ON m.id = e.matter_id
		WHERE m.client_id=$1 AND e.event_date >= NOW()
		ORDER BY e.event_date ASC LIMIT 20`, clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch events"})
		return
	}
	defer rows.Close()
	type Event struct {
		ID          string    `json:"id"`
		Title       string    `json:"title"`
		EventDate   time.Time `json:"event_date"`
		EventType   string    `json:"event_type"`
		Court       string    `json:"court"`
		MatterTitle string    `json:"matter_title"`
	}
	var events []Event
	for rows.Next() {
		var e Event
		rows.Scan(&e.ID, &e.Title, &e.EventDate, &e.EventType, &e.Court, &e.MatterTitle)
		events = append(events, e)
	}
	if events == nil {
		events = []Event{}
	}
	c.JSON(http.StatusOK, gin.H{"events": events})
}

func PortalMessages(c *gin.Context) {
	clientID := c.MustGet("client_id")

	database.DB.Exec(`
		UPDATE client_messages SET read=true
		WHERE client_id=$1 AND sender='advocate'`, clientID)

	rows, err := database.DB.Query(`
		SELECT id::text, sender, message, read, created_at
		FROM client_messages WHERE client_id=$1
		ORDER BY created_at ASC`, clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch messages"})
		return
	}
	defer rows.Close()
	type Message struct {
		ID        string    `json:"id"`
		Sender    string    `json:"sender"`
		Message   string    `json:"message"`
		Read      bool      `json:"read"`
		CreatedAt time.Time `json:"created_at"`
	}
	var messages []Message
	for rows.Next() {
		var m Message
		rows.Scan(&m.ID, &m.Sender, &m.Message, &m.Read, &m.CreatedAt)
		messages = append(messages, m)
	}
	if messages == nil {
		messages = []Message{}
	}
	c.JSON(http.StatusOK, gin.H{"messages": messages})
}

func PortalSendMessage(c *gin.Context) {
	clientID   := c.MustGet("client_id")
	advocateID := c.MustGet("advocate_id")
	var req struct {
		Message string `json:"message" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	_, err := database.DB.Exec(`
		INSERT INTO client_messages (client_id, user_id, sender, message)
		VALUES ($1, $2, 'client', $3)`, clientID, advocateID, req.Message)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to send message"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Sent"})
}

// ── Firm-side portal management ───────────────────────────────────────────

// ListPortalManagement returns all clients with their portal status and activity.
func ListPortalManagement(c *gin.Context) {
	userID := c.MustGet("user_id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	whereClause := `c.user_id = $1`
	args := []interface{}{userID}
	if firmIDStr != "" {
		whereClause = `c.user_id IN (SELECT id FROM users WHERE firm_id = $1)`
		args = []interface{}{firmIDStr}
	}

	rows, err := database.DB.Query(fmt.Sprintf(`
		SELECT
			c.id::text,
			c.full_name,
			COALESCE(c.portal_email,''),
			c.portal_access,
			c.portal_invite_token IS NOT NULL AS pending,
			c.portal_last_login,
			(SELECT COUNT(*) FROM client_messages cm
			 WHERE cm.client_id = c.id AND cm.sender = 'client' AND cm.read = false) AS unread,
			(SELECT COUNT(*) FROM client_documents cd WHERE cd.client_id = c.id) AS doc_count
		FROM clients c
		WHERE %s
		ORDER BY c.portal_access DESC, c.portal_last_login DESC NULLS LAST`,
		whereClause), args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch portal clients"})
		return
	}
	defer rows.Close()

	type PortalClient struct {
		ID          string     `json:"id"`
		FullName    string     `json:"full_name"`
		PortalEmail string     `json:"portal_email"`
		HasAccess   bool       `json:"portal_access"`
		Pending     bool       `json:"pending"`
		LastLogin   *time.Time `json:"last_login"`
		Unread      int        `json:"unread_messages"`
		DocCount    int        `json:"document_count"`
	}

	var clients []PortalClient
	activeCount, pendingCount := 0, 0
	for rows.Next() {
		var pc PortalClient
		rows.Scan(&pc.ID, &pc.FullName, &pc.PortalEmail, &pc.HasAccess,
			&pc.Pending, &pc.LastLogin, &pc.Unread, &pc.DocCount)
		clients = append(clients, pc)
		if pc.HasAccess && !pc.Pending {
			activeCount++
		} else if pc.Pending {
			pendingCount++
		}
	}
	if clients == nil {
		clients = []PortalClient{}
	}
	c.JSON(http.StatusOK, gin.H{
		"clients":       clients,
		"active_count":  activeCount,
		"pending_count": pendingCount,
	})
}

// ListClientUploads returns documents uploaded by clients (firm-side view).
func ListClientUploads(c *gin.Context) {
	userID := c.MustGet("user_id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	whereClause := `cd.user_id = $1`
	args := []interface{}{userID}
	if firmIDStr != "" {
		whereClause = `cd.user_id IN (SELECT id FROM users WHERE firm_id = $1)`
		args = []interface{}{firmIDStr}
	}

	rows, err := database.DB.Query(fmt.Sprintf(`
		SELECT cd.id::text, cd.name, COALESCE(cd.file_size,0),
		       COALESCE(cd.file_type,''), cd.created_at,
		       c.full_name, COALESCE(m.title,'')
		FROM client_documents cd
		JOIN clients c ON c.id = cd.client_id
		LEFT JOIN matters m ON m.id = cd.matter_id
		WHERE %s
		ORDER BY cd.created_at DESC`, whereClause), args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch documents"})
		return
	}
	defer rows.Close()

	type Doc struct {
		ID          string    `json:"id"`
		Name        string    `json:"name"`
		FileSize    int64     `json:"file_size"`
		FileType    string    `json:"file_type"`
		CreatedAt   time.Time `json:"created_at"`
		ClientName  string    `json:"client_name"`
		MatterTitle string    `json:"matter_title"`
	}
	var docs []Doc
	for rows.Next() {
		var d Doc
		rows.Scan(&d.ID, &d.Name, &d.FileSize, &d.FileType, &d.CreatedAt, &d.ClientName, &d.MatterTitle)
		docs = append(docs, d)
	}
	if docs == nil {
		docs = []Doc{}
	}
	c.JSON(http.StatusOK, gin.H{"documents": docs})
}

// PortalDownloadClientDoc lets the firm download a client-uploaded document.
func PortalDownloadClientDoc(c *gin.Context) {
	userID    := c.MustGet("user_id")
	docID     := c.Param("id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	var filename, name, mimeType string
	var err error
	if firmIDStr != "" {
		err = database.DB.QueryRow(`
			SELECT cd.file_url, cd.name, COALESCE(cd.file_type,'application/octet-stream')
			FROM client_documents cd
			JOIN clients c ON c.id = cd.client_id
			JOIN users u ON u.id = c.user_id
			WHERE cd.id = $1 AND (u.firm_id = $2 OR c.user_id = $3)`,
			docID, firmIDStr, userID,
		).Scan(&filename, &name, &mimeType)
	} else {
		err = database.DB.QueryRow(`
			SELECT cd.file_url, cd.name, COALESCE(cd.file_type,'application/octet-stream')
			FROM client_documents cd
			WHERE cd.id = $1 AND cd.user_id = $2`, docID, userID,
		).Scan(&filename, &name, &mimeType)
	}
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Document not found"})
		return
	}

	path := filepath.Join(UPLOAD_DIR, filename)
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, name))
	c.Header("Content-Type", mimeType)
	c.File(path)
}

// ── Advocate ↔ client messaging (advocate-side) ───────────────────────────

func AdvocateSendMessage(c *gin.Context) {
	userID    := c.MustGet("user_id")
	clientID  := c.Param("id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	var req struct {
		Message string `json:"message" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var count int
	if firmIDStr != "" {
		database.DB.QueryRow(`
			SELECT COUNT(*) FROM clients c JOIN users u ON u.id = c.user_id
			WHERE c.id=$1 AND (u.firm_id=$2 OR c.user_id=$3)`,
			clientID, firmIDStr, userID,
		).Scan(&count)
	} else {
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM clients WHERE id=$1 AND user_id=$2`, clientID, userID,
		).Scan(&count)
	}
	if count == 0 {
		c.JSON(http.StatusForbidden, gin.H{"error": "Client not found"})
		return
	}

	_, err := database.DB.Exec(`
		INSERT INTO client_messages (client_id, user_id, sender, message)
		VALUES ($1, $2, 'advocate', $3)`, clientID, userID, req.Message)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to send message"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Sent"})
}

func AdvocateGetMessages(c *gin.Context) {
	userID    := c.MustGet("user_id")
	clientID  := c.Param("id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	var count int
	if firmIDStr != "" {
		database.DB.QueryRow(`
			SELECT COUNT(*) FROM clients c JOIN users u ON u.id = c.user_id
			WHERE c.id=$1 AND (u.firm_id=$2 OR c.user_id=$3)`,
			clientID, firmIDStr, userID,
		).Scan(&count)
	} else {
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM clients WHERE id=$1 AND user_id=$2`, clientID, userID,
		).Scan(&count)
	}
	if count == 0 {
		c.JSON(http.StatusForbidden, gin.H{"error": "Client not found"})
		return
	}

	database.DB.Exec(`
		UPDATE client_messages SET read=true
		WHERE client_id=$1 AND sender='client'`, clientID)

	rows, _ := database.DB.Query(`
		SELECT id::text, sender, message, read, created_at
		FROM client_messages WHERE client_id=$1
		ORDER BY created_at ASC`, clientID)
	if rows != nil {
		defer rows.Close()
	}
	type Message struct {
		ID        string    `json:"id"`
		Sender    string    `json:"sender"`
		Message   string    `json:"message"`
		Read      bool      `json:"read"`
		CreatedAt time.Time `json:"created_at"`
	}
	var messages []Message
	if rows != nil {
		for rows.Next() {
			var m Message
			rows.Scan(&m.ID, &m.Sender, &m.Message, &m.Read, &m.CreatedAt)
			messages = append(messages, m)
		}
	}
	if messages == nil {
		messages = []Message{}
	}
	c.JSON(http.StatusOK, gin.H{"messages": messages})
}
