
package handlers

import (
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
)

type CreateMatterRequest struct {
	ClientID        string  `json:"client_id"`
	Title           string  `json:"title" binding:"required,min=2"`
	Description     string  `json:"description"`
	CaseNumber      string  `json:"case_number"`
	Court           string  `json:"court"`
	CourtStation    string  `json:"court_station"`
	MatterType      string  `json:"matter_type"`
	Status          string  `json:"status"`
	Priority        string  `json:"priority"`
	FilingDate      string  `json:"filing_date"`
	NextHearing     string  `json:"next_hearing"`
	OpposingParty   string  `json:"opposing_party"`
	OpposingCounsel string  `json:"opposing_counsel"`
	EstimatedValue  float64 `json:"estimated_value"`
	RetainerAmount  float64 `json:"retainer_amount"`
	IsLegalAid      bool    `json:"is_legal_aid"`
}

type MatterRow struct {
	ID              string         `json:"id"`
	UserID          string         `json:"user_id"`
	ClientID        NullString `json:"client_id"`
	ClientName      NullString `json:"client_name"`
	Title           string         `json:"title"`
	Description     NullString `json:"description"`
	CaseNumber      NullString `json:"case_number"`
	Court           NullString `json:"court"`
	CourtStation    NullString `json:"court_station"`
	MatterType      NullString `json:"matter_type"`
	Status          string         `json:"status"`
	Priority        NullString `json:"priority"`
	FilingDate      NullString `json:"filing_date"`
	NextHearing     NullString `json:"next_hearing"`
	OpposingParty   NullString `json:"opposing_party"`
	OpposingCounsel NullString `json:"opposing_counsel"`
	EstimatedValue  NullString `json:"estimated_value"`
	RetainerAmount  NullString `json:"retainer_amount"`
	IsLegalAid      bool           `json:"is_legal_aid"`
	CreatedAt       time.Time      `json:"created_at"`
}

func ListMatters(c *gin.Context) {
	userID, _ := c.Get("user_id")
	firmID, _  := c.Get("firm_id")
	firmRole, _ := c.Get("firm_role")
	status := c.Query("status")

	firmIDStr, _ := firmID.(string)
	firmRoleStr, _ := firmRole.(string)

	var query string
	var args []interface{}

	switch {
	case firmIDStr == "":
		// Solo user — existing behaviour
		query = `
			SELECT m.id, m.user_id, m.client_id, cl.full_name,
				m.title, m.description, m.case_number, m.court, m.court_station,
				m.matter_type, m.status, m.priority,
				m.filing_date::text, m.next_hearing::text,
				m.opposing_party, m.opposing_counsel,
				m.estimated_value::text, m.retainer_amount::text,
				m.is_legal_aid, m.created_at
			FROM matters m
			LEFT JOIN clients cl ON cl.id = m.client_id
			WHERE m.user_id = $1`
		args = []interface{}{userID}
	case firmRoleStr == "associate":
		// Associates see only their own or assigned matters
		query = `
			SELECT m.id, m.user_id, m.client_id, cl.full_name,
				m.title, m.description, m.case_number, m.court, m.court_station,
				m.matter_type, m.status, m.priority,
				m.filing_date::text, m.next_hearing::text,
				m.opposing_party, m.opposing_counsel,
				m.estimated_value::text, m.retainer_amount::text,
				m.is_legal_aid, m.created_at
			FROM matters m
			LEFT JOIN clients cl ON cl.id = m.client_id
			WHERE m.firm_id = $1 AND (m.user_id = $2 OR m.assigned_to = $2)`
		args = []interface{}{firmIDStr, userID}
	default:
		// Owner / senior_associate see all firm matters
		query = `
			SELECT m.id, m.user_id, m.client_id, cl.full_name,
				m.title, m.description, m.case_number, m.court, m.court_station,
				m.matter_type, m.status, m.priority,
				m.filing_date::text, m.next_hearing::text,
				m.opposing_party, m.opposing_counsel,
				m.estimated_value::text, m.retainer_amount::text,
				m.is_legal_aid, m.created_at
			FROM matters m
			LEFT JOIN clients cl ON cl.id = m.client_id
			WHERE m.firm_id = $1`
		args = []interface{}{firmIDStr}
	}

	if status != "" {
		args = append(args, status)
		query += fmt.Sprintf(` AND m.status = $%d`, len(args))
	}
	if clientID := c.Query("client_id"); clientID != "" {
		args = append(args, clientID)
		query += fmt.Sprintf(` AND m.client_id = $%d`, len(args))
	}
	query += ` ORDER BY m.created_at DESC`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch matters"})
		return
	}
	defer rows.Close()

	var matters []MatterRow
	for rows.Next() {
		var m MatterRow
		rows.Scan(
			&m.ID, &m.UserID, &m.ClientID, &m.ClientName,
			&m.Title, &m.Description, &m.CaseNumber, &m.Court, &m.CourtStation,
			&m.MatterType, &m.Status, &m.Priority,
			&m.FilingDate, &m.NextHearing,
			&m.OpposingParty, &m.OpposingCounsel,
			&m.EstimatedValue, &m.RetainerAmount,
			&m.IsLegalAid, &m.CreatedAt,
		)
		matters = append(matters, m)
	}
	if matters == nil {
		matters = []MatterRow{}
	}
	c.JSON(http.StatusOK, gin.H{"matters": matters, "count": len(matters)})
}

