package handlers

import (
	"database/sql"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
)

type CreateClientRequest struct {
	FullName    string `json:"full_name"    binding:"required,min=2"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	IDNumber    string `json:"id_number" binding:"required"`
	Address     string `json:"address"`
	County      string `json:"county"`
	ClientType  string `json:"client_type"`
	CompanyName string `json:"company_name"`
	KRAPin      string `json:"kra_pin"`
	Notes       string `json:"notes"`
}

type UpdateClientRequest struct {
	FullName    string `json:"full_name"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	IDNumber    string `json:"id_number" binding:"required"`
	Address     string `json:"address"`
	County      string `json:"county"`
	ClientType  string `json:"client_type"`
	CompanyName string `json:"company_name"`
	KRAPin      string `json:"kra_pin"`
	Notes       string `json:"notes"`
	IsActive    *bool  `json:"is_active"`
}

type ClientRow struct {
	ID          string         `json:"id"`
	UserID      string         `json:"user_id"`
	FullName    string         `json:"full_name"`
	Email       NullString `json:"email"`
	Phone       NullString `json:"phone"`
	IDNumber    NullString `json:"id_number"`
	Address     NullString `json:"address"`
	County      NullString `json:"county"`
	ClientType  NullString `json:"client_type"`
	CompanyName NullString `json:"company_name"`
	KRAPin      NullString `json:"kra_pin"`
	Notes       NullString `json:"notes"`
	IsActive    bool           `json:"is_active"`
	PortalAccess bool          `json:"portal_access"`
	CreatedAt   time.Time      `json:"created_at"`
	// aggregates
	MatterCount  int    `json:"matter_count"`
	UnpaidAmount string `json:"unpaid_amount"`
}

// ListClients returns all clients for the logged-in user
func ListClients(c *gin.Context) {
	userID, _ := c.Get("user_id")

	rows, err := database.DB.Query(`
		SELECT
			cl.id, cl.user_id, cl.full_name, cl.email, cl.phone, cl.id_number,
			cl.address, cl.county, cl.client_type, cl.company_name, cl.kra_pin,
			cl.notes, cl.is_active, cl.portal_access, cl.created_at,
			COUNT(DISTINCT m.id) AS matter_count,
			COALESCE(SUM(i.total_amount - i.amount_paid) FILTER (WHERE i.status NOT IN ('paid','cancelled')), 0)::text AS unpaid_amount
		FROM clients cl
		LEFT JOIN matters m  ON m.client_id = cl.id
		LEFT JOIN invoices i ON i.client_id = cl.id
		WHERE cl.user_id = $1
		GROUP BY cl.id
		ORDER BY cl.created_at DESC`,
		userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch clients"})
		return
	}
	defer rows.Close()

	var clients []ClientRow
	for rows.Next() {
		var cl ClientRow
		rows.Scan(
			&cl.ID, &cl.UserID, &cl.FullName, &cl.Email, &cl.Phone, &cl.IDNumber,
			&cl.Address, &cl.County, &cl.ClientType, &cl.CompanyName, &cl.KRAPin,
			&cl.Notes, &cl.IsActive, &cl.PortalAccess, &cl.CreatedAt,
			&cl.MatterCount, &cl.UnpaidAmount,
		)
		clients = append(clients, cl)
	}
	if clients == nil {
		clients = []ClientRow{}
	}
	c.JSON(http.StatusOK, gin.H{"clients": clients, "count": len(clients)})
}

// GetClient returns a single client by ID
func GetClient(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid client ID"})
		return
	}

	var cl ClientRow
	err := database.DB.QueryRow(`
		SELECT
			cl.id, cl.user_id, cl.full_name, cl.email, cl.phone, cl.id_number,
			cl.address, cl.county, cl.client_type, cl.company_name, cl.kra_pin,
			cl.notes, cl.is_active, cl.portal_access, cl.created_at,
			COUNT(DISTINCT m.id) AS matter_count,
			COALESCE(SUM(i.total_amount - i.amount_paid) FILTER (WHERE i.status NOT IN ('paid','cancelled')), 0)::text AS unpaid_amount
		FROM clients cl
		LEFT JOIN matters m  ON m.client_id = cl.id
		LEFT JOIN invoices i ON i.client_id = cl.id
		WHERE cl.id = $1 AND cl.user_id = $2
		GROUP BY cl.id`,
		id, userID,
	).Scan(
		&cl.ID, &cl.UserID, &cl.FullName, &cl.Email, &cl.Phone, &cl.IDNumber,
		&cl.Address, &cl.County, &cl.ClientType, &cl.CompanyName, &cl.KRAPin,
		&cl.Notes, &cl.IsActive, &cl.PortalAccess, &cl.CreatedAt,
		&cl.MatterCount, &cl.UnpaidAmount,
	)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Client not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch client"})
		return
	}
	c.JSON(http.StatusOK, cl)
}

