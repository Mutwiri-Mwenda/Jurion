package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
)

func GetFinancials(c *gin.Context) {
	userID := c.MustGet("user_id")
	firmRole, _ := c.Get("firm_role")
	firmRoleStr, _ := firmRole.(string)

	if !helpers.CanViewFinancials(firmRoleStr) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Access denied: insufficient permissions to view financials"})
		return
	}

	period := c.DefaultQuery("period", "month") // month, quarter, year, all

	// Date filter
	dateFilter := map[string]string{
		"month":   "AND i.created_at >= date_trunc('month', NOW())",
		"quarter": "AND i.created_at >= date_trunc('quarter', NOW())",
		"year":    "AND i.created_at >= date_trunc('year', NOW())",
		"all":     "",
	}
	df := dateFilter[period]
	if df == "" && period != "all" {
		df = dateFilter["month"]
	}

	// Summary stats
	var totalBilled, totalCollected, totalOutstanding, totalOverdue float64
	var totalInvoices, paidInvoices, partialInvoices, overdueInvoices int

	database.DB.QueryRow(`
		SELECT
			COUNT(*),
			COALESCE(SUM(total_amount), 0),
			COALESCE(SUM(amount_paid), 0),
			COALESCE(SUM(total_amount - amount_paid), 0)
		FROM invoices i
		WHERE user_id = $1
		AND status NOT IN ('cancelled','draft') `+df,
		userID,
	).Scan(&totalInvoices, &totalBilled, &totalCollected, &totalOutstanding)

	database.DB.QueryRow(`
		SELECT COUNT(*) FROM invoices i
		WHERE user_id = $1 AND status = 'paid' `+df, userID,
	).Scan(&paidInvoices)

	database.DB.QueryRow(`
		SELECT COUNT(*) FROM invoices i
		WHERE user_id = $1 AND status = 'partial' `+df, userID,
	).Scan(&partialInvoices)

	database.DB.QueryRow(`
		SELECT COALESCE(SUM(total_amount - amount_paid),0), COUNT(*)
		FROM invoices i
		WHERE user_id = $1
		AND status NOT IN ('paid','cancelled')
		AND due_date < NOW() `+df, userID,
	).Scan(&totalOverdue, &overdueInvoices)

	// Monthly revenue trend (last 12 months)
	trendRows, _ := database.DB.Query(`
		SELECT
			TO_CHAR(date_trunc('month', created_at), 'Mon YY') as month,
			date_trunc('month', created_at) as month_date,
			COALESCE(SUM(total_amount), 0) as billed,
			COALESCE(SUM(amount_paid), 0) as collected
		FROM invoices
		WHERE user_id = $1
		AND status NOT IN ('cancelled','draft')
		AND created_at >= NOW() - INTERVAL '12 months'
		GROUP BY date_trunc('month', created_at)
		ORDER BY month_date ASC`,
		userID,
	)
	defer trendRows.Close()

	type MonthData struct {
		Month     string  `json:"month"`
		Billed    float64 `json:"billed"`
		Collected float64 `json:"collected"`
	}
	var trend []MonthData
	for trendRows.Next() {
		var m MonthData
		var monthDate interface{}
		trendRows.Scan(&m.Month, &monthDate, &m.Billed, &m.Collected)
		trend = append(trend, m)
	}
	if trend == nil { trend = []MonthData{} }

	// Top matters by revenue
	matterRows, _ := database.DB.Query(`
		SELECT
			m.title,
			COUNT(i.id) as invoice_count,
			COALESCE(SUM(i.total_amount), 0) as billed,
			COALESCE(SUM(i.amount_paid), 0) as collected
		FROM matters m
		JOIN invoices i ON i.matter_id = m.id
		WHERE m.user_id = $1
		AND i.status NOT IN ('cancelled','draft')
		GROUP BY m.id, m.title
		ORDER BY billed DESC
		LIMIT 5`,
		userID,
	)
	defer matterRows.Close()

	type MatterRevenue struct {
		Title        string  `json:"title"`
		InvoiceCount int     `json:"invoice_count"`
		Billed       float64 `json:"billed"`
		Collected    float64 `json:"collected"`
	}
	var topMatters []MatterRevenue
	for matterRows.Next() {
		var m MatterRevenue
		matterRows.Scan(&m.Title, &m.InvoiceCount, &m.Billed, &m.Collected)
		topMatters = append(topMatters, m)
	}
	if topMatters == nil { topMatters = []MatterRevenue{} }

	// Recent payments
	paymentRows, _ := database.DB.Query(`
		SELECT
			p.amount, p.method, p.mpesa_code, p.paid_at,
			i.invoice_number, cl.full_name
		FROM payments p
		JOIN invoices i ON i.id = p.invoice_id
		JOIN clients cl ON cl.id = i.client_id
		WHERE i.user_id = $1
		AND p.status = 'completed'
		ORDER BY p.paid_at DESC
		LIMIT 10`,
		userID,
	)
	defer paymentRows.Close()

	type Payment struct {
		Amount        float64    `json:"amount"`
		Method        string     `json:"method"`
		MpesaCode     NullString `json:"mpesa_code"`
		PaidAt        NullString `json:"paid_at"`
		InvoiceNumber NullString `json:"invoice_number"`
		ClientName    string     `json:"client_name"`
	}
	var recentPayments []Payment
	for paymentRows.Next() {
		var p Payment
		paymentRows.Scan(&p.Amount, &p.Method, &p.MpesaCode, &p.PaidAt, &p.InvoiceNumber, &p.ClientName)
		recentPayments = append(recentPayments, p)
	}
	if recentPayments == nil { recentPayments = []Payment{} }

	c.JSON(http.StatusOK, gin.H{
		"summary": gin.H{
			"total_billed":      totalBilled,
			"total_collected":   totalCollected,
			"total_outstanding": totalOutstanding,
			"total_overdue":     totalOverdue,
			"total_invoices":    totalInvoices,
			"paid_invoices":     paidInvoices,
			"partial_invoices":  partialInvoices,
			"overdue_invoices":  overdueInvoices,
			"collection_rate":   func() float64 {
				if totalBilled == 0 { return 0 }
				return (totalCollected / totalBilled) * 100
			}(),
		},
		"trend":           trend,
		"top_matters":     topMatters,
		"recent_payments": recentPayments,
		"period":          period,
	})
}