func GetMatter(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid matter ID"})
		return
	}

	var m MatterRow
	err := database.DB.QueryRow(`
		SELECT m.id, m.user_id, m.client_id, cl.full_name,
			m.title, m.description, m.case_number, m.court, m.court_station,
			m.matter_type, m.status, m.priority,
			m.filing_date::text, m.next_hearing::text,
			m.opposing_party, m.opposing_counsel,
			m.estimated_value::text, m.retainer_amount::text,
			m.is_legal_aid, m.created_at
		FROM matters m
		LEFT JOIN clients cl ON cl.id = m.client_id
		WHERE m.id = $1 AND m.user_id = $2`,
		id, userID,
	).Scan(
		&m.ID, &m.UserID, &m.ClientID, &m.ClientName,
		&m.Title, &m.Description, &m.CaseNumber, &m.Court, &m.CourtStation,
		&m.MatterType, &m.Status, &m.Priority,
		&m.FilingDate, &m.NextHearing,
		&m.OpposingParty, &m.OpposingCounsel,
		&m.EstimatedValue, &m.RetainerAmount,
		&m.IsLegalAid, &m.CreatedAt,
	)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Matter not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch matter"})
		return
	}
	c.JSON(http.StatusOK, m)
}

func CreateMatter(c *gin.Context) {
	userID, _ := c.Get("user_id")
	firmID, _  := c.Get("firm_id")
	var req CreateMatterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	status := req.Status
	if status == "" {
		status = "active"
	}
	priority := req.Priority
	if priority == "" {
		priority = "normal"
	}

	firmIDStr, _ := firmID.(string)

	var id string
	err := database.DB.QueryRow(`
		INSERT INTO matters (
			user_id, firm_id, client_id, title, description, case_number, court, court_station,
			matter_type, status, priority, filing_date, next_hearing,
			opposing_party, opposing_counsel, estimated_value, retainer_amount, is_legal_aid
		) VALUES (
			$1, NULLIF($2,'')::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11,
			NULLIF($12,'')::date, NULLIF($13,'')::date,
			$14, $15,
			NULLIF($16::text,'')::numeric, NULLIF($17::text,'')::numeric,
			$18
		) RETURNING id`,
		userID, firmIDStr, nullStr(req.ClientID), req.Title, nullStr(req.Description),
		nullStr(req.CaseNumber), nullStr(req.Court), nullStr(req.CourtStation),
		nullStr(req.MatterType), status, priority,
		req.FilingDate, req.NextHearing,
		nullStr(req.OpposingParty), nullStr(req.OpposingCounsel),
		nullFloat(req.EstimatedValue), nullFloat(req.RetainerAmount),
		req.IsLegalAid,
	).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create matter: " + err.Error()})
		return
	}

	database.DB.Exec(`INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address) VALUES ($1,'create','matters',$2,$3)`,
		userID, id, c.ClientIP())

	c.JSON(http.StatusCreated, gin.H{"id": id, "message": "Matter created"})
}


func UpdateMatter(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid matter ID"})
		return
	}

	var req struct {
		Status      string `json:"status"`
		Priority    string `json:"priority"`
		Title       string `json:"title"`
		Court       string `json:"court"`
		NextHearing string `json:"next_hearing"`
		Description string `json:"description"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	_, err := database.DB.Exec(`
		UPDATE matters SET
			status       = COALESCE(NULLIF($1,''), status),
			priority     = COALESCE(NULLIF($2,''), priority),
			title        = COALESCE(NULLIF($3,''), title),
			court        = COALESCE(NULLIF($4,''), court),
			next_hearing = COALESCE(NULLIF($5,'')::date, next_hearing),
			description  = COALESCE(NULLIF($6,''), description),
			updated_at   = NOW()
		WHERE id = $7 AND user_id = $8`,
		req.Status, req.Priority, req.Title, req.Court,
		req.NextHearing, req.Description, id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update matter"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Matter updated"})
}
// CloseMatter sets a matter status to closed
func CloseMatter(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid matter ID"})
		return
	}

	result, err := database.DB.Exec(
		`UPDATE matters SET status = 'closed', updated_at = NOW()
		 WHERE id = $1 AND user_id = $2 AND status != 'closed'`,
		id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to close matter"})
		return
	}
	rows, _ := result.RowsAffected()
	if rows == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Matter not found or already closed"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Matter closed"})
}
