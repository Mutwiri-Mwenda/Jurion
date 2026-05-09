package handlers

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
)

func generateSlug() string {
	b := make([]byte, 8)
	rand.Read(b)
	return hex.EncodeToString(b)
}

// ── Types ─────────────────────────────────────────────────────────────────────

type IntakeField struct {
	ID         string `json:"id"`
	FormID     string `json:"form_id"`
	Label      string `json:"label"`
	FieldType  string `json:"field_type"`
	IsRequired bool   `json:"is_required"`
	Position   int    `json:"position"`
	Options    string `json:"options,omitempty"`
}

type IntakeForm struct {
	ID          string        `json:"id"`
	UserID      string        `json:"user_id"`
	Title       string        `json:"title"`
	Description string        `json:"description"`
	Slug        string        `json:"slug"`
	IsActive    bool          `json:"is_active"`
	CreatedAt   time.Time     `json:"created_at"`
	Fields      []IntakeField `json:"fields,omitempty"`
}

type IntakeSubmission struct {
	ID               string    `json:"id"`
	FormID           string    `json:"form_id"`
	FormTitle        string    `json:"form_title,omitempty"`
	SubmitterName    string    `json:"submitter_name"`
	SubmitterEmail   string    `json:"submitter_email"`
	SubmitterPhone   string    `json:"submitter_phone"`
	Status           string    `json:"status"`
	ConvertedClientID string   `json:"converted_client_id,omitempty"`
	SubmittedAt      time.Time `json:"submitted_at"`
	Values           []struct {
		FieldID   string `json:"field_id"`
		FieldLabel string `json:"field_label,omitempty"`
		Value     string `json:"value"`
	} `json:"values,omitempty"`
}

// ── Form CRUD ─────────────────────────────────────────────────────────────────

// POST /intake/forms
func CreateIntakeForm(c *gin.Context) {
	userID, _ := c.Get("user_id")
	firmID, _ := c.Get("firm_id")

	var req struct {
		Title       string `json:"title"       binding:"required"`
		Description string `json:"description"`
		Fields      []struct {
			Label      string `json:"label"       binding:"required"`
			FieldType  string `json:"field_type"`
			IsRequired bool   `json:"is_required"`
			Position   int    `json:"position"`
			Options    string `json:"options"`
		} `json:"fields"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	slug := generateSlug()
	var fID interface{}
	if firmID != "" {
		fID = firmID
	}

	var formID string
	err := database.DB.QueryRow(`
		INSERT INTO intake_forms (user_id, firm_id, title, description, slug)
		VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		userID, fID, req.Title, req.Description, slug,
	).Scan(&formID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create form"})
		return
	}

	for i, f := range req.Fields {
		ft := f.FieldType
		if ft == "" {
			ft = "text"
		}
		pos := f.Position
		if pos == 0 {
			pos = i + 1
		}
		database.DB.Exec(`
			INSERT INTO intake_fields (form_id, label, field_type, is_required, position, options)
			VALUES ($1, $2, $3, $4, $5, $6)`,
			formID, f.Label, ft, f.IsRequired, pos, nullStr(f.Options),
		)
	}

	c.JSON(http.StatusCreated, gin.H{"id": formID, "slug": slug})
}

