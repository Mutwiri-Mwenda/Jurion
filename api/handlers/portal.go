package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
	"golang.org/x/crypto/bcrypt"
)

// ── Client Portal Auth ────────────────────────────────────────────────────

func PortalLogin(c *gin.Context) {
	var req struct {
		Email    string `json:"email" binding:"required"`
		Password string `json:"password" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var clientID, hash string
	var advocateID string
	err := database.DB.QueryRow(`
		SELECT id, portal_password, user_id FROM clients
		WHERE portal_email = $1 AND portal_access = true`, req.Email,
	).Scan(&clientID, &hash, &advocateID)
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
	database.DB.Exec(`UPDATE clients SET portal_token=$1, portal_token_expires=$2 WHERE id=$3`,
		token, expires, clientID)

	c.JSON(http.StatusOK, gin.H{"token": token, "client_id": clientID})
}

func PortalInvite(c *gin.Context) {
	userID   := c.MustGet("user_id")
	clientID := c.Param("id")

	var req struct {
		Email    string `json:"email" binding:"required"`
		Password string `json:"password" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Verify client belongs to advocate
	var count int
	database.DB.QueryRow(`SELECT COUNT(*) FROM clients WHERE id=$1 AND user_id=$2`, clientID, userID).Scan(&count)
	if count == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Client not found"})
		return
	}

	hash, _ := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	_, err := database.DB.Exec(`
		UPDATE clients SET portal_access=true, portal_email=$1, portal_password=$2 WHERE id=$3`,
		req.Email, string(hash), clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to set up portal access"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Portal access granted"})
}

// ── Portal middleware ─────────────────────────────────────────────────────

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

// ── Portal endpoints ──────────────────────────────────────────────────────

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
		SELECT id::text, title, matter_number, status, matter_type,
		       COALESCE(description,''), created_at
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
	if matters == nil { matters = []Matter{} }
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
	if invoices == nil { invoices = []Invoice{} }
	c.JSON(http.StatusOK, gin.H{"invoices": invoices})
}

func PortalDocuments(c *gin.Context) {
	clientID   := c.MustGet("client_id")
	advocateID := c.MustGet("advocate_id")
	rows, err := database.DB.Query(`
		SELECT d.id::text, d.name, d.file_size, d.file_type, d.uploaded_at,
		       COALESCE(m.title,'') as matter_title
		FROM documents d
		LEFT JOIN matters m ON m.id = d.matter_id
		WHERE d.user_id=$1
		AND (m.client_id=$2 OR d.matter_id IS NULL)
		AND COALESCE(d.shared_with_client, false) = true
		ORDER BY d.uploaded_at DESC`, advocateID, clientID)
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
		UploadedAt  time.Time `json:"uploaded_at"`
		MatterTitle string    `json:"matter_title"`
	}
	var docs []Doc
	for rows.Next() {
		var d Doc
		rows.Scan(&d.ID, &d.Name, &d.FileSize, &d.FileType, &d.UploadedAt, &d.MatterTitle)
		docs = append(docs, d)
	}
	if docs == nil { docs = []Doc{} }
	c.JSON(http.StatusOK, gin.H{"documents": docs})
}

func PortalEvents(c *gin.Context) {
	clientID := c.MustGet("client_id")
	rows, err := database.DB.Query(`
		SELECT e.id::text, e.title, e.event_date, e.event_type, COALESCE(e.court,''),
		       COALESCE(m.title,'') as matter_title
		FROM calendar_events e
		LEFT JOIN matters m ON m.id = e.matter_id
		WHERE m.client_id=$1
		AND e.event_date >= NOW()
		ORDER BY e.event_date ASC
		LIMIT 20`, clientID)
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
	if events == nil { events = []Event{} }
	c.JSON(http.StatusOK, gin.H{"events": events})
}

func PortalMessages(c *gin.Context) {
	clientID   := c.MustGet("client_id")
	advocateID := c.MustGet("advocate_id")

	// Mark advocate messages as read
	database.DB.Exec(`UPDATE client_messages SET read=true
		WHERE client_id=$1 AND sender='advocate'`, clientID)

	rows, err := database.DB.Query(`
		SELECT id::text, sender, message, read, created_at
		FROM client_messages WHERE client_id=$1 AND user_id=$2
		ORDER BY created_at ASC`, clientID, advocateID)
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
	if messages == nil { messages = []Message{} }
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

// Advocate sends message to client
func AdvocateSendMessage(c *gin.Context) {
	userID   := c.MustGet("user_id")
	clientID := c.Param("id")
	var req struct {
		Message string `json:"message" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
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
	userID   := c.MustGet("user_id")
	clientID := c.Param("id")

	// Mark client messages as read
	database.DB.Exec(`UPDATE client_messages SET read=true
		WHERE client_id=$1 AND user_id=$2 AND sender='client'`, clientID, userID)

	rows, _ := database.DB.Query(`
		SELECT id::text, sender, message, read, created_at
		FROM client_messages WHERE client_id=$1 AND user_id=$2
		ORDER BY created_at ASC`, clientID, userID)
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
	if messages == nil { messages = []Message{} }
	c.JSON(http.StatusOK, gin.H{"messages": messages})
}