// CreateClient creates a new client
func CreateClient(c *gin.Context) {
	userID, _ := c.Get("user_id")
	var req CreateClientRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	clientType := req.ClientType
	if clientType == "" {
		clientType = "individual"
	}

	var id string
	err := database.DB.QueryRow(`
		INSERT INTO clients (user_id, full_name, email, phone, id_number, address, county, client_type, company_name, kra_pin, notes)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
		RETURNING id`,
		userID, req.FullName, nullStr(req.Email), nullStr(req.Phone), nullStr(req.IDNumber),
		nullStr(req.Address), nullStr(req.County), clientType,
		nullStr(req.CompanyName), nullStr(req.KRAPin), nullStr(req.Notes),
	).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create client"})
		return
	}

	database.DB.Exec(`INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address) VALUES ($1,'create','clients',$2,$3)`,
		userID, id, c.ClientIP())

	c.JSON(http.StatusCreated, gin.H{"id": id, "message": "Client created"})
}

// UpdateClient updates an existing client
func UpdateClient(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid client ID"})
		return
	}

	var req UpdateClientRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	res, err := database.DB.Exec(`
		UPDATE clients SET
			full_name    = COALESCE(NULLIF($1,''), full_name),
			email        = COALESCE(NULLIF($2,''), email),
			phone        = COALESCE(NULLIF($3,''), phone),
			id_number    = COALESCE(NULLIF($4,''), id_number),
			address      = COALESCE(NULLIF($5,''), address),
			county       = COALESCE(NULLIF($6,''), county),
			company_name = COALESCE(NULLIF($7,''), company_name),
			kra_pin      = COALESCE(NULLIF($8,''), kra_pin),
			notes        = COALESCE(NULLIF($9,''), notes),
			updated_at   = NOW()
		WHERE id = $10 AND user_id = $11`,
		req.FullName, req.Email, req.Phone, req.IDNumber, req.Address,
		req.County, req.CompanyName, req.KRAPin, req.Notes, id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update client"})
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Client not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Client updated"})
}

// helper

// GET /clients/lookup?id_number=xxx
func LookupClientByID(c *gin.Context) {
	userID, _ := c.Get("user_id")
	idNumber := c.Query("id_number")
	if idNumber == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id_number is required"})
		return
	}

	var client ClientRow
	err := database.DB.QueryRow(`
		SELECT 
			c.id, c.user_id, c.full_name, c.email, c.phone, c.id_number,
			c.address, c.county, c.client_type, c.company_name, c.kra_pin,
			c.notes, c.is_active, c.portal_access, c.created_at,
			COUNT(DISTINCT m.id) AS matter_count,
			COALESCE(SUM(i.total_amount - i.amount_paid) FILTER (WHERE i.status != 'paid'), 0) AS unpaid_amount
		FROM clients c
		LEFT JOIN matters m ON m.client_id = c.id
		LEFT JOIN invoices i ON i.client_id = c.id
		WHERE c.user_id = $1 AND c.id_number = $2
		GROUP BY c.id
	`, userID, idNumber).Scan(
		&client.ID, &client.UserID, &client.FullName, &client.Email, &client.Phone,
		&client.IDNumber, &client.Address, &client.County, &client.ClientType,
		&client.CompanyName, &client.KRAPin, &client.Notes, &client.IsActive,
		&client.PortalAccess, &client.CreatedAt, &client.MatterCount, &client.UnpaidAmount,
	)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Client not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Lookup failed: " + err.Error()})
		return
	}

	// Get client's matters
	rows, _ := database.DB.Query(`
		SELECT id, title, status, matter_type, created_at
		FROM matters WHERE client_id = $1 AND user_id = $2
		ORDER BY created_at DESC
	`, client.ID, userID)
	defer rows.Close()

	type MatterSummary struct {
		ID         string    `json:"id"`
		Title      string    `json:"title"`
		Status     string    `json:"status"`
		MatterType string    `json:"matter_type"`
		CreatedAt  time.Time `json:"created_at"`
	}
	var matters []MatterSummary
	for rows.Next() {
		var m MatterSummary
		var mt sql.NullString
		rows.Scan(&m.ID, &m.Title, &m.Status, &mt, &m.CreatedAt)
		m.MatterType = mt.String
		matters = append(matters, m)
	}
	if matters == nil {
		matters = []MatterSummary{}
	}

	c.JSON(http.StatusOK, gin.H{"client": client, "matters": matters})
}
