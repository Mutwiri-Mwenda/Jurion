package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
)

func GetDashboardStats(c *gin.Context) {
	userID, _   := c.Get("user_id")
	firmID, _   := c.Get("firm_id")
	firmRole, _ := c.Get("firm_role")

	firmIDStr, _   := firmID.(string)
	firmRoleStr, _ := firmRole.(string)

	isAssociate := firmIDStr != "" && firmRoleStr == "associate"
	canSeeRevenue := helpers.CanViewFinancials(firmRoleStr)

	var stats struct {
		TotalMatters      int     `json:"total_matters"`
		ActiveMatters     int     `json:"active_matters"`
		TotalClients      int     `json:"total_clients"`
		TotalInvoices     int     `json:"total_invoices"`
		OutstandingAmount float64 `json:"outstanding_amount"`
		CollectedAmount   float64 `json:"collected_amount"`
		OverdueInvoices   int     `json:"overdue_invoices"`
		DraftInvoices     int     `json:"draft_invoices"`
	}

	if isAssociate {
		// Associates only see their own matters
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM matters WHERE firm_id = $1 AND (user_id = $2 OR assigned_to = $2)`,
			firmIDStr, userID,
		).Scan(&stats.TotalMatters)
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM matters WHERE firm_id = $1 AND (user_id = $2 OR assigned_to = $2) AND status = 'active'`,
			firmIDStr, userID,
		).Scan(&stats.ActiveMatters)
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM clients WHERE user_id = $1 AND is_active = true`, userID,
		).Scan(&stats.TotalClients)
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM invoices WHERE user_id = $1`, userID,
		).Scan(&stats.TotalInvoices)
	} else if firmIDStr != "" {
		// Owner / senior_associate see firm-wide stats
		database.DB.QueryRow(`SELECT COUNT(*) FROM matters WHERE firm_id = $1`, firmIDStr).Scan(&stats.TotalMatters)
		database.DB.QueryRow(`SELECT COUNT(*) FROM matters WHERE firm_id = $1 AND status = 'active'`, firmIDStr).Scan(&stats.ActiveMatters)
		database.DB.QueryRow(`SELECT COUNT(*) FROM clients WHERE user_id IN (SELECT id FROM users WHERE firm_id = $1) AND is_active = true`, firmIDStr).Scan(&stats.TotalClients)
		database.DB.QueryRow(`SELECT COUNT(*) FROM invoices WHERE firm_id = $1`, firmIDStr).Scan(&stats.TotalInvoices)
		database.DB.QueryRow(`SELECT COUNT(*) FROM invoices WHERE firm_id = $1 AND status = 'draft'`, firmIDStr).Scan(&stats.DraftInvoices)
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM invoices WHERE firm_id = $1 AND due_date < NOW() AND status NOT IN ('paid','cancelled')`,
			firmIDStr,
		).Scan(&stats.OverdueInvoices)
		database.DB.QueryRow(
			`SELECT COALESCE(SUM(total_amount - amount_paid), 0) FROM invoices WHERE firm_id = $1 AND status NOT IN ('paid','cancelled')`,
			firmIDStr,
		).Scan(&stats.OutstandingAmount)
		database.DB.QueryRow(
			`SELECT COALESCE(SUM(amount_paid), 0) FROM invoices WHERE firm_id = $1`,
			firmIDStr,
		).Scan(&stats.CollectedAmount)
	} else {
		// Solo user — original behaviour
		database.DB.QueryRow(`SELECT COUNT(*) FROM matters WHERE user_id = $1`, userID).Scan(&stats.TotalMatters)
		database.DB.QueryRow(`SELECT COUNT(*) FROM matters WHERE user_id = $1 AND status = 'active'`, userID).Scan(&stats.ActiveMatters)
		database.DB.QueryRow(`SELECT COUNT(*) FROM clients WHERE user_id = $1 AND is_active = true`, userID).Scan(&stats.TotalClients)
		database.DB.QueryRow(`SELECT COUNT(*) FROM invoices WHERE user_id = $1`, userID).Scan(&stats.TotalInvoices)
		database.DB.QueryRow(`SELECT COUNT(*) FROM invoices WHERE user_id = $1 AND status = 'draft'`, userID).Scan(&stats.DraftInvoices)
		database.DB.QueryRow(
			`SELECT COUNT(*) FROM invoices WHERE user_id = $1 AND due_date < NOW() AND status NOT IN ('paid','cancelled')`,
			userID,
		).Scan(&stats.OverdueInvoices)
		database.DB.QueryRow(
			`SELECT COALESCE(SUM(total_amount - amount_paid), 0) FROM invoices WHERE user_id = $1 AND status NOT IN ('paid','cancelled')`,
			userID,
		).Scan(&stats.OutstandingAmount)
		database.DB.QueryRow(
			`SELECT COALESCE(SUM(amount_paid), 0) FROM invoices WHERE user_id = $1`, userID,
		).Scan(&stats.CollectedAmount)
	}

	// Recent matters
	type MatterRow struct {
		ID          string     `json:"id"`
		Title       string     `json:"title"`
		ClientName  NullString `json:"client_name"`
		Status      string     `json:"status"`
		MatterType  NullString `json:"matter_type"`
		NextHearing NullString `json:"next_hearing"`
	}

	var matterQuery string
	var matterArgs []interface{}
	if isAssociate {
		matterQuery = `
			SELECT m.id, m.title, cl.full_name, m.status, m.matter_type, m.next_hearing::text
			FROM matters m LEFT JOIN clients cl ON cl.id = m.client_id
			WHERE m.firm_id = $1 AND (m.user_id = $2 OR m.assigned_to = $2)
			ORDER BY m.updated_at DESC LIMIT 5`
		matterArgs = []interface{}{firmIDStr, userID}
	} else if firmIDStr != "" {
		matterQuery = `
			SELECT m.id, m.title, cl.full_name, m.status, m.matter_type, m.next_hearing::text
			FROM matters m LEFT JOIN clients cl ON cl.id = m.client_id
			WHERE m.firm_id = $1
			ORDER BY m.updated_at DESC LIMIT 5`
		matterArgs = []interface{}{firmIDStr}
	} else {
		matterQuery = `
			SELECT m.id, m.title, cl.full_name, m.status, m.matter_type, m.next_hearing::text
			FROM matters m LEFT JOIN clients cl ON cl.id = m.client_id
			WHERE m.user_id = $1
			ORDER BY m.updated_at DESC LIMIT 5`
		matterArgs = []interface{}{userID}
	}

	rows, _ := database.DB.Query(matterQuery, matterArgs...)
	defer rows.Close()
	var recentMatters []MatterRow
	for rows.Next() {
		var r MatterRow
		rows.Scan(&r.ID, &r.Title, &r.ClientName, &r.Status, &r.MatterType, &r.NextHearing)
		recentMatters = append(recentMatters, r)
	}

	// Upcoming events (always scoped to the requesting user)
	type EventRow struct {
		ID          string     `json:"id"`
		Title       string     `json:"title"`
		EventDate   string     `json:"event_date"`
		EventType   string     `json:"event_type"`
		Court       NullString `json:"court"`
		MatterTitle NullString `json:"matter_title"`
	}
	erows, _ := database.DB.Query(`
		SELECT e.id, e.title, e.event_date::text, e.event_type, e.court, m.title
		FROM calendar_events e
		LEFT JOIN matters m ON m.id = e.matter_id
		WHERE e.user_id = $1 AND e.event_date >= NOW()
		ORDER BY e.event_date ASC LIMIT 5`, userID)
	defer erows.Close()
	var upcomingEvents []EventRow
	for erows.Next() {
		var r EventRow
		erows.Scan(&r.ID, &r.Title, &r.EventDate, &r.EventType, &r.Court, &r.MatterTitle)
		upcomingEvents = append(upcomingEvents, r)
	}

	if recentMatters == nil {
		recentMatters = []MatterRow{}
	}
	if upcomingEvents == nil {
		upcomingEvents = []EventRow{}
	}

	resp := gin.H{
		"stats":           stats,
		"recent_matters":  recentMatters,
		"upcoming_events": upcomingEvents,
		"revenue_visible": canSeeRevenue,
	}

	// Strip financials from associates' stats response
	if isAssociate {
		resp["stats"] = gin.H{
			"total_matters":  stats.TotalMatters,
			"active_matters": stats.ActiveMatters,
			"total_clients":  stats.TotalClients,
			"total_invoices": stats.TotalInvoices,
		}
	}

	c.JSON(http.StatusOK, resp)
}
