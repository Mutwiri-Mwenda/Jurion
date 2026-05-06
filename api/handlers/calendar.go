package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
)

type CreateEventRequest struct {
	MatterID      string `json:"matter_id"`
	Title         string `json:"title"       binding:"required,min=2"`
	Description   string `json:"description"`
	EventDate     string `json:"event_date"  binding:"required"`
	EndDate       string `json:"end_date"`
	EventType     string `json:"event_type"`
	Court         string `json:"court"`
	CourtStation  string `json:"court_station"`
	Reminder7Day  bool   `json:"reminder_7day"`
	Reminder1Day  bool   `json:"reminder_1day"`
	ReminderMorning bool `json:"reminder_morning"`
}

type EventRow struct {
	ID            string         `json:"id"`
	UserID        string         `json:"user_id"`
	MatterID      NullString `json:"matter_id"`
	MatterTitle   NullString `json:"matter_title"`
	Title         string         `json:"title"`
	Description   NullString `json:"description"`
	EventDate     time.Time      `json:"event_date"`
	EndDate       NullTime   `json:"end_date"`
	EventType     NullString `json:"event_type"`
	Court         NullString `json:"court"`
	CourtStation  NullString `json:"court_station"`
	Reminder7Day  bool           `json:"reminder_7day"`
	Reminder1Day  bool           `json:"reminder_1day"`
	ReminderMorning bool         `json:"reminder_morning"`
	CreatedAt     time.Time      `json:"created_at"`
}

// ListEvents returns all calendar events for the user
// Optional query params: ?from=2026-03-01&to=2026-03-31
func ListEvents(c *gin.Context) {
	userID, _ := c.Get("user_id")
	from := c.Query("from")
	to := c.Query("to")

	query := `
		SELECT
			e.id, e.user_id, e.matter_id, m.title,
			e.title, e.description, e.event_date, e.end_date,
			e.event_type, e.court, e.court_station,
			e.reminder_7day, e.reminder_1day, e.reminder_morning,
			e.created_at
		FROM calendar_events e
		LEFT JOIN matters m ON m.id = e.matter_id
		WHERE e.user_id = $1`

	args := []interface{}{userID}
	idx := 2

	if from != "" {
		query += ` AND e.event_date >= $` + itoa(idx)
		args = append(args, from)
		idx++
	}
	if to != "" {
		query += ` AND e.event_date <= $` + itoa(idx)
		args = append(args, to)
		idx++
	}
	query += ` ORDER BY e.event_date ASC`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch events"})
		return
	}
	defer rows.Close()

	var events []EventRow
	for rows.Next() {
		var e EventRow
		rows.Scan(
			&e.ID, &e.UserID, &e.MatterID, &e.MatterTitle,
			&e.Title, &e.Description, &e.EventDate, &e.EndDate,
			&e.EventType, &e.Court, &e.CourtStation,
			&e.Reminder7Day, &e.Reminder1Day, &e.ReminderMorning,
			&e.CreatedAt,
		)
		events = append(events, e)
	}
	if events == nil {
		events = []EventRow{}
	}
	c.JSON(http.StatusOK, gin.H{"events": events, "count": len(events)})
}

// CreateEvent creates a new calendar event
func CreateEvent(c *gin.Context) {
	userID, _ := c.Get("user_id")
	var req CreateEventRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var id string
	err := database.DB.QueryRow(`
		INSERT INTO calendar_events (
			user_id, matter_id, title, description,
			event_date, end_date, event_type, court, court_station,
			reminder_7day, reminder_1day, reminder_morning
		) VALUES (
			$1, $2, $3, $4,
			$5::timestamptz, NULLIF($6,'')::timestamptz,
			$7, $8, $9,
			$10, $11, $12
		) RETURNING id`,
		userID, nullStr(req.MatterID), req.Title, nullStr(req.Description),
		req.EventDate, req.EndDate,
		nullStr(req.EventType), nullStr(req.Court), nullStr(req.CourtStation),
		req.Reminder7Day, req.Reminder1Day, req.ReminderMorning,
	).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create event: " + err.Error()})
		return
	}

	database.DB.Exec(`INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address) VALUES ($1,'create','calendar_events',$2,$3)`,
		userID, id, c.ClientIP())

	c.JSON(http.StatusCreated, gin.H{"id": id, "message": "Event created"})
}

// UpdateEvent updates an existing event
func UpdateEvent(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid event ID"})
		return
	}

	var req CreateEventRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	res, err := database.DB.Exec(`
		UPDATE calendar_events SET
			title          = $1,
			description    = $2,
			event_date     = $3::timestamptz,
			end_date       = NULLIF($4,'')::timestamptz,
			event_type     = $5,
			court          = $6,
			court_station  = $7,
			reminder_7day  = $8,
			reminder_1day  = $9,
			reminder_morning = $10,
			updated_at     = NOW()
		WHERE id = $11 AND user_id = $12`,
		req.Title, nullStr(req.Description),
		req.EventDate, req.EndDate,
		nullStr(req.EventType), nullStr(req.Court), nullStr(req.CourtStation),
		req.Reminder7Day, req.Reminder1Day, req.ReminderMorning,
		id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update event"})
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Event not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Event updated"})
}

// DeleteEvent deletes a calendar event
func DeleteEvent(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid event ID"})
		return
	}

	res, err := database.DB.Exec(`DELETE FROM calendar_events WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to delete event"})
		return
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Event not found"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Event deleted"})
}