// GET /intake/forms
func ListIntakeForms(c *gin.Context) {
	userID, _ := c.Get("user_id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	var rows *sql.Rows
	var err error
	if firmIDStr != "" {
		rows, err = database.DB.Query(`
			SELECT f.id::text, f.user_id::text, f.title, COALESCE(f.description,''),
			       f.slug, f.is_active, f.created_at
			FROM intake_forms f
			WHERE f.firm_id = $1
			ORDER BY f.created_at DESC`, firmIDStr)
	} else {
		rows, err = database.DB.Query(`
			SELECT f.id::text, f.user_id::text, f.title, COALESCE(f.description,''),
			       f.slug, f.is_active, f.created_at
			FROM intake_forms f
			WHERE f.user_id = $1
			ORDER BY f.created_at DESC`, userID)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	var forms []IntakeForm
	for rows.Next() {
		var f IntakeForm
		rows.Scan(&f.ID, &f.UserID, &f.Title, &f.Description, &f.Slug, &f.IsActive, &f.CreatedAt)
		forms = append(forms, f)
	}
	if forms == nil {
		forms = []IntakeForm{}
	}
	c.JSON(http.StatusOK, gin.H{"forms": forms})
}

// GET /intake/forms/:id
func GetIntakeForm(c *gin.Context) {
	userID, _ := c.Get("user_id")
	formID := c.Param("id")

	var f IntakeForm
	err := database.DB.QueryRow(`
		SELECT id::text, user_id::text, title, COALESCE(description,''), slug, is_active, created_at
		FROM intake_forms WHERE id = $1 AND user_id = $2`, formID, userID,
	).Scan(&f.ID, &f.UserID, &f.Title, &f.Description, &f.Slug, &f.IsActive, &f.CreatedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Form not found"})
		return
	}

	f.Fields = loadFormFields(formID)
	c.JSON(http.StatusOK, f)
}

// DELETE /intake/forms/:id
func DeleteIntakeForm(c *gin.Context) {
	userID, _ := c.Get("user_id")
	formID := c.Param("id")

	res, err := database.DB.Exec(`DELETE FROM intake_forms WHERE id = $1 AND user_id = $2`, formID, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to delete form"})
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Form not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Form deleted"})
}

// ── Public form endpoint ───────────────────────────────────────────────────────

// GET /intake/public/:slug  — public, no auth required
func GetPublicIntakeForm(c *gin.Context) {
	slug := c.Param("slug")

	var f IntakeForm
	err := database.DB.QueryRow(`
		SELECT id::text, user_id::text, title, COALESCE(description,''), slug, is_active, created_at
		FROM intake_forms WHERE slug = $1 AND is_active = TRUE`, slug,
	).Scan(&f.ID, &f.UserID, &f.Title, &f.Description, &f.Slug, &f.IsActive, &f.CreatedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Form not found or no longer active"})
		return
	}

	f.Fields = loadFormFields(f.ID)
	c.JSON(http.StatusOK, f)
}

// POST /intake/public/:slug  — public submission, no auth required
func SubmitIntakeForm(c *gin.Context) {
	slug := c.Param("slug")

	var formID string
	err := database.DB.QueryRow(`
		SELECT id::text FROM intake_forms WHERE slug = $1 AND is_active = TRUE`, slug,
	).Scan(&formID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Form not found or no longer active"})
		return
	}

	var req struct {
		SubmitterName  string            `json:"submitter_name"`
		SubmitterEmail string            `json:"submitter_email"`
		SubmitterPhone string            `json:"submitter_phone"`
		Values         map[string]string `json:"values"` // field_id -> value
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var submissionID string
	err = database.DB.QueryRow(`
		INSERT INTO intake_submissions (form_id, submitter_name, submitter_email, submitter_phone)
		VALUES ($1, $2, $3, $4) RETURNING id`,
		formID, req.SubmitterName, req.SubmitterEmail, req.SubmitterPhone,
	).Scan(&submissionID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save submission"})
		return
	}

	for fieldID, value := range req.Values {
		database.DB.Exec(`
			INSERT INTO intake_submission_values (submission_id, field_id, value)
			VALUES ($1, $2, $3)`, submissionID, fieldID, value)
	}

	c.JSON(http.StatusCreated, gin.H{"id": submissionID, "message": "Submission received"})
}

// ── Submissions ───────────────────────────────────────────────────────────────

// GET /intake/submissions
func ListIntakeSubmissions(c *gin.Context) {
	userID, _ := c.Get("user_id")
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)
	formFilter := c.Query("form_id")

	query := `
		SELECT s.id::text, s.form_id::text, f.title,
		       COALESCE(s.submitter_name,''), COALESCE(s.submitter_email,''),
		       COALESCE(s.submitter_phone,''), s.status,
		       COALESCE(s.converted_client_id::text,''), s.submitted_at
		FROM intake_submissions s
		JOIN intake_forms f ON f.id = s.form_id
		WHERE `

	var args []interface{}
	argIdx := 1
	if formFilter != "" {
		query += `s.form_id = $1`
		args = append(args, formFilter)
		argIdx++
		if firmIDStr != "" {
			query += ` AND f.firm_id = $2`
			args = append(args, firmIDStr)
		} else {
			query += ` AND f.user_id = $2`
			args = append(args, userID)
		}
	} else {
		if firmIDStr != "" {
			query += `f.firm_id = $1`
			args = append(args, firmIDStr)
		} else {
			query += `f.user_id = $1`
			args = append(args, userID)
		}
	}
	_ = argIdx

	query += ` ORDER BY s.submitted_at DESC`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	var submissions []IntakeSubmission
	for rows.Next() {
		var s IntakeSubmission
		rows.Scan(&s.ID, &s.FormID, &s.FormTitle,
			&s.SubmitterName, &s.SubmitterEmail, &s.SubmitterPhone,
			&s.Status, &s.ConvertedClientID, &s.SubmittedAt)
		submissions = append(submissions, s)
	}
	if submissions == nil {
		submissions = []IntakeSubmission{}
	}
	c.JSON(http.StatusOK, gin.H{"submissions": submissions})
}

// GET /intake/submissions/:id
func GetIntakeSubmission(c *gin.Context) {
	subID := c.Param("id")

	var s IntakeSubmission
	err := database.DB.QueryRow(`
		SELECT s.id::text, s.form_id::text, f.title,
		       COALESCE(s.submitter_name,''), COALESCE(s.submitter_email,''),
		       COALESCE(s.submitter_phone,''), s.status,
		       COALESCE(s.converted_client_id::text,''), s.submitted_at
		FROM intake_submissions s
		JOIN intake_forms f ON f.id = s.form_id
		WHERE s.id = $1`, subID,
	).Scan(&s.ID, &s.FormID, &s.FormTitle,
		&s.SubmitterName, &s.SubmitterEmail, &s.SubmitterPhone,
		&s.Status, &s.ConvertedClientID, &s.SubmittedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Submission not found"})
		return
	}

	// Load values with labels
	valRows, _ := database.DB.Query(`
		SELECT v.field_id::text, f.label, COALESCE(v.value,'')
		FROM intake_submission_values v
		JOIN intake_fields f ON f.id = v.field_id
		WHERE v.submission_id = $1`, subID)
	if valRows != nil {
		defer valRows.Close()
		for valRows.Next() {
			var val struct {
				FieldID    string `json:"field_id"`
				FieldLabel string `json:"field_label,omitempty"`
				Value      string `json:"value"`
			}
			valRows.Scan(&val.FieldID, &val.FieldLabel, &val.Value)
			s.Values = append(s.Values, val)
		}
	}

	c.JSON(http.StatusOK, s)
}

// POST /intake/submissions/:id/convert
// Converts a submission into a client (and optionally a matter).
func ConvertSubmissionToClient(c *gin.Context) {
	userID, _ := c.Get("user_id")
	subID := c.Param("id")

	var s IntakeSubmission
	err := database.DB.QueryRow(`
		SELECT id::text, submitter_name, submitter_email, submitter_phone, status
		FROM intake_submissions WHERE id = $1`, subID,
	).Scan(&s.ID, &s.SubmitterName, &s.SubmitterEmail, &s.SubmitterPhone, &s.Status)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Submission not found"})
		return
	}
	if s.Status == "converted" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Already converted"})
		return
	}

	var clientID string
	err = database.DB.QueryRow(`
		INSERT INTO clients (user_id, full_name, email, phone)
		VALUES ($1, $2, $3, $4) RETURNING id`,
		userID, s.SubmitterName, s.SubmitterEmail, s.SubmitterPhone,
	).Scan(&clientID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create client"})
		return
	}

	database.DB.Exec(`
		UPDATE intake_submissions
		SET status = 'converted', converted_client_id = $1
		WHERE id = $2`, clientID, subID)

	c.JSON(http.StatusOK, gin.H{
		"message":   "Submission converted to client",
		"client_id": clientID,
	})
}

// ── Helper ────────────────────────────────────────────────────────────────────

func loadFormFields(formID string) []IntakeField {
	rows, err := database.DB.Query(`
		SELECT id::text, form_id::text, label, field_type, is_required, position, COALESCE(options,'')
		FROM intake_fields WHERE form_id = $1 ORDER BY position ASC`, formID)
	if err != nil {
		return []IntakeField{}
	}
	defer rows.Close()
	var fields []IntakeField
	for rows.Next() {
		var f IntakeField
		rows.Scan(&f.ID, &f.FormID, &f.Label, &f.FieldType, &f.IsRequired, &f.Position, &f.Options)
		fields = append(fields, f)
	}
	if fields == nil {
		return []IntakeField{}
	}
	return fields
}
