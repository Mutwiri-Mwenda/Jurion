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

type InvoiceItem struct {
	Description string  `json:"description" binding:"required"`
	Amount      float64 `json:"amount"      binding:"required"`
}

type CreateInvoiceRequest struct {
	ClientID string        `json:"client_id" binding:"required"`
	MatterID string        `json:"matter_id"`
	DueDate  string        `json:"due_date"`
	Notes    string        `json:"notes"`
	Items    []InvoiceItem `json:"items" binding:"required,min=1"`
}

type InvoiceRow struct {
	ID            string         `json:"id"`
	InvoiceNumber string         `json:"invoice_number"`
	ClientID      string         `json:"client_id"`
	ClientName    NullString `json:"client_name"`
	MatterID      NullString `json:"matter_id"`
	MatterTitle   NullString `json:"matter_title"`
	Subtotal      string         `json:"subtotal"`
	TaxAmount     string         `json:"tax_amount"`
	TotalAmount   string         `json:"total_amount"`
	AmountPaid    string         `json:"amount_paid"`
	Currency      string         `json:"currency"`
	Status        string         `json:"status"`
	DueDate       NullString `json:"due_date"`
	Notes         NullString `json:"notes"`
	CreatedAt     time.Time      `json:"created_at"`
}

// ListInvoices returns invoices scoped by firm role.
func ListInvoices(c *gin.Context) {
	userID, _   := c.Get("user_id")
	firmID, _   := c.Get("firm_id")
	firmRole, _ := c.Get("firm_role")
	status := c.Query("status")

	firmIDStr, _   := firmID.(string)
	firmRoleStr, _ := firmRole.(string)

	const cols = `
		SELECT
			i.id, i.invoice_number, i.client_id, cl.full_name,
			i.matter_id, m.title,
			i.subtotal::text, i.tax_amount::text, i.total_amount::text, i.amount_paid::text,
			i.currency, i.status, i.due_date::text, i.notes, i.created_at
		FROM invoices i
		LEFT JOIN clients cl ON cl.id = i.client_id
		LEFT JOIN matters m  ON m.id  = i.matter_id`

	var query string
	var args []interface{}

	switch {
	case firmIDStr == "" || firmRoleStr == "associate":
		// Solo users and associates see only their own invoices
		query = cols + ` WHERE i.user_id = $1`
		args = []interface{}{userID}
	default:
		// Owner / senior_associate see all firm invoices
		query = cols + ` WHERE i.firm_id = $1`
		args = []interface{}{firmIDStr}
	}

	if status != "" {
		args = append(args, status)
		query += fmt.Sprintf(` AND i.status = $%d`, len(args))
	}
	query += ` ORDER BY i.created_at DESC`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch invoices"})
		return
	}
	defer rows.Close()

	var invoices []InvoiceRow
	for rows.Next() {
		var inv InvoiceRow
		rows.Scan(
			&inv.ID, &inv.InvoiceNumber, &inv.ClientID, &inv.ClientName,
			&inv.MatterID, &inv.MatterTitle,
			&inv.Subtotal, &inv.TaxAmount, &inv.TotalAmount, &inv.AmountPaid,
			&inv.Currency, &inv.Status, &inv.DueDate, &inv.Notes, &inv.CreatedAt,
		)
		invoices = append(invoices, inv)
	}
	if invoices == nil {
		invoices = []InvoiceRow{}
	}
	c.JSON(http.StatusOK, gin.H{"invoices": invoices, "count": len(invoices)})
}

// GetInvoice returns a single invoice with its line items
func GetInvoice(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid invoice ID"})
		return
	}

	var inv InvoiceRow
	err := database.DB.QueryRow(`
		SELECT
			i.id, i.invoice_number, i.client_id, cl.full_name,
			i.matter_id, m.title,
			i.subtotal::text, i.tax_amount::text, i.total_amount::text, i.amount_paid::text,
			i.currency, i.status, i.due_date::text, i.notes, i.created_at
		FROM invoices i
		LEFT JOIN clients cl ON cl.id = i.client_id
		LEFT JOIN matters m  ON m.id  = i.matter_id
		WHERE i.id = $1 AND i.user_id = $2`,
		id, userID,
	).Scan(
		&inv.ID, &inv.InvoiceNumber, &inv.ClientID, &inv.ClientName,
		&inv.MatterID, &inv.MatterTitle,
		&inv.Subtotal, &inv.TaxAmount, &inv.TotalAmount, &inv.AmountPaid,
		&inv.Currency, &inv.Status, &inv.DueDate, &inv.Notes, &inv.CreatedAt,
	)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Invoice not found"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch invoice"})
		return
	}

	// fetch line items
	itemRows, _ := database.DB.Query(`
		SELECT id, description, quantity::text, unit_price::text, amount::text
		FROM invoice_items WHERE invoice_id = $1 ORDER BY created_at`, id)
	defer itemRows.Close()

	type Item struct {
		ID          string `json:"id"`
		Description string `json:"description"`
		Quantity    string `json:"quantity"`
		UnitPrice   string `json:"unit_price"`
		Amount      string `json:"amount"`
	}
	var items []Item
	for itemRows.Next() {
		var it Item
		itemRows.Scan(&it.ID, &it.Description, &it.Quantity, &it.UnitPrice, &it.Amount)
		items = append(items, it)
	}
	if items == nil {
		items = []Item{}
	}

	c.JSON(http.StatusOK, gin.H{"invoice": inv, "items": items})
}

// CreateInvoice creates invoice + line items in a transaction
func CreateInvoice(c *gin.Context) {
	userID, _ := c.Get("user_id")
	firmID, _  := c.Get("firm_id")
	var req CreateInvoiceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Calculate totals
	var subtotal float64
	for _, item := range req.Items {
		subtotal += item.Amount
	}
	total := subtotal

	tx, err := database.DB.Begin()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Transaction failed"})
		return
	}
	defer tx.Rollback()

	firmIDStr, _ := firmID.(string)

	var invoiceID string
	err = tx.QueryRow(`
		INSERT INTO invoices (user_id, firm_id, client_id, matter_id, subtotal, total_amount, due_date, notes)
		VALUES ($1, NULLIF($2,'')::uuid, $3, $4, $5, $6, NULLIF($7,'')::date, $8)
		RETURNING id`,
		userID, firmIDStr, req.ClientID, nullStr(req.MatterID),
		subtotal, total, req.DueDate, nullStr(req.Notes),
	).Scan(&invoiceID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create invoice: " + err.Error()})
		return
	}

	// Insert line items
	for _, item := range req.Items {
		_, err = tx.Exec(`
			INSERT INTO invoice_items (invoice_id, description, quantity, unit_price, amount)
			VALUES ($1, $2, 1, $3, $3)`,
			invoiceID, item.Description, item.Amount,
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to add line items"})
			return
		}
	}

	if err = tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save invoice"})
		return
	}

	database.DB.Exec(`INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address) VALUES ($1,'create','invoices',$2,$3)`,
		userID, invoiceID, c.ClientIP())

	c.JSON(http.StatusCreated, gin.H{"id": invoiceID, "message": "Invoice created"})
}

// MarkInvoicePaid records a payment and updates invoice status
func MarkInvoicePaid(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid invoice ID"})
		return
	}
	var req struct {
		Amount    float64 `json:"amount" binding:"required"`
		Reference string  `json:"reference"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	tx, err := database.DB.Begin()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Transaction failed"})
		return
	}
	defer tx.Rollback()

	var totalAmount, currentPaid float64
	err = tx.QueryRow(
		`SELECT total_amount, amount_paid FROM invoices WHERE id = $1 AND user_id = $2`,
		id, userID,
	).Scan(&totalAmount, &currentPaid)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Invoice not found"})
		return
	}

	newPaid := currentPaid + req.Amount
	newStatus := "partial"
	if newPaid >= totalAmount {
		newPaid = totalAmount
		newStatus = "paid"
	}

	_, err = tx.Exec(
		`INSERT INTO payments (invoice_id, amount, method, mpesa_code, status, paid_at)
		 VALUES ($1, $2, 'mpesa', $3, 'completed', NOW())`,
		id, req.Amount, nullStr(req.Reference),
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to record payment"})
		return
	}

	_, err = tx.Exec(
		`UPDATE invoices SET
			amount_paid = $1,
			status      = $2::varchar,
			paid_at     = CASE WHEN $2 = 'paid' THEN NOW() ELSE paid_at END,
			updated_at  = NOW()
		 WHERE id = $3 AND user_id = $4`,
		newPaid, newStatus, id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update invoice"})
		return
	}

	if err = tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Commit failed"})
		return
	}

	database.DB.Exec(
		`INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address) VALUES ($1,'payment','invoices',$2,$3)`,
		userID, id, c.ClientIP(),
	)

	c.JSON(http.StatusOK, gin.H{
		"message":     "Payment recorded",
		"amount_paid": newPaid,
		"balance":     totalAmount - newPaid,
		"status":      newStatus,
	})
}
func UpdateInvoiceStatus(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid invoice ID"})
		return
	}

	var req struct {
		Status string `json:"status" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	validStatuses := map[string]bool{
		"draft": true, "sent": true, "viewed": true,
		"partial": true, "paid": true, "overdue": true, "cancelled": true,
	}
	if !validStatuses[req.Status] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid status"})
		return
	}

	_, err := database.DB.Exec(`
		UPDATE invoices SET status = $1, updated_at = NOW()
		WHERE id = $2 AND user_id = $3
	`, req.Status, id, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update status"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Status updated"})
}

// DeleteInvoice deletes a draft invoice
func DeleteInvoice(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid invoice ID"})
		return
	}

	var status string
	err := database.DB.QueryRow(
		`SELECT status FROM invoices WHERE id = $1 AND user_id = $2`,
		id, userID,
	).Scan(&status)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Invoice not found"})
		return
	}
	if status != "draft" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Only draft invoices can be deleted"})
		return
	}

	_, err = database.DB.Exec(
		`DELETE FROM invoices WHERE id = $1 AND user_id = $2`,
		id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to delete invoice"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Invoice deleted"})
}
